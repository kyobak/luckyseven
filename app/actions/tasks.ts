"use server"

import { revalidatePath } from "next/cache"
import { aiErrorMessage } from "@/lib/ai"
import { requireUser } from "@/lib/auth"
import { query, queryOne, tx } from "@/lib/db"
import { formString, isIsoDate } from "@/lib/format"
import { createGithubIssue, isGithubConfigured, issueBody, updateGithubIssue } from "@/lib/github"
import { takeAiQuota } from "@/lib/rate-limit"
import { addEvent, draftChange, loadTask, reviewPullRequest, suggestAssignee } from "@/lib/tasks"
import type { ActionResult } from "@/lib/types"

function done(message?: string): ActionResult {
  revalidatePath("/", "layout")
  return { ok: true, message }
}

// F4: 담당 팀원이 회의에서 정해진 담당을 수락하면 업무가 시작된다.
export async function acceptTask(taskId: number, _prev: ActionResult | null): Promise<ActionResult> {
  const user = await requireUser()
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
  if (user.role !== "leader") return { ok: false, message: "담당 제안은 팀장이 받을 수 있어요." }
  const task = await loadTask(user.teamId, taskId)
  if (!task || task.status !== "needs_check") return { ok: false, message: "담당을 정할 태스크가 아니에요." }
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
  if (user.role !== "leader") return { ok: false, message: "담당과 마감은 팀장이 확정해요." }
  const assigneeId = Number(formString(form, "assignee"))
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
  if (!task) return { ok: false, message: "태스크를 찾을 수 없어요." }
  if (task.assignee_id !== user.id && user.role !== "leader") return { ok: false, message: "담당 팀원이나 팀장이 이슈를 만들 수 있어요." }
  if (!task.assignee_id || task.status === "needs_check") return { ok: false, message: "담당이 확정된 뒤에 이슈를 만들 수 있어요." }
  if (task.issue_number) return { ok: false, message: "이미 이슈가 있어요." }

  const issueId = await tx(async (client) => {
    // 팀 안에서 이슈 번호가 겹치지 않게 팀 행을 잠그고 번호를 정한다.
    await client.query("SELECT id FROM teams WHERE id = $1 FOR UPDATE", [user.teamId])
    const next = await client.query<{ n: number }>("SELECT COALESCE(MAX(number), 0) + 1 AS n FROM issues WHERE team_id = $1", [user.teamId])
    const r = await client.query<{ id: number }>(
      "INSERT INTO issues (task_id, team_id, number, github_state) VALUES ($1, $2, $3, 'unlinked') RETURNING id",
      [taskId, user.teamId, next.rows[0].n],
    )
    return r.rows[0].id
  })
  await addEvent(taskId, user.id, "issue", `${user.name}님이 이슈를 만들고 담당자 ${task.assignee_name}에게 지정했어요.`)
  if (isGithubConfigured()) await pushToGithub(issueId, taskId, user.teamId)
  return done()
}

export async function retryGithub(taskId: number, _prev: ActionResult | null): Promise<ActionResult> {
  const user = await requireUser()
  const issue = await queryOne<{ id: number }>(
    "SELECT i.id FROM issues i WHERE i.task_id = $1 AND i.team_id = $2 AND i.github_state <> 'linked'",
    [taskId, user.teamId],
  )
  if (!issue) return { ok: false, message: "다시 보낼 이슈가 없어요." }
  if (!isGithubConfigured()) return { ok: false, message: "깃허브 저장소가 연결되지 않았어요." }
  await pushToGithub(issue.id, taskId, user.teamId)
  return done()
}

async function pushToGithub(issueId: number, taskId: number, teamId: number) {
  const task = await loadTask(teamId, taskId)
  if (!task) return
  const assignee = await queryOne<{ github_login: string | null }>("SELECT github_login FROM users WHERE id = $1", [task.assignee_id])
  try {
    const url = await createGithubIssue({ title: task.title, body: issueBody(task), assigneeLogin: assignee?.github_login ?? null })
    await query("UPDATE issues SET github_state = 'linked', github_url = $2, github_error = NULL WHERE id = $1", [issueId, url])
  } catch (err) {
    const message = (err as Error).message
    console.error("github issue failed", message)
    // 팀이 설정을 고칠 수 있게 상태 코드별로 이유를 남긴다(토큰 값은 남기지 않는다).
    const reason = message.includes("401")
      ? "깃허브 토큰이 맞지 않거나 만료됐어요."
      : message.includes("403") || message.includes("404")
        ? "토큰에 이 저장소의 Issues 쓰기 권한이 없거나 GITHUB_REPO가 달라요."
        : message.includes("410")
          ? "저장소에서 Issues 기능이 꺼져 있어요."
          : "깃허브에 보내지 못했어요."
    await query("UPDATE issues SET github_state = 'failed', github_error = $2 WHERE id = $1", [issueId, reason])
  }
}

// F6: 담당 팀원이 PR을 연결하면 AI가 회의 결정·완료 조건과 대조해 판정과 근거를 남긴다.
export async function requestReview(taskId: number, _prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const user = await requireUser()
  const task = await loadTask(user.teamId, taskId)
  if (!task) return { ok: false, message: "태스크를 찾을 수 없어요." }
  if (task.assignee_id !== user.id && user.role !== "leader") return { ok: false, message: "담당 팀원이나 팀장이 검수를 요청할 수 있어요." }
  if (task.status !== "in_progress" && task.status !== "in_review") return { ok: false, message: "진행 중인 태스크만 검수를 요청할 수 있어요." }

  const prUrl = formString(form, "prUrl")
  const prBody = typeof form.get("prBody") === "string" ? (form.get("prBody") as string).trim() : ""
  if (!/^https?:\/\/\S+$/.test(prUrl) || prUrl.length > 500) return { ok: false, message: "PR 링크를 http로 시작하는 주소로 입력해 주세요." }
  if (!prBody) return { ok: false, message: "PR 설명이 비어 있으면 검수할 수 없어요. 무엇을 바꿨는지 붙여 넣어 주세요." }
  if (prBody.length > 10_000) return { ok: false, message: "PR 설명은 10,000자까지 넣을 수 있어요." }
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
  await query(
    `INSERT INTO reviews (task_id, pr_url, pr_body, verdict, reasons, ai_error, requested_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [taskId, prUrl, prBody, verdict, reasons ? JSON.stringify(reasons) : null, aiError, user.id],
  )
  await query("UPDATE tasks SET status = 'in_review', updated_at = now() WHERE id = $1", [taskId])
  await addEvent(taskId, user.id, "review_requested", `${user.name}님이 PR을 연결해 검수를 요청했어요.${verdict ? ` AI 판정: ${verdict}` : ""}`)
  return done(aiError ?? undefined)
}

// F6: 근거를 본 팀장이나 팀원(PR을 올린 본인 포함)이 최종 확인하면 완료된다.
export async function confirmReview(taskId: number, _prev: ActionResult | null): Promise<ActionResult> {
  const user = await requireUser()
  const review = await queryOne<{ id: number }>(
    `SELECT r.id FROM reviews r JOIN tasks t ON t.id = r.task_id
      WHERE r.task_id = $1 AND t.team_id = $2 AND t.status = 'in_review' ORDER BY r.id DESC LIMIT 1`,
    [taskId, user.teamId],
  )
  if (!review) return { ok: false, message: "확인할 검수가 없어요." }
  await query("UPDATE reviews SET confirmed_by = $2, confirmed_at = now() WHERE id = $1", [review.id, user.id])
  await query("UPDATE tasks SET status = 'done', updated_at = now() WHERE id = $1", [taskId])
  await addEvent(taskId, user.id, "confirmed", `${user.name}님이 검수 근거를 확인하고 완료로 바꿨어요.`)
  return done("완료로 바꿨어요.")
}

// F9: 팀원 누구나 결정 변경을 제안할 수 있고, AI가 태스크 수정안을 만든다.
export async function proposeChange(taskId: number, _prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const user = await requireUser()
  const task = await loadTask(user.teamId, taskId)
  if (!task) return { ok: false, message: "태스크를 찾을 수 없어요." }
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
  await query(
    `INSERT INTO change_proposals (task_id, old_decision, new_decision, new_title, new_description, new_done_criteria, proposed_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [taskId, oldDecision, newDecision, draft.title, draft.description, draft.done, user.id],
  )
  await addEvent(taskId, user.id, "change_proposed", `${user.name}님이 결정 변경을 제안했어요. 이전 결정: ${oldDecision} → 새 결정: ${newDecision}`)
  return done(`결정 변경을 제안했어요. 팀장이 승인하면 반영돼요.${note}`)
}

// F9: 팀장이 승인해야 태스크 내용이 바뀌고, 이전·새 결정은 변경 기록에 남는다.
export async function approveChange(taskId: number, _prev: ActionResult | null): Promise<ActionResult> {
  const user = await requireUser()
  if (user.role !== "leader") return { ok: false, message: "결정 변경은 팀장이 승인해요." }
  const task = await loadTask(user.teamId, taskId)
  if (!task) return { ok: false, message: "태스크를 찾을 수 없어요." }
  const proposal = await queryOne<{
    id: number
    old_decision: string
    new_decision: string
    new_decision_id: number | null
    new_title: string
    new_description: string
    new_done_criteria: string
    source_meeting_id: number | null
  }>("SELECT * FROM change_proposals WHERE task_id = $1 AND status = 'pending' ORDER BY id DESC LIMIT 1", [taskId])
  if (!proposal) return { ok: false, message: "승인할 결정 변경이 없어요." }

  await tx(async (client) => {
    let decisionId = proposal.new_decision_id
    if (!decisionId) {
      const d = await client.query<{ id: number }>(
        "INSERT INTO decisions (team_id, meeting_id, text, replaces_id) VALUES ($1, $2, $3, $4) RETURNING id",
        [user.teamId, proposal.source_meeting_id, proposal.new_decision, task.decision_id],
      )
      decisionId = d.rows[0].id
    }
    if (task.decision_id) await client.query("UPDATE decisions SET status = 'superseded' WHERE id = $1", [task.decision_id])
    await client.query(
      `UPDATE tasks SET title = $2, description = $3, done_criteria = $4, decision_id = $5, updated_at = now() WHERE id = $1`,
      [taskId, proposal.new_title, proposal.new_description, proposal.new_done_criteria || task.done_criteria, decisionId],
    )
    await client.query("UPDATE change_proposals SET status = 'approved', approved_by = $2, approved_at = now() WHERE id = $1", [proposal.id, user.id])
    await client.query("INSERT INTO task_events (task_id, actor_id, kind, detail) VALUES ($1, $2, 'change_approved', $3)", [
      taskId,
      user.id,
      `${user.name}님이 결정 변경을 승인했어요. 이전 결정: ${proposal.old_decision} → 새 결정: ${proposal.new_decision}`,
    ])
  })

  // 이미 깃허브 이슈가 있으면 바뀐 내용으로 맞춘다. 실패해도 앱 안의 태스크는 이미 바뀌었다.
  const issue = await queryOne<{ github_url: string | null }>("SELECT github_url FROM issues WHERE task_id = $1 AND github_state = 'linked'", [taskId])
  if (issue?.github_url && isGithubConfigured()) {
    const updated = await loadTask(user.teamId, taskId)
    if (updated) await updateGithubIssue(issue.github_url, { title: updated.title, body: issueBody(updated) }).catch(() => {})
  }
  return done("결정 변경을 반영했어요.")
}
