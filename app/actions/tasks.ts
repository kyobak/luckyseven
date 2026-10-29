"use server"

import { revalidatePath } from "next/cache"
import { aiErrorMessage } from "@/lib/ai"
import { requireUser } from "@/lib/auth"
import { query, queryOne, tx } from "@/lib/db"
import { formString, isIsoDate, parseId } from "@/lib/format"
import { createGithubIssue, isGithubConfigured, issueBody, updateGithubIssue } from "@/lib/github"
import { canAccept, canApproveChange, canAssign, canManageIssue, canProposeChange, canRejectChange, canRequestReview, confirmBlockReason } from "@/lib/permissions"
import { takeAiQuota } from "@/lib/rate-limit"
import { MAX_PR_CHARS, addEvent, draftChange, dropPendingProposals, loadTask, reviewPullRequest, suggestAssignee } from "@/lib/tasks"
import type { ActionResult, TaskStatus } from "@/lib/types"

function done(message?: string): ActionResult {
  revalidatePath("/", "layout")
  return { ok: true, message }
}

const NOT_FOUND: ActionResult = { ok: false, message: "태스크를 찾을 수 없어요." }

// 결정 변경을 승인하면 깃허브 이슈를 맞추기 전에 먼저 남겨 두는 표시. 맞추면 지운다(중간에 멈춰도 '다시 맞추기'가 보이게).
const GITHUB_SYNC_PENDING = "바뀐 결정을 깃허브 이슈에 아직 맞추지 못했어요(이전 결정 그대로예요)."

// F4: 담당 팀원이 회의에서 정해진 담당을 수락하면 업무가 시작된다.
export async function acceptTask(taskId: number, _prev: ActionResult | null): Promise<ActionResult> {
  const user = await requireUser()
  const task = await loadTask(user.teamId, taskId)
  if (!task) return NOT_FOUND
  if (!canAccept(user, task)) return { ok: false, message: "내가 수락할 수 있는 태스크가 아니에요." }
  // 화면을 연 뒤 상태가 바뀌었을 수 있어 조건을 걸고 바꾼다.
  const rows = await query(
    `UPDATE tasks SET status = 'in_progress', updated_at = now()
      WHERE id = $1 AND team_id = $2 AND assignee_id = $3 AND status = 'pending_accept' RETURNING id`,
    [taskId, user.teamId, user.id],
  )
  if (!rows.length) return { ok: false, message: "내가 수락할 수 있는 태스크가 아니에요." }
  await addEvent(taskId, user.id, "accepted", `${user.name}님이 담당을 수락했어요.`)
  return done("담당을 수락했어요.")
}

// F4: 담당이 정해지지 않은 할 일에 AI 제안을 받는다(확정은 팀장이 따로 한다).
export async function suggestForTask(taskId: number, _prev: ActionResult | null): Promise<ActionResult> {
  const user = await requireUser()
  const task = await loadTask(user.teamId, taskId)
  if (!task) return NOT_FOUND
  if (!canAssign(user, task)) return { ok: false, message: user.role === "leader" ? "담당을 정할 태스크가 아니에요." : "담당 제안은 팀장이 받을 수 있어요." }
  const blocked = await takeAiQuota(user)
  if (blocked) return { ok: false, message: blocked }
  try {
    await suggestAssignee(user.teamId, task)
  } catch (err) {
    return { ok: false, message: aiErrorMessage(err) }
  }
  return done()
}

export async function confirmAssignment(taskId: number, _prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const user = await requireUser()
  const task = await loadTask(user.teamId, taskId)
  if (!task) return NOT_FOUND
  if (!canAssign(user, task)) return { ok: false, message: user.role === "leader" ? "이미 담당이 정해진 태스크예요." : "담당과 마감은 팀장이 확정해요." }
  const assigneeId = parseId(formString(form, "assignee"))
  const due = formString(form, "due")
  if (!assigneeId || !due) return { ok: false, message: "담당자와 마감일을 모두 정해 주세요." }
  if (!isIsoDate(due)) return { ok: false, message: "마감일 형식을 확인해 주세요." }
  const member = await queryOne<{ name: string }>("SELECT name FROM users WHERE id = $1 AND team_id = $2", [assigneeId, user.teamId])
  if (!member) return { ok: false, message: "우리 팀 팀원만 담당자로 정할 수 있어요." }
  const rows = await query(
    `UPDATE tasks SET assignee_id = $3, due_date = $4, status = 'pending_accept', updated_at = now()
      WHERE id = $1 AND team_id = $2 AND status = 'needs_check' RETURNING id`,
    [taskId, user.teamId, assigneeId, due],
  )
  if (!rows.length) return { ok: false, message: "이미 담당이 정해진 태스크예요." }
  await addEvent(taskId, user.id, "assigned", `${user.name}님이 담당 ${member.name}, 마감 ${due}로 확정했어요.`)
  return done("담당과 마감을 확정했어요. 담당 팀원이 수락하면 시작돼요.")
}

// F5: 앱 안에 이슈를 만들고, 팀 저장소가 연결돼 있으면 깃허브 이슈로도 만들어 담당자에게 assign한다.
export async function createIssue(taskId: number, _prev: ActionResult | null): Promise<ActionResult> {
  const user = await requireUser()
  const task = await loadTask(user.teamId, taskId)
  if (!task) return NOT_FOUND
  if (!canManageIssue(user, task)) {
    return { ok: false, message: task.assignee_id ? "담당 팀원이나 팀장이 이슈를 만들 수 있어요." : "담당이 확정된 뒤에 이슈를 만들 수 있어요." }
  }
  if (task.issue_number) return { ok: false, message: "이미 이슈가 있어요." }

  const issueId = await tx(async (client) => {
    // 팀 안에서 이슈 번호가 겹치지 않게 팀 행을 잠그고 번호를 정한다. 두 번 눌려도 이슈는 하나만 생긴다.
    await client.query("SELECT id FROM teams WHERE id = $1 FOR NO KEY UPDATE", [user.teamId])
    const next = await client.query<{ n: number }>("SELECT COALESCE(MAX(number), 0) + 1 AS n FROM issues WHERE team_id = $1", [user.teamId])
    const r = await client.query<{ id: number }>(
      `INSERT INTO issues (task_id, team_id, number, github_state) VALUES ($1, $2, $3, 'unlinked')
       ON CONFLICT (task_id) DO NOTHING RETURNING id`,
      [taskId, user.teamId, next.rows[0].n],
    )
    return r.rows[0]?.id ?? null
  })
  if (!issueId) return { ok: false, message: "이미 이슈가 있어요." }
  await addEvent(taskId, user.id, "issue", `${user.name}님이 이슈를 만들고 담당자 ${task.assignee_name}에게 지정했어요.`)
  if (isGithubConfigured(user.teamId)) await pushToGithub(issueId, taskId, user.teamId)
  return done()
}

export async function retryGithub(taskId: number, _prev: ActionResult | null): Promise<ActionResult> {
  const user = await requireUser()
  const task = await loadTask(user.teamId, taskId)
  if (!task) return NOT_FOUND
  if (!canManageIssue(user, task)) return { ok: false, message: "담당 팀원이나 팀장이 다시 보낼 수 있어요." }
  const issue = await queryOne<{ id: number }>(
    "SELECT i.id FROM issues i WHERE i.task_id = $1 AND i.team_id = $2 AND i.github_state <> 'linked'",
    [taskId, user.teamId],
  )
  if (!issue) return { ok: false, message: "다시 보낼 이슈가 없어요." }
  if (!isGithubConfigured(user.teamId)) return { ok: false, message: "깃허브 저장소가 연결되지 않았어요." }
  await pushToGithub(issue.id, taskId, user.teamId)
  return done()
}

// 깃허브 오류 코드를 팀이 설정을 고칠 수 있는 말로 바꾼다(토큰 값은 남기지 않는다).
function githubReason(message: string) {
  if (message.includes("401")) return "깃허브 토큰이 맞지 않거나 만료됐어요."
  if (message.includes("403") || message.includes("404")) return "토큰에 이 저장소의 Issues 쓰기 권한이 없거나 GITHUB_REPO가 달라요."
  if (message.includes("410")) return "저장소에서 Issues 기능이 꺼져 있어요."
  return "깃허브에 보내지 못했어요."
}

async function pushToGithub(issueId: number, taskId: number, teamId: number) {
  const task = await loadTask(teamId, taskId)
  if (!task) return
  const assignee = await queryOne<{ github_login: string | null }>("SELECT github_login FROM users WHERE id = $1", [task.assignee_id])
  // 이슈 행을 잠그고 보내서, 동시에 눌려도 깃허브 이슈가 두 개 생기지 않게 한다.
  await tx(async (client) => {
    const row = await client.query<{ github_state: string }>("SELECT github_state FROM issues WHERE id = $1 FOR UPDATE", [issueId])
    if (!row.rows.length || row.rows[0].github_state === "linked") return
    // try에는 깃허브 호출만 둔다. DB 오류까지 잡으면 이미 만든 깃허브 이슈를 '실패'로 적어 다시 보내기에서 하나 더 만들 수 있다.
    let url: string | null = null
    let reason = ""
    try {
      url = await createGithubIssue({ title: task.title, body: issueBody(task), assigneeLogin: assignee?.github_login ?? null })
    } catch (err) {
      const message = (err as Error).message
      console.error("github issue failed", message)
      reason = githubReason(message)
    }
    if (url) await client.query("UPDATE issues SET github_state = 'linked', github_url = $2, github_error = NULL WHERE id = $1", [issueId, url])
    else await client.query("UPDATE issues SET github_state = 'failed', github_error = $2 WHERE id = $1", [issueId, reason])
  })
}

// F7: 결정 변경을 승인했는데 깃허브 이슈를 고치지 못했을 때, 이슈 내용을 지금 태스크에 다시 맞춘다.
export async function resyncGithub(taskId: number, _prev: ActionResult | null): Promise<ActionResult> {
  const user = await requireUser()
  const task = await loadTask(user.teamId, taskId)
  if (!task) return NOT_FOUND
  if (!canManageIssue(user, task)) return { ok: false, message: "담당 팀원이나 팀장이 다시 맞출 수 있어요." }
  if (!isGithubConfigured(user.teamId)) return { ok: false, message: "깃허브 저장소가 연결되지 않았어요." }
  const issue = await queryOne<{ id: number; github_url: string | null }>(
    "SELECT id, github_url FROM issues WHERE task_id = $1 AND team_id = $2 AND github_state = 'linked'",
    [taskId, user.teamId],
  )
  if (!issue?.github_url) return { ok: false, message: "다시 맞출 깃허브 이슈가 없어요." }
  const synced = await syncGithubIssue(issue.id, issue.github_url, taskId, user.teamId)
  if (!synced) return { ok: false, message: "이번에도 깃허브 이슈를 고치지 못했어요. 토큰과 저장소 설정을 확인해 주세요." }
  await addEvent(taskId, user.id, "issue_synced", `${user.name}님이 깃허브 이슈 내용을 지금 태스크에 맞췄어요.`)
  return done("깃허브 이슈 내용을 맞췄어요.")
}

// 깃허브 이슈의 제목·내용을 지금 태스크로 고친다. 실패하면 이슈 칸에 이유를 남겨 다시 맞출 수 있게 한다.
async function syncGithubIssue(issueId: number, url: string, taskId: number, teamId: number): Promise<boolean> {
  const task = await loadTask(teamId, taskId)
  if (!task) return false
  try {
    await updateGithubIssue(url, { title: task.title, body: issueBody(task) })
  } catch (err) {
    console.error("github issue update failed", (err as Error).message)
    await query("UPDATE issues SET github_error = $2 WHERE id = $1", [issueId, `깃허브 이슈 내용을 고치지 못했어요(이전 결정 그대로예요). ${githubReason((err as Error).message)}`])
    return false
  }
  await query("UPDATE issues SET github_error = NULL WHERE id = $1", [issueId])
  return true
}

// F6: 담당 팀원이 PR을 연결하면 AI가 회의 결정·완료 조건과 대조해 판정과 근거를 남긴다.
export async function requestReview(taskId: number, _prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const user = await requireUser()
  const task = await loadTask(user.teamId, taskId)
  if (!task) return NOT_FOUND
  if (!canRequestReview(user, task)) {
    return {
      ok: false,
      message: task.status === "in_progress" || task.status === "in_review" ? "담당 팀원이나 팀장이 검수를 요청할 수 있어요." : "진행 중인 태스크만 검수를 요청할 수 있어요.",
    }
  }

  const prUrl = formString(form, "prUrl")
  const prBody = typeof form.get("prBody") === "string" ? (form.get("prBody") as string).trim() : ""
  if (!/^https?:\/\/\S+$/.test(prUrl) || prUrl.length > 500) return { ok: false, message: "PR 링크를 http로 시작하는 주소로 입력해 주세요." }
  if (!prBody) return { ok: false, message: "PR 설명이 비어 있으면 검수할 수 없어요. 무엇을 바꿨는지 붙여 넣어 주세요." }
  if (prBody.length > MAX_PR_CHARS) return { ok: false, message: `PR 설명은 ${MAX_PR_CHARS.toLocaleString()}자까지 넣을 수 있어요.` }
  const blocked = await takeAiQuota(user)
  if (blocked) return { ok: false, message: blocked }

  let verdict: string | null = null
  let reasons: string[] | null = null
  let aiError: string | null = null
  try {
    const result = await reviewPullRequest(task, prUrl, prBody)
    verdict = result.verdict
    reasons = result.reasons
  } catch (err) {
    aiError = `${aiErrorMessage(err)} AI 판정 없이 사람이 근거를 보고 확인해 주세요.`
  }
  // AI를 기다리는 사이 다른 사람이 완료로 바꿨을 수 있어, 태스크 행을 잠그고 아직 진행 중·검수 대기일 때만 저장한다.
  const saved = await tx(async (client) => {
    const locked = await client.query<{ status: string }>("SELECT status FROM tasks WHERE id = $1 FOR NO KEY UPDATE", [taskId])
    const status = locked.rows[0]?.status
    if (status !== "in_progress" && status !== "in_review") return false
    await client.query(
      `INSERT INTO reviews (task_id, pr_url, pr_body, verdict, reasons, ai_error, requested_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [taskId, prUrl, prBody, verdict, reasons ? JSON.stringify(reasons) : null, aiError, user.id],
    )
    await client.query("UPDATE tasks SET status = 'in_review', updated_at = now() WHERE id = $1", [taskId])
    await client.query("INSERT INTO task_events (task_id, actor_id, kind, detail) VALUES ($1, $2, 'review_requested', $3)", [
      taskId,
      user.id,
      `${user.name}님이 PR을 연결해 검수를 요청했어요.${verdict ? ` AI 판정: ${verdict}` : ""}`,
    ])
    return true
  })
  if (!saved) return { ok: false, message: "그사이 완료된 태스크예요. 새로 고침해 주세요." }
  return done(aiError ?? undefined)
}

// F6: 근거를 본 팀장이나 팀원(PR을 올린 본인 제외)이 최종 확인하면 완료된다. 규칙은 lib/permissions.ts confirmBlockReason.
export async function confirmReview(taskId: number, _prev: ActionResult | null): Promise<ActionResult> {
  const user = await requireUser()
  const task = await loadTask(user.teamId, taskId)
  if (!task) return NOT_FOUND
  // 태스크 행을 잠근 뒤 검수·결정 변경을 새로 읽어 확인해, 두 번 눌리거나 그사이 변경이 올라와도 규칙대로만 완료한다.
  const result = await tx(async (client) => {
    const locked = await client.query<{ status: TaskStatus; assignee_id: number | null }>(
      "SELECT status, assignee_id FROM tasks WHERE id = $1 AND team_id = $2 FOR NO KEY UPDATE",
      [taskId, user.teamId],
    )
    if (!locked.rows[0]) return "확인할 검수가 없어요."
    const pending = await client.query("SELECT 1 FROM change_proposals WHERE task_id = $1 AND status = 'pending'", [taskId])
    const review = await client.query<{ id: number; requested_by: number | null; verdict: string | null }>(
      "SELECT id, requested_by, verdict FROM reviews WHERE task_id = $1 ORDER BY id DESC LIMIT 1",
      [taskId],
    )
    const blocked = confirmBlockReason(user, { ...locked.rows[0], has_pending_change: (pending.rowCount ?? 0) > 0 }, review.rows[0] ?? null)
    if (blocked || !review.rows[0]) return blocked ?? "확인할 검수가 없어요."
    await client.query("UPDATE reviews SET confirmed_by = $2, confirmed_at = now() WHERE id = $1", [review.rows[0].id, user.id])
    await client.query("UPDATE tasks SET status = 'done', updated_at = now() WHERE id = $1", [taskId])
    await client.query("INSERT INTO task_events (task_id, actor_id, kind, detail) VALUES ($1, $2, 'confirmed', $3)", [
      taskId,
      user.id,
      `${user.name}님이 검수 근거를 확인하고 완료로 바꿨어요.`,
    ])
    return null
  })
  if (result) return { ok: false, message: result }
  return done("완료로 바꿨어요.")
}

// F7: 팀원 누구나 결정 변경을 제안할 수 있고, AI가 태스크 수정안을 만든다.
export async function proposeChange(taskId: number, _prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const user = await requireUser()
  const task = await loadTask(user.teamId, taskId)
  if (!task) return NOT_FOUND
  if (!canProposeChange(user, task)) return { ok: false, message: "끝난 태스크의 결정은 바꿀 수 없어요." }
  if (task.has_pending_change) return { ok: false, message: "이미 승인을 기다리는 결정 변경이 있어요." }
  const newDecision = formString(form, "newDecision")
  if (!newDecision) return { ok: false, message: "바뀐 결정을 입력해 주세요." }
  if (newDecision.length > 300) return { ok: false, message: "바뀐 결정은 300자까지 쓸 수 있어요." }
  const oldDecision = task.decision_text ?? task.title
  let draft = { title: task.title, description: newDecision, done: task.done_criteria }
  let note = ""
  const blocked = await takeAiQuota(user)
  if (blocked) {
    note = ` (${blocked} 수정안 없이 새 결정만 올렸어요.)`
  } else {
    try {
      draft = await draftChange(task, oldDecision, newDecision)
    } catch (err) {
      note = ` (${aiErrorMessage(err)} 수정안 없이 새 결정만 올렸어요.)`
    }
  }
  // AI를 기다리는 사이 다른 제안이 올라왔거나 태스크가 끝났으면 넣지 않는다(한 태스크에 승인 대기 제안은 하나만).
  // 태스크 행을 잠그고 확인해 동시에 올린 제안·회의 정리와 겹치지 않게 한다.
  const inserted = await tx(async (client) => {
    const locked = await client.query<{ status: string }>("SELECT status FROM tasks WHERE id = $1 AND team_id = $2 FOR NO KEY UPDATE", [taskId, user.teamId])
    if (!locked.rows[0] || locked.rows[0].status === "done") return false
    const r = await client.query(
      `INSERT INTO change_proposals (task_id, old_decision, new_decision, new_title, new_description, new_done_criteria, proposed_by)
       SELECT $1, $2, $3, $4, $5, $6, $7
        WHERE NOT EXISTS (SELECT 1 FROM change_proposals WHERE task_id = $1 AND status = 'pending')`,
      [taskId, oldDecision, newDecision, draft.title, draft.description, draft.done, user.id],
    )
    return (r.rowCount ?? 0) > 0
  })
  if (!inserted) return { ok: false, message: "이미 승인을 기다리는 결정 변경이 있거나 끝난 태스크예요." }
  await addEvent(taskId, user.id, "change_proposed", `${user.name}님이 결정 변경을 제안했어요. 이전 결정: ${oldDecision} → 새 결정: ${newDecision}`)
  return done(`결정 변경을 제안했어요. 팀장이 승인하면 반영돼요.${note}`)
}

// F7: 팀장이 승인해야 태스크 내용이 바뀌고, 이전·새 결정은 변경 기록에 남는다.
export async function approveChange(taskId: number, proposalId: number, _prev: ActionResult | null): Promise<ActionResult> {
  const user = await requireUser()
  const task = await loadTask(user.teamId, taskId)
  if (!task) return NOT_FOUND
  if (!canApproveChange(user)) return { ok: false, message: "결정 변경은 팀장이 승인해요." }
  if (!parseId(proposalId)) return { ok: false, message: "승인할 결정 변경이 없어요." }

  const approved = await tx(async (client) => {
    // 태스크 행을 잠그고 승인해, 두 번 눌리거나 새 제안·회의 정리와 겹쳐도 한 번만 반영되게 한다. 결정·완료 조건도 잠근 뒤 값을 쓴다.
    const locked = await client.query<{ decision_id: number | null; done_criteria: string }>(
      "SELECT decision_id, done_criteria FROM tasks WHERE id = $1 AND team_id = $2 FOR NO KEY UPDATE",
      [taskId, user.teamId],
    )
    const current = locked.rows[0]
    if (!current) return null
    const found = await client.query<{
      id: number
      old_decision: string
      new_decision: string
      new_decision_id: number | null
      new_title: string
      new_description: string
      new_done_criteria: string
      source_meeting_id: number | null
    }>("SELECT * FROM change_proposals WHERE id = $2 AND task_id = $1 AND status = 'pending'", [taskId, proposalId])
    const proposal = found.rows[0]
    if (!proposal) return null
    let decisionId = proposal.new_decision_id
    if (!decisionId) {
      const d = await client.query<{ id: number }>(
        "INSERT INTO decisions (team_id, meeting_id, text, replaces_id) VALUES ($1, $2, $3, $4) RETURNING id",
        [user.teamId, proposal.source_meeting_id, proposal.new_decision, current.decision_id],
      )
      decisionId = d.rows[0].id
    }
    // 이전 결정은 같은 결정을 쓰는 끝나지 않은 다른 태스크가 없을 때만 '바뀐 결정'으로 돌린다(그 태스크는 아직 그 결정대로다).
    if (current.decision_id) {
      await client.query(
        `UPDATE decisions SET status = 'superseded' WHERE id = $1
           AND NOT EXISTS (SELECT 1 FROM tasks WHERE decision_id = $1 AND id <> $2 AND status <> 'done')`,
        [current.decision_id, taskId],
      )
    }
    await client.query(
      `UPDATE tasks SET title = $2, description = $3, done_criteria = $4, decision_id = $5, updated_at = now() WHERE id = $1`,
      [taskId, proposal.new_title, proposal.new_description, proposal.new_done_criteria || current.done_criteria, decisionId],
    )
    await client.query("UPDATE change_proposals SET status = 'approved', approved_by = $2, approved_at = now() WHERE id = $1", [proposal.id, user.id])
    // 같은 태스크에 남은 옛 제안은 이번 승인으로 의미가 없어져 지운다('결정 변경됨'이 남지 않게).
    await dropPendingProposals(client, taskId)
    await client.query("UPDATE issues SET github_error = $2 WHERE task_id = $1 AND github_state = 'linked'", [taskId, GITHUB_SYNC_PENDING])
    await client.query("INSERT INTO task_events (task_id, actor_id, kind, detail) VALUES ($1, $2, 'change_approved', $3)", [
      taskId,
      user.id,
      `${user.name}님이 결정 변경을 승인했어요. 이전 결정: ${proposal.old_decision} → 새 결정: ${proposal.new_decision}`,
    ])
    return proposal
  })
  if (!approved) return { ok: false, message: "승인할 결정 변경이 없거나 그사이 바뀌었어요. 새로 고침해 주세요." }

  // 이미 깃허브 이슈가 있으면 바뀐 내용으로 맞춘다. 실패하면 이슈 칸에 이유와 '이슈 내용 다시 맞추기'를 띄운다.
  const issue = await queryOne<{ id: number; github_url: string | null }>(
    "SELECT id, github_url FROM issues WHERE task_id = $1 AND github_state = 'linked'",
    [taskId],
  )
  if (issue?.github_url && isGithubConfigured(user.teamId)) {
    const synced = await syncGithubIssue(issue.id, issue.github_url, taskId, user.teamId)
    if (!synced) {
      await addEvent(taskId, user.id, "issue_sync_failed", "결정 변경은 반영했지만 깃허브 이슈 내용은 고치지 못했어요.")
      return done("결정 변경은 반영했지만 깃허브 이슈는 고치지 못했어요. 이슈 칸에서 '이슈 내용 다시 맞추기'를 눌러 주세요.")
    }
  }
  return done("결정 변경을 반영했어요.")
}

// F7: 잘못 뽑히거나 엉뚱한 태스크에 연결된 결정 변경은 팀장이 거절한다. 태스크는 지금 결정 그대로 두고 기록만 남긴다.
export async function rejectChange(taskId: number, proposalId: number, _prev: ActionResult | null): Promise<ActionResult> {
  const user = await requireUser()
  const task = await loadTask(user.teamId, taskId)
  if (!task) return NOT_FOUND
  if (!canRejectChange(user)) return { ok: false, message: "결정 변경은 팀장이 거절해요." }
  if (!parseId(proposalId)) return { ok: false, message: "거절할 결정 변경이 없어요." }
  const rejected = await tx(async (client) => {
    await client.query("SELECT 1 FROM tasks WHERE id = $1 AND team_id = $2 FOR NO KEY UPDATE", [taskId, user.teamId])
    const found = await client.query<{ new_decision: string }>(
      "SELECT new_decision FROM change_proposals WHERE id = $2 AND task_id = $1 AND status = 'pending'",
      [taskId, proposalId],
    )
    if (!found.rows[0]) return null
    // 제안을 지우고, 그 제안이 만든 새 결정은 다른 곳에서 쓰이지 않으면 '바뀐 결정'으로 돌려 팀 문서에 남지 않게 한다.
    await dropPendingProposals(client, taskId)
    await client.query("INSERT INTO task_events (task_id, actor_id, kind, detail) VALUES ($1, $2, 'change_rejected', $3)", [
      taskId,
      user.id,
      `${user.name}님이 결정 변경을 거절했어요. 지금 결정을 유지해요. 거절한 새 결정: ${found.rows[0].new_decision}`,
    ])
    return found.rows[0]
  })
  if (!rejected) return { ok: false, message: "거절할 결정 변경이 없거나 그사이 바뀌었어요. 새로 고침해 주세요." }
  return done("결정 변경을 거절했어요. 태스크는 지금 결정 그대로예요.")
}
