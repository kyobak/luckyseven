import type { Role, TaskStatus } from "./types"

// README '로그인과 역할' 표를 코드로 옮긴 규칙. 서버 동작과 화면이 같은 함수를 써서 둘이 어긋나지 않게 한다.
type Who = { id: number; role: Role }
type TaskLike = { assignee_id: number | null; status: TaskStatus; has_pending_change?: boolean }
type ReviewLike = { requested_by: number | null; verdict: string | null }

const isLeader = (u: Who) => u.role === "leader"
const isAssignee = (u: Who, t: TaskLike) => t.assignee_id !== null && t.assignee_id === u.id

// 담당·마감 확정과 AI 담당 제안은 팀장만, 담당이 비어 '확인 필요'인 태스크에만 한다.
export const canAssign = (u: Who, t: TaskLike) => isLeader(u) && t.status === "needs_check"

// 회의에서 정해진 담당은 그 담당 팀원만 수락한다.
export const canAccept = (u: Who, t: TaskLike) => isAssignee(u, t) && t.status === "pending_accept"

// 이슈 만들기·다시 보내기는 담당이 확정된 태스크에서 담당 팀원이나 팀장이 한다.
export const canManageIssue = (u: Who, t: TaskLike) => (isAssignee(u, t) || isLeader(u)) && t.assignee_id !== null && t.status !== "needs_check"

// PR 연결(검수 요청)은 진행 중이거나 검수 대기인 태스크에서 담당 팀원이나 팀장이 한다.
export const canRequestReview = (u: Who, t: TaskLike) => (isAssignee(u, t) || isLeader(u)) && (t.status === "in_progress" || t.status === "in_review")

// 검수 최종 확인은 근거를 본 팀장·팀원이 하되, PR을 올린 본인은 하지 않는다(스스로 '다 했다'고 판단하던 E5를 막으려고).
// AI가 '불일치'로 본 PR은 바로 완료하지 않고 고쳐서 다시 검수한다. 승인 대기 중인 결정 변경이 있으면 승인이나 거절이 먼저다.
// 확인할 수 없으면 화면에 보여 줄 이유를, 할 수 있으면 null을 돌려준다.
export function confirmBlockReason(u: Who, t: TaskLike, r: ReviewLike | null): string | null {
  if (t.status !== "in_review" || !r) return "확인할 검수가 없어요."
  if (r.requested_by !== null && r.requested_by === u.id) return "PR을 올린 본인은 최종 확인할 수 없어요. 다른 팀원이나 팀장이 근거를 보고 확인해요."
  // 팀장이 대신 검수를 요청했어도, 그 일을 맡은 담당자가 자기 결과물을 완료로 넘기지 못하게 한다.
  if (isAssignee(u, t)) return "내가 맡은 태스크는 직접 최종 확인할 수 없어요. 다른 팀원이나 팀장이 근거를 보고 확인해요."
  if (r.verdict === "불일치") return "AI 판정이 '불일치'라 바로 완료할 수 없어요. 근거에 적힌 부분을 고친 뒤 다시 '검수하기'를 해 주세요."
  if (t.has_pending_change) return "승인을 기다리는 결정 변경이 있어요. 팀장이 승인하거나 거절한 뒤 확인할 수 있어요."
  return null
}
export const canConfirmReview = (u: Who, t: TaskLike, r: ReviewLike | null) => confirmBlockReason(u, t, r) === null

// 결정 변경 제안은 누구나, 승인은 팀장만 한다.
export const canProposeChange = (_u: Who, t: TaskLike) => t.status !== "done"
// 승인 대기 중인 변경은 태스크가 끝난 뒤에도 팀장이 승인할 수 있다(새 제안은 끝나지 않은 태스크에만 올라온다).
export const canApproveChange = (u: Who) => isLeader(u)
// 잘못 뽑히거나 엉뚱한 태스크에 연결된 변경은 팀장이 거절해 태스크를 그대로 둔다.
export const canRejectChange = (u: Who) => isLeader(u)
