import Link from "next/link"
import { notFound } from "next/navigation"
import { retryMeeting } from "@/app/actions/meetings"
import { ActionButton, Tabs } from "@/components/forms"
import { SummaryDoc } from "@/components/SummaryDoc"
import { requireUser } from "@/lib/auth"
import { queryOne } from "@/lib/db"
import { parseId } from "@/lib/format"
import { STALE_PENDING_MINUTES } from "@/lib/meetings"
import type { MeetingSummary } from "@/lib/types"

// 이 화면의 서버 동작은 AI 응답을 기다리므로, 잘려서 한 번 더 묻는 경우까지 함수 제한 시간을 넉넉히 둔다(Vercel Fluid 기본·최대 300초).
export const maxDuration = 300

export default async function MeetingPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser()
  const id = parseId((await params).id)
  if (!id) notFound()
  const meeting = await queryOne<{
    id: number
    title: string
    meeting_date: string
    raw_text: string
    ai_status: "pending" | "done" | "failed"
    ai_error: string | null
    summary: MeetingSummary | null
    uploader: string | null
    stale: boolean
  }>(
    `SELECT m.id, m.title, m.meeting_date, m.raw_text, m.ai_status, m.ai_error, m.summary, u.name AS uploader,
            (m.ai_status = 'pending' AND COALESCE(m.ai_started_at, m.created_at) < now() - ($3 || ' minutes')::interval) AS stale
       FROM meetings m LEFT JOIN users u ON u.id = m.uploaded_by
      WHERE m.id = $1 AND m.team_id = $2`,
    [id, user.teamId, String(STALE_PENDING_MINUTES)],
  )
  if (!meeting) notFound()

  const s = meeting.summary
  const doc = s ? (
    <SummaryDoc
      idPrefix="meeting"
      items={{
        decisions: s.decisions.map((text) => ({ text })),
        todos: s.todos.map((t) => ({ title: t.title, assignee: t.assignee, due: t.due_date, href: t.task_id ? `/tasks/${t.task_id}` : undefined })),
        questions: s.open_questions,
        terms: s.terms,
        changes: (s.changes ?? []).map((c) => ({ old: c.old_decision, next: c.new_decision, taskTitle: c.task_title, href: `/tasks/${c.task_id}` })),
      }}
    />
  ) : (
    <div className="empty">
      <strong>아직 정리된 문서가 없어요</strong>
      <p>{meeting.ai_status === "failed" ? "AI 정리에 실패했어요. 위의 'AI 정리 다시 시도'를 눌러 주세요." : "정리가 끝나면 여기에 보여요."}</p>
    </div>
  )

  return (
    <>
      <p className="small" style={{ marginBottom: 16 }}>
        <Link href="/meetings" className="muted">
          ← 회의 목록
        </Link>
      </p>
      <div className="page-head">
        <div>
          <p className="eyebrow">
            {meeting.meeting_date} · 올린 사람 {meeting.uploader ?? "알 수 없음"}
          </p>
          <h1>{meeting.title}</h1>
        </div>
      </div>

      {meeting.ai_status === "failed" || meeting.stale ? (
        <div className="card" style={{ marginBottom: 24 }}>
          <p style={{ marginBottom: 14 }}>{meeting.stale ? "정리하는 중에 멈춘 것 같아요." : (meeting.ai_error ?? "AI 정리에 실패했어요.")} 원문은 저장돼 있어요.</p>
          <ActionButton action={retryMeeting.bind(null, meeting.id)} label="AI 정리 다시 시도" pendingLabel="다시 정리하는 중…" variant="primary" />
        </div>
      ) : null}

      <Tabs
        tabs={[
          { id: "doc", label: "정리된 문서", content: doc },
          {
            id: "raw",
            label: "원문",
            content: (
              <div className="card-white">
                <p className="raw-text">{meeting.raw_text}</p>
              </div>
            ),
          },
        ]}
      />
    </>
  )
}
