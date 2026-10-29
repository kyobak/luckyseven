import { Pool, types, type PoolClient, type QueryResultRow } from "pg"
import { SCHEMA_SQL } from "./schema"
import { seedIfConfigured } from "./seed"

// DATE 컬럼은 시간대 변환 없이 'YYYY-MM-DD' 문자열 그대로 받는다(마감일이 하루 밀리지 않게).
types.setTypeParser(1082, (v) => v)

// 개발 중 핫 리로드나 서버리스 재사용 때 연결 풀이 여러 개 생기지 않게 전역에 하나만 둔다.
const globalForDb = globalThis as unknown as { wfPool?: Pool; wfReady?: Promise<void> }

export function getPool(): Pool {
  if (!globalForDb.wfPool) {
    const connectionString = process.env.DATABASE_URL
    if (!connectionString) throw new Error("DATABASE_URL이 설정되지 않았어요.")
    globalForDb.wfPool = new Pool({ connectionString, max: 5 })
  }
  return globalForDb.wfPool
}

// 빈 DB에서도 바로 쓸 수 있게 테이블과 시드를 만든다. 서버 인스턴스마다 한 번만 돈다.
export function ensureReady(): Promise<void> {
  if (!process.env.DATABASE_URL) return Promise.resolve()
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
  // compose에서 DB가 늦게 뜰 수 있어 1초 간격으로 최대 60번 연결을 시도한다.
  for (let attempt = 1; ; attempt++) {
    try {
      client = await pool.connect()
      break
    } catch (err) {
      if (attempt >= 60) throw err
      await new Promise((r) => setTimeout(r, 1000))
    }
  }
  try {
    // 서버리스에서 여러 인스턴스가 동시에 떠도 테이블 생성이 겹치지 않게 잠근다.
    await client.query("SELECT pg_advisory_lock(727001)")
    await client.query(SCHEMA_SQL)
    await client.query("BEGIN")
    try {
      await seedIfConfigured(client)
      await client.query("COMMIT")
    } catch (err) {
      await client.query("ROLLBACK")
      throw err
    }
  } finally {
    await client.query("SELECT pg_advisory_unlock(727001)").catch(() => {})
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
