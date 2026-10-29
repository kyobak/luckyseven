import crypto from "node:crypto"
import { cookies, headers } from "next/headers"
import { redirect } from "next/navigation"
import { query, queryOne } from "./db"
import type { CurrentUser, Role } from "./types"

const COOKIE_NAME = "wf_session"
const SESSION_DAYS = 14

function hashToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex")
}

export async function createSession(userId: number) {
  const token = crypto.randomBytes(32).toString("hex")
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000)
  await query("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)", [
    hashToken(token),
    userId,
    expires,
  ])
  // http인 로컬·docker에서도 로그인되도록, https로 들어온 요청일 때만 secure를 켠다.
  const proto = (await headers()).get("x-forwarded-proto")
  ;(await cookies()).set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: proto === "https",
    path: "/",
    expires,
  })
}

export async function destroySession() {
  const jar = await cookies()
  const token = jar.get(COOKIE_NAME)?.value
  if (token) await query("DELETE FROM sessions WHERE token_hash = $1", [hashToken(token)])
  jar.delete(COOKIE_NAME)
}

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const token = (await cookies()).get(COOKIE_NAME)?.value
  if (!token) return null
  const row = await queryOne<{
    id: number
    name: string
    email: string
    role: Role
    team_id: number
    team_name: string
    invite_code: string
  }>(
    `SELECT u.id, u.name, u.email, u.role, u.team_id, t.name AS team_name, t.invite_code
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       JOIN teams t ON t.id = u.team_id
      WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [hashToken(token)],
  )
  if (!row) return null
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    teamId: row.team_id,
    teamName: row.team_name,
    inviteCode: row.invite_code,
  }
}

// 로그인이 필요한 화면과 서버 동작은 모두 이 함수로 사용자를 확인한다.
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser()
  if (!user) redirect("/login")
  return user
}
