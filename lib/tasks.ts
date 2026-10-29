import { MODEL_FAST, MODEL_REVIEW, asArray, asString, chatJson, clip } from "./ai"
import { query, queryOne } from "./db"
import { isIsoDate, todayInSeoul } from "./format"
import type { TaskRow, TaskStatus, Verdict } from "./types"

const TASK_SELECT = `
  SELECT t.id, t.team_id, t.meeting_id, t.decision_id, t.title, t.description, t.done_criteria,
         t.assignee_id, u.name AS assignee_name, t.due_date, t.status, t.suggestion,
         d.text AS decision_text, m.title AS meeting_title, i.number AS issue_number,
         EXISTS (SELECT 1 FROM change_proposals p WHERE p.task_id = t.id AND p.status = 'pending') AS has_pending_change,
         (SELECT r.verdict FROM reviews r WHERE r.task_id = t.id ORDER BY r.id DESC LIMIT 1) AS verdict
    FROM tasks t
    LEFT JOIN users u ON u.id = t.assignee_id
    LEFT JOIN decisions d ON d.id = t.decision_id
    LEFT JOIN meetings m ON m.id = t.meeting_id
    LEFT JOIN issues i ON i.task_id = t.id`

export async function loadTasks(teamId: number, opts: { assigneeId?: number; status?: TaskStatus } = {}): Promise<TaskRow[]> {
  const params: unknown[] = [teamId]
  let where = "WHERE t.team_id = $1"
  if (opts.assigneeId) {
    params.push(opts.assigneeId)
    where += ` AND t.assignee_id = $${params.length}`
  }
  if (opts.status) {
    params.push(opts.status)
    where += ` AND t.status = $${params.length}`
  }
  return query<TaskRow>(`${TASK_SELECT} ${where} ORDER BY t.due_date NULLS LAST, t.id`, params)
}

export async function loadTask(teamId: number, taskId: number): Promise<TaskRow | null> {
  return queryOne<TaskRow>(`${TASK_SELECT} WHERE t.team_id = $1 AND t.id = $2`, [teamId, taskId])
}

export async function addEvent(taskId: number, actorId: number, kind: string, detail: string) {
  await query("INSERT INTO task_events (task_id, actor_id, kind, detail) VALUES ($1, $2, $3, $4)", [taskId, actorId, kind, detail])
}

// F4: 담당이 없는 할 일에 담당자·마감일을 근거와 함께 제안한다. 확정은 팀장이 한다.
export async function suggestAssignee(teamId: number, task: TaskRow) {
  const members = await query<{ name: string; role: string; open_count: number }>(
    `SELECT u.name, u.role,
            (SELECT count(*)::int FROM tasks t WHERE t.assignee_id = u.id AND t.status IN ('pending_accept', 'in_progress', 'in_review')) AS open_count
       FROM users u WHERE u.team_id = $1 ORDER BY u.id`,
    [teamId],
  )
  const raw = await chatJson({
    model: MODEL_FAST,
    system: "너는 팀 프로젝트의 할 일 담당자를 제안하는 도우미야. 주어진 정보만 근거로 쓰고 반드시 JSON 객체 하나만 출력해.",
    user: `오늘 날짜: ${todayInSeoul()}
할 일: ${task.title}
설명: ${task.description || "없음"}
나온 결정: ${task.decision_text ?? "없음"}
팀원(이름, 역할, 지금 맡은 진행 중인 일 수):
${members.map((m) => `- ${m.name}, ${m.role === "leader" ? "팀장" : "팀원"}, ${m.open_count}개`).join("\n")}

담당자 한 명과 마감일을 제안해. 형식:
{"assignee": "팀원 이름", "due_date": "YYYY-MM-DD", "reason": "이 사람과 날짜를 고른 근거 한두 문장"}`,
    maxTokens: 400,
  })
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  const name = asString(o.assignee, 60)
  const due = asString(o.due_date, 20)
  const suggestion = {
    assignee: members.some((m) => m.name === name) ? name : null,
    due_date: due && isIsoDate(due) ? due : null,
    reason: asString(o.reason) ?? "근거를 받지 못했어요.",
  }
  await query("UPDATE tasks SET suggestion = $2 WHERE id = $1", [task.id, JSON.stringify(suggestion)])
  return suggestion
}

// F6: PR 설명을 회의 결정·완료 조건과 대조해 판정과 근거를 만든다. 최종 판정은 사람이 한다.
export async function reviewPullRequest(task: TaskRow, prUrl: string, prBody: string): Promise<{ verdict: Verdict; reasons: string[] }> {
  const raw = await chatJson({
    model: MODEL_REVIEW,
    system:
      "너는 팀 프로젝트의 결과물이 회의에서 정한 결정과 완료 조건을 지켰는지 대조하는 검수 도우미야. PR 설명에 적힌 사실만 근거로 쓰고, 평가하듯 말하지 말고 어긋난 지점을 알려 줘. 반드시 JSON 객체 하나만 출력해.",
    user: `회의 결정: ${task.decision_text ?? "없음"}
태스크: ${task.title}
태스크 설명: ${task.description || "없음"}
완료 조건: ${task.done_criteria || "없음"}
PR 링크: ${prUrl}
PR 설명:
"""
${clip(prBody, 6000)}
"""

판정은 "충족", "일부 충족", "불일치" 중 하나야. 형식:
{"verdict": "충족", "reasons": ["근거 문장(PR 설명과 결정·완료 조건을 함께 언급)", "..."]}`,
    maxTokens: 700,
  })
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  const verdict = asString(o.verdict, 10)
  const reasons = asArray(o.reasons)
    .map((r) => asString(r, 500))
    .filter((r): r is string => !!r)
    .slice(0, 6)
  if (verdict !== "충족" && verdict !== "일부 충족" && verdict !== "불일치") {
    throw new Error("unexpected verdict")
  }
  return { verdict, reasons: reasons.length ? reasons : ["근거 문장을 받지 못했어요."] }
}

// F9: 팀원이 결정 변경을 제안하면 연결된 태스크의 수정안을 만든다. 승인 전에는 태스크를 바꾸지 않는다.
export async function draftChange(task: TaskRow, oldDecision: string, newDecision: string) {
  const raw = await chatJson({
    model: MODEL_FAST,
    system: "너는 바뀐 결정에 맞춰 할 일의 수정안을 만드는 도우미야. 바뀐 결정에 나온 내용만 쓰고 반드시 JSON 객체 하나만 출력해.",
    user: `이전 결정: ${oldDecision}
새 결정: ${newDecision}
지금 할 일: ${task.title}
지금 설명: ${task.description || "없음"}
지금 완료 조건: ${task.done_criteria || "없음"}

형식: {"task_title": "바뀐 할 일 이름", "task_description": "바뀐 설명 한 문장", "done_criteria": "바뀐 완료 조건 한 문장"}`,
    maxTokens: 400,
  })
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  return {
    title: asString(o.task_title, 120) ?? task.title,
    description: asString(o.task_description) ?? newDecision,
    done: asString(o.done_criteria) ?? task.done_criteria,
  }
}

export type PrepContent = { decisions: string[]; tasks: string[]; open_questions: string[] }

// F7: 다음 회의 전에 지난 결정, 진행 중·미완료 태스크, 미정 사항을 묶는다.
export async function buildMeetingPrep(teamId: number): Promise<{ content: PrepContent; aiUsed: boolean; message?: string }> {
  const decisions = await query<{ text: string }>(
    "SELECT text FROM decisions WHERE team_id = $1 AND status = 'active' ORDER BY id DESC LIMIT 30",
    [teamId],
  )
  const tasks = await loadTasks(teamId)
  const openTasks = tasks.filter((t) => t.status !== "done")
  const meetings = await query<{ summary: { open_questions?: string[] } | null }>(
    "SELECT summary FROM meetings WHERE team_id = $1 AND ai_status = 'done' ORDER BY created_at DESC LIMIT 5",
    [teamId],
  )
  const questions = [...new Set(meetings.flatMap((m) => m.summary?.open_questions ?? []))]
  const taskLines = openTasks.map(
    (t) => `${t.title} — ${t.assignee_name ?? "담당 미정"}, ${t.due_date ?? "마감 미정"}, ${statusText(t.status)}${t.has_pending_change ? ", 결정 변경됨" : ""}`,
  )
  const fallback: PrepContent = { decisions: [], tasks: taskLines, open_questions: [] }
  try {
    const raw = await chatJson({
      model: MODEL_FAST,
      system: "너는 다음 회의를 준비하도록 팀 상황을 짧게 요약하는 도우미야. 주어진 내용만 쓰고 반드시 JSON 객체 하나만 출력해.",
      user: `지난 결정:
${decisions.map((d) => `- ${d.text}`).join("\n") || "- 없음"}
진행 중·미완료 태스크:
${taskLines.map((l) => `- ${l}`).join("\n") || "- 없음"}
미정 사항:
${questions.map((q) => `- ${q}`).join("\n") || "- 없음"}

다음 회의에서 다룰 수 있게 항목마다 한 줄씩 정리해. 형식:
{"decisions": ["..."], "tasks": ["..."], "open_questions": ["..."]}`,
      maxTokens: 900,
    })
    const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
    const pick = (v: unknown) =>
      asArray(v)
        .map((x) => asString(x, 300))
        .filter((x): x is string => !!x)
        .slice(0, 15)
    return { content: { decisions: pick(o.decisions), tasks: pick(o.tasks), open_questions: pick(o.open_questions) }, aiUsed: true }
  } catch {
    return { content: fallback, aiUsed: false, message: "AI 요약에 실패해 미완료 태스크 목록만 보여 드려요." }
  }
}

function statusText(s: TaskStatus) {
  return { needs_check: "확인 필요", pending_accept: "수락 대기", in_progress: "진행 중", in_review: "검수 대기", done: "완료" }[s]
}
