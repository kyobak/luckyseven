import Link from "next/link"
import { requireUser } from "@/lib/auth"
import { query } from "@/lib/db"
import { todayInSeoul } from "@/lib/format"
import type { MeetingSummary } from "@/lib/types"
import { MeetingUpload } from "./MeetingUpload"

// 이 화면의 서버 동작은 AI 응답을 기다리므로, 잘려서 한 번 더 묻는 경우까지 함수 제한 시간을 넉넉히 둔다(Vercel Fluid 기본·최대 300초).
export const maxDuration = 300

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
        <Link href="/meetings/team" className="btn btn-outline">
          팀 전체 문서
        </Link>
      </MeetingUpload>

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
          <p>‘회의 올리기’를 눌러 지난 회의 대화를 붙여 넣으면 정리된 문서와 할 일이 만들어져요.</p>
        </div>
      )}
    </>
  )
}
