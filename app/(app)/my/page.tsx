import Link from "next/link"
import { acceptTask } from "@/app/actions/tasks"
import { ActionButton } from "@/components/forms"
import { TaskChips, TaskMeta } from "@/components/TaskBits"
import { requireUser } from "@/lib/auth"
import { loadTasks } from "@/lib/tasks"
import type { TaskStatus } from "@/lib/types"

const SECTIONS: { status: TaskStatus; title: string; empty: string }[] = [
  { status: "pending_accept", title: "수락할 일", empty: "회의에서 새로 정해진 내 담당이 없어요." },
  { status: "in_progress", title: "하고 있는 일", empty: "진행 중인 일이 없어요." },
  { status: "in_review", title: "검수 중인 일", empty: "검수를 기다리는 일이 없어요." },
  { status: "done", title: "끝낸 일", empty: "아직 끝낸 일이 없어요." },
]

export default async function MyTasksPage() {
  const user = await requireUser()
  const tasks = await loadTasks(user.teamId, { assigneeId: user.id })
  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">{user.name}</p>
          <h1>내 업무</h1>
          <p>회의에서 정해진 내 담당과 마감이에요. 누가 따로 알려주지 않아도 여기서 바로 확인하고 수락해요.</p>
        </div>
      </div>
      <div className="stack" style={{ gap: 36 }}>
        {SECTIONS.map((sec) => {
          const items = tasks.filter((t) => t.status === sec.status)
          return (
            <section key={sec.status} aria-labelledby={`my-${sec.status}`}>
              <h2 id={`my-${sec.status}`} className="section-title">
                {sec.title} <span className="muted">{items.length}</span>
              </h2>
              {items.length ? (
                <ul className="rows">
                  {items.map((t) => (
                    <li key={t.id} className="row">
                      <div className="row-main">
                        <Link href={`/tasks/${t.id}`} className="row-title">
                          {t.title}
                        </Link>
                        <TaskMeta task={t} />
                        {t.decision_text ? <p className="muted small">회의 결정: {t.decision_text}</p> : null}
                        {t.done_criteria ? (
                          <p className="muted small">완료 조건: {t.done_criteria}</p>
                        ) : t.status === "pending_accept" ? (
                          <p className="muted small">완료 조건이 아직 없어요. 수락하기 전에 어디까지 하면 끝인지 팀장과 정해요.</p>
                        ) : null}
                      </div>
                      <TaskChips task={t} />
                      {t.status === "pending_accept" ? (
                        <ActionButton action={acceptTask.bind(null, t.id)} label="수락" pendingLabel="수락하는 중…" variant="primary" />
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="empty-inline">{sec.empty}</p>
              )}
            </section>
          )
        })}
      </div>
    </>
  )
}
