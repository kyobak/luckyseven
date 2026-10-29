import { describe, expect, it } from "vitest"
import { canAccept, canApproveChange, canAssign, canConfirmReview, canManageIssue, canProposeChange, canRequestReview } from "@/lib/permissions"
import type { TaskStatus } from "@/lib/types"

// README의 '기능별 저장 정보, 권한' 표 한 줄마다 화면과 서버 동작이 같은 규칙을 쓰는지 확인한다.
const leader = { id: 1, role: "leader" as const }
const assignee = { id: 2, role: "member" as const }
const other = { id: 3, role: "member" as const }
const task = (status: TaskStatus, assigneeId: number | null = 2) => ({ status, assignee_id: assigneeId })

describe("F4 태스크 할당: 확정은 팀장, 수락은 담당 팀원", () => {
  it("'확인 필요' 태스크의 담당·마감은 팀장만 확정한다", () => {
    expect(canAssign(leader, task("needs_check", null))).toBe(true)
    expect(canAssign(assignee, task("needs_check", null))).toBe(false)
    expect(canAssign(leader, task("in_progress"))).toBe(false)
  })

  it("'수락 대기' 태스크는 담당 팀원 본인만 수락한다", () => {
    expect(canAccept(assignee, task("pending_accept"))).toBe(true)
    expect(canAccept(other, task("pending_accept"))).toBe(false)
    expect(canAccept(leader, task("pending_accept"))).toBe(false)
    expect(canAccept(assignee, task("in_progress"))).toBe(false)
  })
})

describe("F5 이슈 연동: 담당 팀원과 팀장", () => {
  it("담당 팀원과 팀장은 이슈를 만들고, 다른 팀원은 못 만든다", () => {
    expect(canManageIssue(assignee, task("in_progress"))).toBe(true)
    expect(canManageIssue(leader, task("in_progress"))).toBe(true)
    expect(canManageIssue(other, task("in_progress"))).toBe(false)
  })

  it("담당이 정해지기 전에는 누구도 이슈를 만들지 않는다", () => {
    expect(canManageIssue(leader, task("needs_check", null))).toBe(false)
    expect(canManageIssue(leader, task("needs_check"))).toBe(false)
  })
})

describe("F6 수행 검수: 요청은 담당 팀원(또는 팀장), 최종 확인은 누구나", () => {
  it("진행 중이거나 검수 대기인 태스크만 담당 팀원·팀장이 검수를 요청한다", () => {
    expect(canRequestReview(assignee, task("in_progress"))).toBe(true)
    expect(canRequestReview(leader, task("in_review"))).toBe(true)
    expect(canRequestReview(other, task("in_progress"))).toBe(false)
    expect(canRequestReview(assignee, task("done"))).toBe(false)
  })

  it("검수 대기 태스크는 PR을 올린 본인을 포함해 팀 누구나 최종 확인한다", () => {
    for (const who of [leader, assignee, other]) expect(canConfirmReview(who, task("in_review"))).toBe(true)
    expect(canConfirmReview(leader, task("in_progress"))).toBe(false)
  })

})

describe("F7 결정 변경: 제안은 팀장·팀원, 승인은 팀장", () => {
  it("끝나지 않은 태스크는 팀 누구나 변경을 제안한다", () => {
    for (const who of [leader, assignee, other]) expect(canProposeChange(who, task("in_progress"))).toBe(true)
    expect(canProposeChange(leader, task("done"))).toBe(false)
  })

  it("변경 승인은 팀장만 한다", () => {
    expect(canApproveChange(leader)).toBe(true)
    expect(canApproveChange(assignee)).toBe(false)
  })
})
