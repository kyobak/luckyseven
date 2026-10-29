import { Pool, types, type PoolClient, type PoolConfig, type QueryResultRow } from "pg"
import { SCHEMA_SQL } from "./schema"
import { seedIfConfigured } from "./seed"

// DATE 컬럼은 시간대 변환 없이 'YYYY-MM-DD' 문자열 그대로 받는다(마감일이 하루 밀리지 않게).
types.setTypeParser(1082, (v) => v)

// 개발 중 핫 리로드나 서버리스 재사용 때 연결 풀이 여러 개 생기지 않게 전역에 하나만 둔다.
const globalForDb = globalThis as unknown as { wfPool?: Pool; wfReady?: Promise<void> }

// Vercel의 Postgres 연동은 DATABASE_URL 대신 POSTGRES_URL만 넣기도 해서 둘 다 읽는다.
export function databaseUrl(): string | undefined {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || undefined
}

// sslmode=require는 libpq와 같게 "암호화는 하되 인증서 체인은 검증하지 않음"으로 맞춘다.
// pg는 require를 체인 검증까지 하는 것으로 해석해, 자체 CA를 쓰는 호스팅 DB(Supabase 등)에서 연결이 거절된다.
export function poolConfig(raw: string): PoolConfig {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return { connectionString: raw, max: 5 }
  }
  const mode = url.searchParams.get("sslmode")
  if (mode === "require" || mode === "prefer" || mode === "no-verify") {
    url.searchParams.delete("sslmode")
    return { connectionString: url.toString(), ssl: { rejectUnauthorized: false }, max: 5 }
  }
  return { connectionString: raw, max: 5 }
}

export function getPool(): Pool {
  if (!globalForDb.wfPool) {
    const connectionString = databaseUrl()
    if (!connectionString) throw new Error("DATABASE_URL이 설정되지 않았어요.")
    globalForDb.wfPool = new Pool(poolConfig(connectionString))
  }
  return globalForDb.wfPool
}

// 빈 DB에서도 바로 쓸 수 있게 테이블과 시드를 만든다. 서버 인스턴스마다 한 번만 돈다.
export function ensureReady(): Promise<void> {
  if (!databaseUrl()) return Promise.resolve()
  if (!globalForDb.wfReady) {
    globalForDb.wfReady = initDatabase().catch((err) => {
      globalForDb.wfReady = undefined
      throw err
    })
  }
  return globalForDb.wfReady
}

async function initDatabase() {
  const pool = getPool()
  let client: PoolClient | null = null
  // compose에서 DB가 늦게 뜰 수 있어 1초 간격으로 최대 30번 연결을 시도한다.
  // 인증·SSL처럼 기다려도 풀리지 않는 오류는 바로 알린다.
  const RETRYABLE = new Set(["ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "57P03"])
  for (let attempt = 1; ; attempt++) {
    try {
      client = await pool.connect()
      break
    } catch (err) {
      const code = (err as { code?: string }).code ?? ""
      if (attempt >= 30 || !RETRYABLE.has(code)) throw err
      await new Promise((r) => setTimeout(r, 1000))
    }
  }
  try {
    // 서버리스에서 여러 인스턴스가 동시에 떠도 테이블 생성이 겹치지 않게 트랜잭션 단위로 잠근다.
    // (연결 풀러의 트랜잭션 모드에서도 잠금이 같은 연결에 묶이도록 세션 잠금 대신 xact 잠금을 쓴다.)
    await client.query("BEGIN")
    try {
      await client.query("SELECT pg_advisory_xact_lock(727001)")
      await client.query(SCHEMA_SQL)
      await seedIfConfigured(client)
      await client.query("COMMIT")
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {})
      throw err
    }
  } finally {
    client.release()
  }
}

export async function query<T extends QueryResultRow>(text: string, params: unknown[] = []): Promise<T[]> {
  await ensureReady()
  const res = await getPool().query<T>(text, params)
  return res.rows
}

export async function queryOne<T extends QueryResultRow>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await query<T>(text, params)
  return rows[0] ?? null
}

export async function tx<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  await ensureReady()
  const client = await getPool().connect()
  try {
    await client.query("BEGIN")
    const result = await fn(client)
    await client.query("COMMIT")
    return result
  } catch (err) {
    await client.query("ROLLBACK")
    throw err
  } finally {
    client.release()
  }
}
