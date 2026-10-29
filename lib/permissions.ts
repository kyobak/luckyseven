import type { Role, TaskStatus } from "./types"

// README '로그인과 역할' 표를 코드로 옮긴 규칙. 서버 동작과 화면이 같은 함수를 써서 둘이 어긋나지 않게 한다.
type Who = { id: number; role: Role }
type TaskLike = { assignee_id: number | null; status: TaskStatus }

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

// 검수 최종 확인은 근거를 본 팀장·팀원 누구나(PR을 올린 본인 포함) 한다.
export const canConfirmReview = (_u: Who, t: TaskLike) => t.status === "in_review"

// 결정 변경 제안은 누구나, 승인은 팀장만 한다.
export const canProposeChange = (_u: Who, t: TaskLike) => t.status !== "done"
// 승인 대기 중인 변경은 태스크가 끝난 뒤에도 팀장이 승인할 수 있다(새 제안은 끝나지 않은 태스크에만 올라온다).
export const canApproveChange = (u: Who) => isLeader(u)
