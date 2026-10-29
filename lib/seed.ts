import bcrypt from "bcryptjs"
import type { PoolClient } from "pg"
import type { MeetingSummary } from "./types"
import { makeInviteCode } from "./invite"

// 흐름 E2E가 쓰는 시드 데이터. docs/scenarios.yaml 맨 위 주석과 같은 값이어야 한다.
// SEED_USER_EMAIL·SEED_USER_PASSWORD가 있을 때만 만든다(로컬 docker 전용, 배포 사이트에는 두지 않는다).
const SEED_MEETING_TEXT = `[1차 기능 회의 — 굿즈 거래 앱 팀]
김팀장: 신고가 너무 쉽게 남발되고 있어. 신고 남용을 막기 위해 본인인증을 도입하자. 본인인증은 이팀원이 11월 7일까지 맡아 줘.
이팀원: 네. 본인인증을 마치지 않은 계정은 신고를 등록할 수 없게 만들게요.
김팀장: 로그인은 이메일 로그인으로 구현하자. 이것도 이팀원이 11월 12일까지 해 줘.
이팀원: 알겠어요.
김팀장: 거래 후기 작성 화면은 이팀원이 11월 14일까지 만들어 주세요.
이팀원: 네, 별점이랑 후기 글을 남기는 화면으로 할게요.
김팀장: 신고 처리 결과를 신고자에게 알려 줄지는 다음 회의에서 정하자.`

type SeedTask = {
  decision: string
  title: string
  description: string
  done: string
  due: string
  status: "in_progress" | "pending_accept"
}

const SEED_TASKS: SeedTask[] = [
  {
    decision: "신고 남용을 막기 위해 본인인증을 도입한다",
    title: "본인인증 구현",
    description: "회원가입할 때 휴대폰 번호로 본인인증을 하고, 인증하지 않은 계정은 신고를 등록하지 못하게 한다.",
    done: "본인인증을 마치지 않은 계정은 신고를 등록할 수 없다",
    due: "2026-11-07",
    status: "in_progress",
  },
  {
    decision: "로그인은 이메일 로그인으로 구현한다",
    title: "이메일 로그인 구현",
    description: "이메일과 비밀번호로 회원가입·로그인·로그아웃을 할 수 있게 한다.",
    done: "이메일과 비밀번호로 로그인하고 로그아웃할 수 있다",
    due: "2026-11-12",
    status: "in_progress",
  },
  {
    decision: "거래 후기 작성 화면은 이팀원이 11월 14일까지 만든다",
    title: "거래 후기 작성 화면 구현",
    description: "거래를 마친 사용자가 별점과 후기 글을 남기는 화면을 만든다.",
    done: "거래를 마친 사용자가 별점과 후기를 남기면 상대방 프로필에 보인다",
    due: "2026-11-14",
    status: "pending_accept",
  },
]

export async function seedIfConfigured(client: PoolClient) {
  const leaderEmail = process.env.SEED_USER_EMAIL?.trim().toLowerCase()
  const leaderPassword = process.env.SEED_USER_PASSWORD
  if (!leaderEmail || !leaderPassword) return

  const existing = await client.query("SELECT 1 FROM users WHERE email = $1", [leaderEmail])
  if (existing.rowCount) return

  const team = await client.query<{ id: number }>(
    "INSERT INTO teams (name, invite_code) VALUES ($1, $2) RETURNING id",
    ["굿즈 거래 앱 팀", makeInviteCode()],
  )
  const teamId = team.rows[0].id

  const leader = await client.query<{ id: number }>(
    `INSERT INTO users (team_id, email, name, password_hash, role)
     VALUES ($1, $2, '김팀장', $3, 'leader') RETURNING id`,
    [teamId, leaderEmail, await bcrypt.hash(leaderPassword, 10)],
  )
  const leaderId = leader.rows[0].id

  let memberId: number | null = null
  const memberEmail = process.env.SEED_MEMBER_EMAIL?.trim().toLowerCase()
  const memberPassword = process.env.SEED_MEMBER_PASSWORD
  if (memberEmail && memberPassword) {
    const member = await client.query<{ id: number }>(
      `INSERT INTO users (team_id, email, name, password_hash, role)
       VALUES ($1, $2, '이팀원', $3, 'member') RETURNING id`,
      [teamId, memberEmail, await bcrypt.hash(memberPassword, 10)],
    )
    memberId = member.rows[0].id
  }

  const summary: MeetingSummary = {
    decisions: SEED_TASKS.map((t) => t.decision),
    todos: SEED_TASKS.map((t) => ({ title: t.title, assignee: memberId ? "이팀원" : null, due_date: t.due })),
    open_questions: ["신고 처리 결과를 신고자에게 알려 줄지"],
    terms: [{ term: "본인인증", meaning: "휴대폰 번호 등으로 실제 사용자임을 확인하는 절차" }],
    changes: [],
  }
  const meeting = await client.query<{ id: number }>(
    `INSERT INTO meetings (team_id, title, meeting_date, raw_text, uploaded_by, ai_status, summary)
     VALUES ($1, '1차 기능 회의', '2026-10-27', $2, $3, 'done', $4) RETURNING id`,
    [teamId, SEED_MEETING_TEXT, leaderId, JSON.stringify(summary)],
  )
  const meetingId = meeting.rows[0].id

  for (const t of SEED_TASKS) {
    const decision = await client.query<{ id: number }>(
      "INSERT INTO decisions (team_id, meeting_id, text) VALUES ($1, $2, $3) RETURNING id",
      [teamId, meetingId, t.decision],
    )
    const status = memberId ? t.status : "needs_check"
    const task = await client.query<{ id: number }>(
      `INSERT INTO tasks (team_id, meeting_id, decision_id, title, description, done_criteria, assignee_id, due_date, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [teamId, meetingId, decision.rows[0].id, t.title, t.description, t.done, memberId, t.due, status],
    )
    await client.query(
      "INSERT INTO task_events (task_id, actor_id, kind, detail) VALUES ($1, $2, 'created', $3)",
      [task.rows[0].id, leaderId, "'1차 기능 회의'에서 만들어졌어요."],
    )
    if (memberId && status === "in_progress") {
      await client.query(
        "INSERT INTO task_events (task_id, actor_id, kind, detail) VALUES ($1, $2, 'accepted', $3)",
        [task.rows[0].id, memberId, "이팀원이 담당을 수락했어요."],
      )
    }
  }
}
