import Link from "next/link"
import { prepareNextMeeting } from "@/app/actions/meetings"
import { ActionButton } from "@/components/forms"
import { requireUser } from "@/lib/auth"
import { query, queryOne } from "@/lib/db"
import { formatDateTime, todayInSeoul } from "@/lib/format"
import type { PrepContent } from "@/lib/tasks"
import type { MeetingSummary } from "@/lib/types"
import { MeetingUpload } from "./MeetingUpload"

const AI_STATUS: Record<string, string> = { done: "정리됨", failed: "정리 실패", pending: "정리 중" }

export default async function MeetingsPage() {
  const user = await requireUser()
  const meetings = await query<{
    id: number
    title: string
    meeting_date: string
    ai_status: string
    summary: MeetingSummary | null
    uploader: string | null
  }>(
    `SELECT m.id, m.title, m.meeting_date, m.ai_status, m.summary, u.name AS uploader
       FROM meetings m LEFT JOIN users u ON u.id = m.uploaded_by
      WHERE m.team_id = $1 ORDER BY m.meeting_date DESC, m.id DESC`,
    [user.teamId],
  )
  const prep = await queryOne<{ content: PrepContent; ai_used: boolean; created_at: string; author: string | null }>(
    `SELECT p.content, p.ai_used, p.created_at, u.name AS author
       FROM meeting_preps p LEFT JOIN users u ON u.id = p.created_by
      WHERE p.team_id = $1 ORDER BY p.id DESC LIMIT 1`,
    [user.teamId],
  )

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">{user.teamName}</p>
          <h1>회의</h1>
          <p>회의가 끝나면 대화를 붙여 넣어요. 결정·할 일·미정 사항·용어로 정리하고, 정해진 담당자에게 바로 이어 줘요.</p>
        </div>
      </div>

      <MeetingUpload today={todayInSeoul()}>
        <ActionButton action={prepareNextMeeting} label="다음 회의 준비" pendingLabel="요약하는 중…" variant="tint" />
        <Link href="/meetings/team" className="btn btn-outline">
          팀 전체 문서
        </Link>
      </MeetingUpload>

      {prep ? (
        <section className="card" aria-labelledby="prep-title" style={{ marginTop: 24 }}>
          <h2 id="prep-title">다음 회의 준비</h2>
          <p className="muted small" style={{ marginBottom: 16 }}>
            {formatDateTime(prep.created_at)} · {prep.author ?? "팀원"} · {prep.ai_used ? "AI 요약" : "AI 없이 미완료 태스크만 모았어요"}
          </p>
          <div className="grid-3">
            <PrepList title="지난 결정" items={prep.content.decisions} />
            <PrepList title="진행 중·미완료 태스크" items={prep.content.tasks} />
            <PrepList title="미정 사항" items={prep.content.open_questions} />
          </div>
        </section>
      ) : null}

      <h2 className="section-title" style={{ marginTop: 40 }}>
        회의 목록
      </h2>
      {meetings.length ? (
        <ul className="rows">
          {meetings.map((m) => (
            <li key={m.id} className="row">
              <div className="row-main">
                <Link href={`/meetings/${m.id}`} className="row-title">
                  {m.title}
                </Link>
                <div className="row-meta">
                  <span>{m.meeting_date}</span>
                  <span>올린 사람 {m.uploader ?? "알 수 없음"}</span>
                  {m.summary ? (
                    <span>
                      결정 {m.summary.decisions.length} · 할 일 {m.summary.todos.length}
                      {m.summary.changes?.length ? ` · 바뀐 결정 ${m.summary.changes.length}` : ""}
                    </span>
                  ) : null}
                </div>
              </div>
              <span className={m.ai_status === "done" ? "chip chip-indigo" : "chip"}>{AI_STATUS[m.ai_status]}</span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty">
          <strong>아직 올린 회의가 없어요</strong>
          <p>'회의 올리기'를 눌러 지난 회의 대화를 붙여 넣으면 정리된 문서와 할 일이 만들어져요.</p>
        </div>
      )}
    </>
  )
}

function PrepList({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <p className="eyebrow">{title}</p>
      {items.length ? (
        <ul className="bullets" style={{ fontSize: 15 }}>
          {items.map((i, n) => (
            <li key={n}>{i}</li>
          ))}
        </ul>
      ) : (
        <p className="empty-inline">없어요.</p>
      )}
    </div>
  )
}
