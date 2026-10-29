import { STATUS_LABEL } from "@/lib/format"
import type { TaskRow } from "@/lib/types"

export function TaskMeta({ task }: { task: TaskRow }) {
  return (
    <div className="row-meta">
      <span>{task.assignee_name ? `담당 ${task.assignee_name}` : "담당 미정"}</span>
      <span>{task.due_date ? `마감 ${task.due_date}` : "마감 미정"}</span>
    </div>
  )
}

export function TaskChips({ task, showStatus = true }: { task: TaskRow; showStatus?: boolean }) {
  return (
    <div className="chips">
      {showStatus ? <span className="chip chip-indigo">{STATUS_LABEL[task.status]}</span> : null}
      {task.has_pending_change ? <span className="chip chip-ink">결정 변경됨</span> : null}
      {task.issue_number ? <span className="chip">이슈 #{task.issue_number}</span> : null}
      {task.verdict ? <span className="chip chip-outline">AI 판정 {task.verdict}</span> : null}
    </div>
  )
}
