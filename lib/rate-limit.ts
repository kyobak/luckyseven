import { headers } from "next/headers"
import type { PoolClient } from "pg"
import { query, tx } from "./db"
import type { CurrentUser } from "./types"

const WINDOW_SECONDS = 10 * 60
// 스키마 준비(727001)와 겹치지 않는 잠금 번호.
const LOCK_KEY = 727002

// 10분 동안 받는 수. 흐름 E2E와 보통 사용은 이 수에 한참 못 미치고, 버튼을 반복해 누르거나 비밀번호를 계속 바꿔 넣는 경우만 막는다.
// 주소 단위 한도는 발표장처럼 여러 사람이 한 공유기(같은 주소)로 들어와도 막히지 않을 만큼 넉넉히 둔다.
// - 로그인은 '이메일+접속 주소'로 세어, 다른 사람이 일부러 틀려서 내 계정을 잠그지 못하게 한다. 한 주소에서 여러 이메일을 두드리는 건 주소 단위로 막는다.
// - AI는 사람·팀·서비스 전체로 나눠 세어, 계정이나 팀을 새로 만들어도 전체 예산을 넘지 못하게 한다.
export const LIMITS = {
  loginPerEmail: 10,
  loginPerIp: 100,
  signupPerIp: 30,
  aiPerUser: 20,
  aiPerTeam: 60,
  aiTotal: 200,
} as const

type Check = { bucket: string; limit: number }

async function countRecent(client: PoolClient, bucket: string): Promise<number> {
  const r = await client.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM rate_events WHERE bucket = $1 AND created_at > now() - ($2 || ' seconds')::interval`,
    [bucket, String(WINDOW_SECONDS)],
  )
  return r.rows[0]?.n ?? 0
}

// 세기와 기록을 잠금 안에서 함께 해, 동시에 여러 번 보내도 한도를 넘겨 통과하지 못하게 한다. 하나라도 넘으면 아무것도 기록하지 않는다.
async function take(checks: Check[]): Promise<boolean> {
  return tx(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock($1)", [LOCK_KEY])
    for (const c of checks) if ((await countRecent(client, c.bucket)) >= c.limit) return false
    for (const c of checks) await client.query("INSERT INTO rate_events (bucket) VALUES ($1)", [c.bucket])
    // 한 번 쓰고 마는 기록(가입 주소, 이메일+주소)도 남지 않게 하루 지난 기록은 통째로 지운다.
    await client.query("DELETE FROM rate_events WHERE created_at < now() - interval '1 day'")
    return true
  })
}

// Vercel은 x-forwarded-for를 실제 접속 주소로 덮어써서 보낸다. 주소를 못 읽으면 한 묶음으로 센다.
async function clientIp(): Promise<string> {
  const h = await headers()
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim() || "unknown"
  return ip.slice(0, 64)
}

// 로그인 확인 전에 부른다. 동시에 여러 번 보내는 것까지 세려고 시도를 먼저 기록하고, 성공하면 finishLogin이 되돌린다.
export async function startLogin(email: string): Promise<{ allowed: boolean; ip: string }> {
  const ip = await clientIp()
  const allowed = await take([
    { bucket: `login:${email}:${ip}`, limit: LIMITS.loginPerEmail },
    { bucket: `login-ip:${ip}`, limit: LIMITS.loginPerIp },
  ])
  return { allowed, ip }
}

// 로그인에 성공하면 그 이메일의 실패 기록을 지우고, 이번 시도로 늘어난 주소 기록 하나도 되돌린다.
export async function finishLogin(email: string, ip: string) {
  await query("DELETE FROM rate_events WHERE bucket = $1", [`login:${email}:${ip}`])
  await query(
    "DELETE FROM rate_events WHERE ctid = (SELECT ctid FROM rate_events WHERE bucket = $1 ORDER BY created_at DESC LIMIT 1)",
    [`login-ip:${ip}`],
  )
}

// 회원가입은 한 접속 주소에서 10분에 30번까지 받아, 계정을 대량으로 만들어 AI 한도를 피하는 것을 막는다.
export async function takeSignupQuota(): Promise<string | null> {
  const ip = await clientIp()
  if (await take([{ bucket: `signup:${ip}`, limit: LIMITS.signupPerIp }])) return null
  return "가입 요청이 짧은 시간에 너무 많아요. 10분 뒤에 다시 시도해 주세요."
}

// AI 호출 전에 부른다. 한도를 넘으면 사용자에게 보여 줄 이유를, 아니면 null을 돌려주고 호출 한 번을 기록한다.
export async function takeAiQuota(user: CurrentUser): Promise<string | null> {
  const ok = await take([
    { bucket: `ai:user:${user.id}`, limit: LIMITS.aiPerUser },
    { bucket: `ai:team:${user.teamId}`, limit: LIMITS.aiPerTeam },
    { bucket: "ai:all", limit: LIMITS.aiTotal },
  ])
  if (ok) return null
  return "AI 요청이 짧은 시간에 너무 많아요. 팀 AI 예산을 지키려고 10분 동안 잠시 멈춰요. 잠시 뒤 다시 시도해 주세요."
}
