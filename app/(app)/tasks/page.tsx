import Link from "next/link"
import { TaskChips, TaskMeta } from "@/components/TaskBits"
import { requireUser } from "@/lib/auth"
import { STATUS_LABEL, STATUS_ORDER } from "@/lib/format"
import { loadTasks } from "@/lib/tasks"

const COLUMN_HINT: Record<string, string> = {
  needs_check: "담당자나 마감일이 비어 있어요",
  pending_accept: "담당 팀원의 수락을 기다려요",
  in_progress: "담당 팀원이 작업 중이에요",
  in_review: "근거를 보고 최종 확인해요",
  done: "검수까지 끝났어요",
}

export default async function TaskBoardPage() {
  const user = await requireUser()
  const tasks = await loadTasks(user.teamId)
  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">{user.teamName}</p>
          <h1>태스크 보드</h1>
          <p>회의 결정에서 이어진 태스크를 상태별로 모았어요. 결정이 바뀐 태스크에는 '결정 변경됨'이 붙어요.</p>
        </div>
      </div>
      <div className="board">
        {STATUS_ORDER.map((status) => {
          const items = tasks.filter((t) => t.status === status)
          return (
            <section key={status} className="board-col" aria-labelledby={`col-${status}`}>
              <h2>
                <span id={`col-${status}`} style={{ color: "var(--ink)", fontWeight: 500 }}>
                  {STATUS_LABEL[status]}
                </span>
                <span aria-hidden>{items.length}</span>
              </h2>
              {items.length ? (
                <ul className="rows" style={{ gap: 8 }}>
                  {items.map((t) => (
                    <li key={t.id} className="task-card">
                      <Link href={`/tasks/${t.id}`}>{t.title}</Link>
                      <TaskMeta task={t} />
                      <TaskChips task={t} showStatus={false} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="col-empty">{COLUMN_HINT[status]}</p>
              )}
            </section>
          )
        })}
      </div>
    </>
  )
}
