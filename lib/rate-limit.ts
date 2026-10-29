import { query, queryOne } from "./db"
import type { CurrentUser } from "./types"

const WINDOW_SECONDS = 10 * 60

// 로그인 실패 10번, AI 호출은 한 사람당 20번·한 팀당 60번까지 10분에 받는다.
// 흐름 E2E와 보통 사용은 이 수에 한참 못 미치고, 버튼을 반복해 누르거나 비밀번호를 계속 바꿔 넣는 경우만 막는다.
export const LIMITS = { loginFailures: 10, aiPerUser: 20, aiPerTeam: 60 } as const

async function countRecent(bucket: string): Promise<number> {
  const row = await queryOne<{ n: number }>(
    `SELECT count(*)::int AS n FROM rate_events WHERE bucket = $1 AND created_at > now() - ($2 || ' seconds')::interval`,
    [bucket, String(WINDOW_SECONDS)],
  )
  return row?.n ?? 0
}

async function record(bucket: string) {
  await query("INSERT INTO rate_events (bucket) VALUES ($1)", [bucket])
  await query("DELETE FROM rate_events WHERE bucket = $1 AND created_at < now() - interval '1 day'", [bucket])
}

export async function isLoginLocked(email: string): Promise<boolean> {
  return (await countRecent(`login:${email}`)) >= LIMITS.loginFailures
}

export async function recordLoginFailure(email: string) {
  await record(`login:${email}`)
}

export async function clearLoginFailures(email: string) {
  await query("DELETE FROM rate_events WHERE bucket = $1", [`login:${email}`])
}

// AI 호출 전에 부른다. 한도를 넘으면 사용자에게 보여 줄 이유를, 아니면 null을 돌려주고 호출 한 번을 기록한다.
export async function takeAiQuota(user: CurrentUser): Promise<string | null> {
  const userBucket = `ai:user:${user.id}`
  const teamBucket = `ai:team:${user.teamId}`
  if ((await countRecent(userBucket)) >= LIMITS.aiPerUser || (await countRecent(teamBucket)) >= LIMITS.aiPerTeam) {
    return "AI 요청이 짧은 시간에 너무 많아요. 팀 AI 예산을 지키려고 10분 동안 잠시 멈춰요. 잠시 뒤 다시 시도해 주세요."
  }
  await record(userBucket)
  await record(teamBucket)
  return null
}
