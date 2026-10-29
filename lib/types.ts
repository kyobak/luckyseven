export type Role = "leader" | "member"

export type TaskStatus = "needs_check" | "pending_accept" | "in_progress" | "in_review" | "done"

export type Verdict = "충족" | "일부 충족" | "불일치"

// 회의 한 건을 AI가 정리한 결과. '정리된 문서' 탭이 이 모양 그대로 보여 준다.
export type MeetingSummary = {
  decisions: string[]
  todos: { title: string; assignee: string | null; due_date: string | null; task_id?: number }[]
  open_questions: string[]
  terms: { term: string; meaning: string }[]
  changes: { old_decision: string; new_decision: string; task_title: string; task_id: number }[]
}

export type CurrentUser = {
  id: number
  name: string
  email: string
  role: Role
  teamId: number
  teamName: string
  inviteCode: string
}

export type TaskRow = {
  id: number
  team_id: number
  meeting_id: number | null
  decision_id: number | null
  title: string
  description: string
  done_criteria: string
  assignee_id: number | null
  assignee_name: string | null
  due_date: string | null
  status: TaskStatus
  suggestion: { assignee: string | null; due_date: string | null; reason: string } | null
  decision_text: string | null
  meeting_title: string | null
  issue_number: number | null
  has_pending_change: boolean
  verdict: Verdict | null
}

export type ActionResult = { ok: boolean; message?: string }
