import type { PoolClient } from "pg"
import { AiError, MODEL_FAST, aiErrorMessage, asArray, asString, chatJson, clip } from "./ai"
import { query, queryOne, tx } from "./db"
import { isIsoDate } from "./format"
import type { MeetingSummary } from "./types"

// 올릴 수 있는 길이와 AI에 보내는 길이를 같게 둔다(뒷부분이 말없이 빠지지 않게).
export const MAX_MEETING_CHARS = 20_000
// 회의가 이보다 오래 '정리 중'이면 처리 중에 서버가 멈춘 것으로 보고 다시 정리할 수 있게 한다.
export const STALE_PENDING_MINUTES = 3

export type Member = { id: number; name: string; role: string }
export type OpenDecision = { id: number; text: string; task_id: number; task_title: string }

type ParsedTodo = {
  title: string
  detail: string | null
  assignee: string | null
  due_date: string | null
  done_criteria: string | null
  decision: string | null
}

type ParsedChange = {
  decision_id: number
  new_decision: string
  task_title: string
  task_description: string
  done_criteria: string
}

export const SYSTEM_PROMPT = `너는 팀 프로젝트 회의를 정리해 업무로 연결하는 도우미야.
회의 대화에 실제로 나온 내용만 정리하고, 없는 내용을 지어내지 마.
문구는 회의 대화의 표현을 최대한 그대로 써. 예를 들어 '신고 카테고리'를 '신고 유형'처럼 다른 말로 바꾸지 마.
반드시 JSON 객체 하나만 출력해.`

function normalize(s: string) {
  return s.replace(/\s+/g, "").toLowerCase()
}

export function buildPrompt(title: string, date: string, raw: string, members: Member[], open: OpenDecision[]) {
  const memberLine = members.map((m) => `${m.name}(${m.role === "leader" ? "팀장" : "팀원"})`).join(", ")
  const openLines = open.length
    ? open.map((d) => `- [${d.id}] ${d.text} (연결된 할 일: ${d.task_title})`).join("\n")
    : "- 없음"
  return `회의 제목: ${title}
회의 날짜: ${date} (연도가 없는 날짜는 이 날짜를 기준으로 YYYY-MM-DD로 바꿔)
팀원 이름: ${memberLine}

이전 회의에서 정해져 아직 진행 중인 결정:
${openLines}

회의 대화:
"""
${clip(raw, MAX_MEETING_CHARS)}
"""

아래 형식의 JSON으로 답해.
{
  "decisions": ["이번 회의에서 정한 결정 문장"],
  "todos": [{"title": "할 일 이름(짧게, 회의 표현 그대로)", "detail": "무엇을 하는지 한 문장", "assignee": "담당 팀원 이름 또는 null", "due_date": "YYYY-MM-DD 또는 null", "done_criteria": "끝났다고 볼 수 있는 조건 한 문장 또는 null", "decision_index": 이 할 일이 나온 결정의 decisions 안 순서(0부터) 또는 null}],
  "open_questions": ["아직 정하지 못한 것"],
  "terms": [{"term": "용어", "meaning": "처음 보는 사람도 알 수 있는 풀이"}],
  "changes": [{"decision_id": 이전 결정 번호, "new_decision": "바뀐 결정 문장", "task_title": "바뀐 결정에 맞춘 할 일 이름", "task_description": "바뀐 할 일 설명 한 문장", "done_criteria": "바뀐 완료 조건 한 문장"}]
}

규칙:
- decisions에는 이번 회의에서 정한 결정을 모두 넣어. 이전 결정을 바꾼 결정도 넣고, 그 문장을 changes의 new_decision에 글자 그대로 똑같이 써.
- assignee는 위 팀원 이름 중 하나일 때만 쓰고, 대화에서 담당자를 정하지 않았으면 null.
- due_date는 대화에 마감이 나올 때만 쓰고, 아니면 null.
- changes에는 이번 회의가 위 '이전 결정'을 분명히 뒤집거나 바꾼 경우만 넣어. 관련만 있고 바뀌지 않았으면 넣지 마.
- 이전 결정이 바뀌어서 고쳐야 하는 할 일은 todos에 넣지 말고 changes에만 넣어.
- terms에는 처음 보는 사람이 헷갈릴 만한 용어만 넣고, 없으면 빈 배열로 둬.
- 응답이 길어지지 않게 detail·done_criteria·task_description은 40자 안쪽 한 문장으로 쓰고, 결정 문장을 todos에 다시 적지 말고 decision_index로 가리켜.`
}

// decision_index(0부터, 숫자 문자열도 받음)가 가리키는 결정 문장. 범위를 벗어나면 null.
function decisionAt(raw: (string | null)[], index: unknown): string | null {
  const n = typeof index === "string" && index.trim() !== "" ? Number(index) : index
  return typeof n === "number" && Number.isInteger(n) && n >= 0 ? raw[n] ?? null : null
}

// AI 응답을 검사해 쓸 수 있는 값만 남긴다. 단위 테스트에서도 쓴다.
export function parseResult(raw: unknown, openIds: Set<number>) {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  // decision_index는 AI가 보낸 원래 배열의 순서를 가리키므로, 빈 값을 거르기 전 배열로 찾는다.
  const rawDecisions = asArray(obj.decisions).map((d) => asString(d))
  const decisions = rawDecisions.filter((d): d is string => !!d).slice(0, 30)
  const todos: ParsedTodo[] = asArray(obj.todos)
    .map((t) => {
      const o = (t && typeof t === "object" ? t : {}) as Record<string, unknown>
      const title = asString(o.title, 120)
      if (!title) return null
      const due = asString(o.due_date, 20)
      return {
        title,
        detail: asString(o.detail),
        assignee: asString(o.assignee, 60),
        due_date: due && isIsoDate(due) ? due : null,
        done_criteria: asString(o.done_criteria),
        // 결정 문장을 되풀이하지 않도록 순서(decision_index)로 받는다. 예전 형식(decision 문장)도 받는다.
        decision: decisionAt(rawDecisions, o.decision_index) ?? asString(o.decision),
      }
    })
    .filter((t): t is ParsedTodo => !!t)
    .slice(0, 30)
  const openQuestions = asArray(obj.open_questions)
    .map((q) => asString(q))
    .filter((q): q is string => !!q)
    .slice(0, 20)
  const terms = asArray(obj.terms)
    .map((t) => {
      const o = (t && typeof t === "object" ? t : {}) as Record<string, unknown>
      const term = asString(o.term, 60)
      const meaning = asString(o.meaning)
      return term && meaning ? { term, meaning } : null
    })
    .filter((t): t is { term: string; meaning: string } => !!t)
    .slice(0, 20)
  const changes: ParsedChange[] = asArray(obj.changes)
    .map((c) => {
      const o = (c && typeof c === "object" ? c : {}) as Record<string, unknown>
      const id = typeof o.decision_id === "number" ? o.decision_id : Number(o.decision_id)
      const newDecision = asString(o.new_decision)
      const taskTitle = asString(o.task_title, 120)
      if (!openIds.has(id) || !newDecision || !taskTitle) return null
      return {
        decision_id: id,
        new_decision: newDecision,
        task_title: taskTitle,
        task_description: asString(o.task_description) ?? newDecision,
        done_criteria: asString(o.done_criteria) ?? "",
      }
    })
    .filter((c): c is ParsedChange => !!c)
  return { decisions, todos, openQuestions, terms, changes }
}

export function findMember(members: Member[], name: string | null): Member | null {
  if (!name) return null
  const n = normalize(name)
  return members.find((m) => normalize(m.name) === n) ?? members.find((m) => n.includes(normalize(m.name))) ?? null
}

async function insertDecision(client: PoolClient, teamId: number, meetingId: number, text: string, replacesId: number | null) {
  const r = await client.query<{ id: number }>(
    "INSERT INTO decisions (team_id, meeting_id, text, replaces_id) VALUES ($1, $2, $3, $4) RETURNING id",
    [teamId, meetingId, text, replacesId],
  )
  return r.rows[0].id
}

// 회의 한 건을 AI로 정리해 팀 메모리(결정·할 일·미정 사항·용어)에 쌓고, 바뀐 결정은 연결된 태스크에 수정안으로 띄운다.
export async function processMeeting(meetingId: number, teamId: number, actorId: number): Promise<{ ok: boolean; message?: string }> {
  const meeting = await queryOne<{ title: string; meeting_date: string; raw_text: string }>(
    "SELECT title, meeting_date, raw_text FROM meetings WHERE id = $1 AND team_id = $2",
    [meetingId, teamId],
  )
  if (!meeting) return { ok: false, message: "회의를 찾을 수 없어요." }

  const members = await query<Member>("SELECT id, name, role FROM users WHERE team_id = $1 ORDER BY id", [teamId])
  const open = await query<OpenDecision>(
    `SELECT d.id, d.text, t.id AS task_id, t.title AS task_title
       FROM decisions d
       JOIN tasks t ON t.decision_id = d.id
      WHERE d.team_id = $1 AND d.status = 'active' AND t.status <> 'done'
        AND (d.meeting_id IS NULL OR d.meeting_id <> $2)
        AND NOT EXISTS (SELECT 1 FROM change_proposals p WHERE p.task_id = t.id AND p.status = 'pending')
      ORDER BY d.id DESC
      LIMIT 40`,
    [teamId, meetingId],
  )

  let parsed: ReturnType<typeof parseResult>
  try {
    const raw = await chatJson({
      model: MODEL_FAST,
      reasoningEffort: "low",
      system: SYSTEM_PROMPT,
      user: buildPrompt(meeting.title, meeting.meeting_date, meeting.raw_text, members, open),
      // 긴 회의는 추론에만 2,000토큰 가까이 쓰여 답이 잘렸다(2026-10-30 재현). 넉넉히 잡고, 잘리면 chatJson이 두 배로 다시 묻는다.
      maxTokens: 8000,
      timeoutMs: 90_000,
    })
    parsed = parseResult(raw, new Set(open.map((d) => d.id)))
  } catch (err) {
    const message = aiErrorMessage(err)
    await query("UPDATE meetings SET ai_status = 'failed', ai_error = $2 WHERE id = $1", [meetingId, message])
    console.error("회의 AI 정리 실패", { meetingId, kind: err instanceof AiError ? err.kind : "unknown", chars: meeting.raw_text.length })
    if (!(err instanceof AiError)) console.error(err)
    return { ok: false, message }
  }

  await tx(async (client) => {
    const decisionIds = new Map<string, number>()
    for (const text of parsed.decisions) {
      if (decisionIds.has(text)) continue
      const replaced = parsed.changes.find((c) => c.new_decision === text)
      decisionIds.set(text, await insertDecision(client, teamId, meetingId, text, replaced?.decision_id ?? null))
    }

    const summary: MeetingSummary = {
      decisions: [...decisionIds.keys()],
      todos: [],
      open_questions: parsed.openQuestions,
      terms: parsed.terms,
      changes: [],
    }

    // 바뀐 결정: 승인 전까지 태스크는 그대로 두고 수정안만 만든다(F9).
    for (const change of parsed.changes) {
      const target = open.filter((d) => d.id === change.decision_id)
      let newDecisionId = decisionIds.get(change.new_decision)
      if (!newDecisionId) {
        newDecisionId = await insertDecision(client, teamId, meetingId, change.new_decision, change.decision_id)
        decisionIds.set(change.new_decision, newDecisionId)
        summary.decisions.push(change.new_decision)
      }
      for (const d of target) {
        await client.query(
          `INSERT INTO change_proposals
             (task_id, old_decision, new_decision, new_decision_id, new_title, new_description, new_done_criteria, source_meeting_id, proposed_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [d.task_id, d.text, change.new_decision, newDecisionId, change.task_title, change.task_description, change.done_criteria, meetingId, actorId],
        )
        await client.query("INSERT INTO task_events (task_id, actor_id, kind, detail) VALUES ($1, $2, 'change_proposed', $3)", [
          d.task_id,
          actorId,
          `'${meeting.title}'에서 결정이 바뀌었어요. 이전 결정: ${d.text} → 새 결정: ${change.new_decision}`,
        ])
        summary.changes.push({ old_decision: d.text, new_decision: change.new_decision, task_title: d.task_title, task_id: d.task_id })
      }
    }

    // 새 할 일: 회의에서 정한 담당·마감은 그대로 넣고, 하나라도 비면 '확인 필요'로 둔다(F4).
    const existing = await client.query<{ title: string }>("SELECT title FROM tasks WHERE team_id = $1 AND status <> 'done'", [teamId])
    const existingTitles = new Set(existing.rows.map((r) => normalize(r.title)))
    const changedTitles = new Set(parsed.changes.map((c) => normalize(c.task_title)))
    for (const todo of parsed.todos) {
      const key = normalize(todo.title)
      if (existingTitles.has(key) || changedTitles.has(key)) continue
      existingTitles.add(key)
      const assignee = findMember(members, todo.assignee)
      const status = assignee && todo.due_date ? "pending_accept" : "needs_check"
      const decisionId = todo.decision ? decisionIds.get(todo.decision) ?? null : null
      const task = await client.query<{ id: number }>(
        `INSERT INTO tasks (team_id, meeting_id, decision_id, title, description, done_criteria, assignee_id, due_date, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
        [teamId, meetingId, decisionId, todo.title, todo.detail ?? "", todo.done_criteria ?? "", assignee?.id ?? null, todo.due_date, status],
      )
      await client.query("INSERT INTO task_events (task_id, actor_id, kind, detail) VALUES ($1, $2, 'created', $3)", [
        task.rows[0].id,
        actorId,
        `'${meeting.title}'에서 만들어졌어요.${status === "needs_check" ? " 담당자나 마감일이 정해지지 않아 확인이 필요해요." : ""}`,
      ])
      summary.todos.push({ title: todo.title, assignee: assignee?.name ?? null, due_date: todo.due_date, task_id: task.rows[0].id })
    }

    await client.query("UPDATE meetings SET ai_status = 'done', ai_error = NULL, summary = $2 WHERE id = $1", [
      meetingId,
      JSON.stringify(summary),
    ])
  })
  return { ok: true }
}
