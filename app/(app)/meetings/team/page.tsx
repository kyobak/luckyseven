import Link from "next/link"
import { SummaryDoc } from "@/components/SummaryDoc"
import { requireUser } from "@/lib/auth"
import { query } from "@/lib/db"
import { loadTasks } from "@/lib/tasks"
import type { MeetingSummary } from "@/lib/types"

// F3: 여러 회의를 하나로 묶은 팀 전체 최신 문서. 바뀐 결정은 빼고 지금 유효한 것만 보여 준다.
// 회의에서 나왔지만 팀장 승인을 기다리는 바뀐 결정은 '승인 대기'로 표시해 확정된 결정과 헷갈리지 않게 한다.
export default async function TeamDocPage() {
  const user = await requireUser()
  const decisions = await query<{ text: string; meeting_title: string | null; waiting: boolean }>(
    `SELECT d.text, m.title AS meeting_title,
            (EXISTS (SELECT 1 FROM change_proposals p WHERE p.new_decision_id = d.id AND p.status = 'pending')
             AND NOT EXISTS (SELECT 1 FROM tasks t WHERE t.decision_id = d.id)) AS waiting
       FROM decisions d LEFT JOIN meetings m ON m.id = d.meeting_id
      WHERE d.team_id = $1 AND d.status = 'active' ORDER BY d.id DESC`,
    [user.teamId],
  )
  const tasks = (await loadTasks(user.teamId)).filter((t) => t.status !== "done")
  const meetings = await query<{ summary: MeetingSummary }>(
    "SELECT summary FROM meetings WHERE team_id = $1 AND ai_status = 'done' ORDER BY meeting_date DESC, id DESC",
    [user.teamId],
  )
  const questions = [...new Set(meetings.flatMap((m) => m.summary.open_questions ?? []))]
  const termMap = new Map<string, string>()
  for (const m of meetings) for (const t of m.summary.terms ?? []) if (!termMap.has(t.term)) termMap.set(t.term, t.meaning)

  return (
    <>
      <p className="small" style={{ marginBottom: 16 }}>
        <Link href="/meetings" className="muted">
          ← 회의 목록
        </Link>
      </p>
      <div className="page-head">
        <div>
          <p className="eyebrow">{user.teamName}</p>
          <h1>팀 전체 문서</h1>
          <p>지금까지의 회의를 같은 형식으로 묶었어요. 바뀐 결정은 빠지고, 아직 끝나지 않은 할 일만 보여요.</p>
        </div>
      </div>
      {meetings.length ? (
        <SummaryDoc
          idPrefix="team"
          items={{
            decisions: decisions.map((d) => ({
              text: d.text,
              note: [d.waiting ? "승인 대기" : null, d.meeting_title].filter(Boolean).join(" · ") || undefined,
            })),
            todos: tasks.map((t) => ({ title: t.title, assignee: t.assignee_name, due: t.due_date, href: `/tasks/${t.id}` })),
            questions,
            terms: [...termMap].map(([term, meaning]) => ({ term, meaning })),
          }}
        />
      ) : (
        <div className="empty">
          <strong>아직 정리된 회의가 없어요</strong>
          <p>회의를 올리면 팀 전체 문서가 같은 형식으로 쌓여요.</p>
        </div>
      )}
    </>
  )
}
