"use server"

import bcrypt from "bcryptjs"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { createSession, destroySession, requireUser } from "@/lib/auth"
import { query, queryOne, tx } from "@/lib/db"
import { formString } from "@/lib/format"
import { makeInviteCode } from "@/lib/invite"
import { finishLogin, startLogin, takeSignupQuota } from "@/lib/rate-limit"
import type { ActionResult } from "@/lib/types"

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export async function login(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const email = formString(form, "email").toLowerCase()
  const password = typeof form.get("password") === "string" ? (form.get("password") as string) : ""
  if (!email || !password) return { ok: false, message: "이메일과 비밀번호를 모두 입력해 주세요." }
  // 같은 곳에서 같은 이메일로 10분 동안 10번 넘게 틀리면 잠시 막아 비밀번호를 계속 바꿔 넣는 시도를 줄인다.
  const attempt = await startLogin(email)
  if (!attempt.allowed) return { ok: false, message: "로그인 시도가 너무 많아요. 10분 뒤에 다시 시도해 주세요." }
  const user = await queryOne<{ id: number; password_hash: string }>("SELECT id, password_hash FROM users WHERE email = $1", [email])
  // 어느 쪽이 틀렸는지 알려 주지 않아 계정 존재 여부가 드러나지 않게 한다.
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    return { ok: false, message: "이메일 또는 비밀번호가 맞지 않아요." }
  }
  await finishLogin(email, attempt.ip)
  await createSession(user.id)
  redirect("/meetings")
}

export async function signup(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const name = formString(form, "name")
  const email = formString(form, "email").toLowerCase()
  const password = typeof form.get("password") === "string" ? (form.get("password") as string) : ""
  const mode = formString(form, "mode")
  const teamName = formString(form, "teamName")
  const inviteCode = formString(form, "inviteCode").toUpperCase()
  const githubLogin = formString(form, "githubLogin").replace(/^@/, "")

  if (!name || name.length > 30) return { ok: false, message: "이름을 1~30자로 입력해 주세요." }
  if (!EMAIL_RE.test(email) || email.length > 120) return { ok: false, message: "이메일 형식을 확인해 주세요." }
  if (password.length < 8 || password.length > 72) return { ok: false, message: "비밀번호는 8~72자로 정해 주세요." }
  if (githubLogin && !/^[A-Za-z0-9-]{1,39}$/.test(githubLogin)) return { ok: false, message: "깃허브 아이디 형식을 확인해 주세요." }
  if (mode !== "create" && mode !== "join") return { ok: false, message: "팀을 만들지, 초대 코드로 참여할지 골라 주세요." }
  if (mode === "create" && (!teamName || teamName.length > 40)) return { ok: false, message: "팀 이름을 1~40자로 입력해 주세요." }
  if (mode === "join" && !inviteCode) return { ok: false, message: "팀장에게 받은 초대 코드를 입력해 주세요." }

  const blocked = await takeSignupQuota()
  if (blocked) return { ok: false, message: blocked }

  const taken = await queryOne("SELECT 1 FROM users WHERE email = $1", [email])
  if (taken) return { ok: false, message: "이미 가입된 이메일이에요. 로그인해 주세요." }

  let joinTeamId: number | null = null
  if (mode === "join") {
    const team = await queryOne<{ id: number }>("SELECT id FROM teams WHERE invite_code = $1", [inviteCode])
    if (!team) return { ok: false, message: "초대 코드가 맞지 않아요. 팀장에게 다시 확인해 주세요." }
    joinTeamId = team.id
  }

  const hash = await bcrypt.hash(password, 10)
  let userId: number
  try {
    userId = await tx(async (client) => {
      let teamId = joinTeamId
      if (teamId === null) {
        const t = await client.query<{ id: number }>("INSERT INTO teams (name, invite_code) VALUES ($1, $2) RETURNING id", [teamName, makeInviteCode()])
        teamId = t.rows[0].id
      }
      const u = await client.query<{ id: number }>(
        `INSERT INTO users (team_id, email, name, password_hash, role, github_login)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [teamId, email, name, hash, mode === "create" ? "leader" : "member", githubLogin || null],
      )
      return u.rows[0].id
    })
  } catch (err) {
    // 같은 이메일로 거의 동시에 두 번 가입하면 위 확인을 둘 다 지나 DB의 고유 조건(23505)에 걸린다. 오류 화면 대신 안내를 보여 준다.
    const e = err as { code?: string; constraint?: string }
    if (e?.code === "23505" && e.constraint === "users_email_key") return { ok: false, message: "이미 가입된 이메일이에요. 로그인해 주세요." }
    throw err
  }
  await createSession(userId)
  redirect("/meetings")
}

export async function logout() {
  await destroySession()
  // 만료된 세션 정리는 로그아웃할 때 함께 해서 따로 작업을 돌리지 않아도 테이블이 커지지 않게 한다.
  await query("DELETE FROM sessions WHERE expires_at < now()")
  redirect("/")
}

// F5: 깃허브 이슈의 담당자 지정에 쓰는 내 깃허브 아이디. 본인 것만 바꿀 수 있다.
export async function updateGithubLogin(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const user = await requireUser()
  const login = formString(form, "githubLogin").replace(/^@/, "").replace(/^https?:\/\/github\.com\//i, "").replace(/\/+$/, "")
  if (login && !/^[A-Za-z0-9-]{1,39}$/.test(login)) return { ok: false, message: "깃허브 아이디 형식을 확인해 주세요. 영문, 숫자, 하이픈만 쓸 수 있어요." }
  await query("UPDATE users SET github_login = $2 WHERE id = $1", [user.id, login || null])
  revalidatePath("/", "layout")
  return { ok: true, message: login ? `깃허브 아이디를 ${login}(으)로 저장했어요.` : "깃허브 아이디를 지웠어요." }
}
