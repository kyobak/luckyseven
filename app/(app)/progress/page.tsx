import Link from "next/link"
import { requireUser } from "@/lib/auth"
import { query } from "@/lib/db"
import { STATUS_LABEL } from "@/lib/format"
import { loadTasks } from "@/lib/tasks"
import type { TaskStatus } from "@/lib/types"

const COLUMNS: TaskStatus[] = ["pending_accept", "in_progress", "in_review", "done"]

// F8: 팀원별 상태와 검수 결과를 근거(태스크) 링크와 함께 보여 준다. 점수는 매기지 않는다.
export default async function ProgressPage() {
  const user = await requireUser()
  const [members, tasks] = await Promise.all([
    query<{ id: number; name: string; role: string }>("SELECT id, name, role FROM users WHERE team_id = $1 ORDER BY id", [user.teamId]),
    loadTasks(user.teamId),
  ])
  const unassigned = tasks.filter((t) => t.status === "needs_check")

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">{user.teamName}</p>
          <h1>진척도</h1>
          <p>팀원별로 맡은 태스크의 상태와 검수 결과예요. 항목을 누르면 해당 태스크와 검수 근거로 이동해요.</p>
        </div>
      </div>

      {tasks.length ? (
        <table className="table">
          <thead>
            <tr>
              <th scope="col">팀원</th>
              {COLUMNS.map((c) => (
                <th key={c} scope="col">
                  {STATUS_LABEL[c]}
                </th>
              ))}
              <th scope="col">태스크와 검수 결과</th>
            </tr>
          </thead>
          <tbody>
            {members.map((m) => {
              const mine = tasks.filter((t) => t.assignee_id === m.id)
              return (
                <tr key={m.id}>
                  <th scope="row" style={{ fontWeight: 480, fontSize: 16, color: "var(--ink)" }}>
                    {m.name}
                    <div className="muted small">{m.role === "leader" ? "팀장" : "팀원"}</div>
                  </th>
                  {COLUMNS.map((c) => (
                    <td key={c}>
                      <span className="stat">{mine.filter((t) => t.status === c).length}</span>
                    </td>
                  ))}
                  <td>
                    {mine.length ? (
                      <div className="stack" style={{ gap: 6 }}>
                        {mine.map((t) => (
                          <Link key={t.id} href={`/tasks/${t.id}`} className="small">
                            {t.title} · {STATUS_LABEL[t.status]}
                            {t.verdict ? ` · AI 판정 ${t.verdict}` : ""}
                          </Link>
                        ))}
                      </div>
                    ) : (
                      <span className="muted small">맡은 태스크가 없어요</span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      ) : (
        <div className="empty">
          <strong>아직 태스크가 없어요</strong>
          <p>회의를 올리면 결정에서 태스크가 만들어지고 팀원별 진척도가 여기에 쌓여요.</p>
        </div>
      )}

      <div className="grid-2" style={{ marginTop: 24 }}>
        <section className="card" aria-labelledby="unassigned-title">
          <h2 id="unassigned-title">담당이 정해지지 않은 일 {unassigned.length}</h2>
          {unassigned.length ? (
            <ul className="bullets" style={{ fontSize: 16 }}>
              {unassigned.map((t) => (
                <li key={t.id}>
                  <Link href={`/tasks/${t.id}`}>{t.title}</Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty-inline">모든 할 일에 담당이 있어요.</p>
          )}
        </section>
        <section className="card" aria-labelledby="invite-title">
          <h2 id="invite-title">팀원 초대</h2>
          <p className="muted" style={{ marginBottom: 12 }}>
            팀원은 회원가입할 때 '초대 코드로 참여'를 고르고 이 코드를 입력해요.
          </p>
          <p className="verdict" style={{ letterSpacing: 2 }}>
            {user.inviteCode}
          </p>
        </section>
      </div>
    </>
  )
}
