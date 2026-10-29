import Link from "next/link"
import { TaskChips, TaskMeta } from "@/components/TaskBits"
import { requireUser } from "@/lib/auth"
import { loadTasks } from "@/lib/tasks"

export default async function ReviewsPage() {
  const user = await requireUser()
  const tasks = await loadTasks(user.teamId, { status: "in_review" })
  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">{user.teamName}</p>
          <h1>검수 대기</h1>
          <p>PR이 연결된 태스크예요. 회의 결정·완료 조건과 AI 판정의 근거를 보고, 팀장·팀원 누구나 최종 확인할 수 있어요.</p>
        </div>
      </div>
      {tasks.length ? (
        <ul className="rows">
          {tasks.map((t) => (
            <li key={t.id} className="row">
              <div className="row-main">
                <Link href={`/tasks/${t.id}`} className="row-title">
                  {t.title}
                </Link>
                <TaskMeta task={t} />
              </div>
              <TaskChips task={t} showStatus={false} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty">
          <strong>검수를 기다리는 태스크가 없어요</strong>
          <p>담당 팀원이 태스크에서 ‘PR 연결’을 하면 여기에 모여요.</p>
        </div>
      )}
    </>
  )
}
