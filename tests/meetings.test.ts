import { describe, expect, it } from "vitest"
import { findMember, parseResult, type Member } from "@/lib/meetings"

const members: Member[] = [
  { id: 1, name: "김팀장", role: "leader" },
  { id: 2, name: "이팀원", role: "member" },
]

describe("parseResult: AI 회의 정리 응답 검사", () => {
  it("결정·할 일·미정 사항·용어를 그대로 살린다", () => {
    const r = parseResult(
      {
        decisions: ["신고 카테고리는 스팸, 사기 거래, 욕설로 나눈다"],
        todos: [{ title: "신고 카테고리 선택 화면", assignee: "이팀원", due_date: "2026-11-10", decision: "신고 카테고리는 스팸, 사기 거래, 욕설로 나눈다" }],
        open_questions: ["신고 누적 정지 기준"],
        terms: [{ term: "신고 카테고리", meaning: "신고 사유 분류" }],
        changes: [],
      },
      new Set(),
    )
    expect(r.decisions).toHaveLength(1)
    expect(r.todos[0]).toMatchObject({ title: "신고 카테고리 선택 화면", assignee: "이팀원", due_date: "2026-11-10" })
    expect(r.openQuestions).toEqual(["신고 누적 정지 기준"])
    expect(r.terms[0].term).toBe("신고 카테고리")
  })

  it("할 일의 출처 결정은 decision_index로 받아 결정 문장을 되풀이하지 않는다", () => {
    const r = parseResult(
      {
        decisions: ["로그인은 카카오 OAuth만 쓴다", "사진은 가로 1080픽셀로 줄인다"],
        todos: [
          { title: "사진 압축", decision_index: 1 },
          { title: "숫자 문자열", decision_index: "0" },
          { title: "범위 밖", decision_index: 5 },
          { title: "예전 형식", decision: "로그인은 카카오 OAuth만 쓴다" },
        ],
      },
      new Set(),
    )
    expect(r.todos.map((t) => t.decision)).toEqual(["사진은 가로 1080픽셀로 줄인다", "로그인은 카카오 OAuth만 쓴다", null, "로그인은 카카오 OAuth만 쓴다"])
  })

  it("decision_index는 빈 결정을 거르기 전 순서로 찾아 연결이 밀리지 않는다", () => {
    const r = parseResult({ decisions: ["", "채팅은 5초마다 불러온다"], todos: [{ title: "채팅 서버", decision_index: 1 }] }, new Set())
    expect(r.decisions).toEqual(["채팅은 5초마다 불러온다"])
    expect(r.todos[0].decision).toBe("채팅은 5초마다 불러온다")
  })

  it("형식이 틀린 마감일은 버려서 '확인 필요'로 남게 한다", () => {
    const r = parseResult({ todos: [{ title: "관리자 목록", due_date: "11월 10일" }, { title: "후기", due_date: "2026-02-30" }] }, new Set())
    expect(r.todos.map((t) => t.due_date)).toEqual([null, null])
  })

  it("제목 없는 할 일과 이상한 값은 빼고, 응답이 비어도 깨지지 않는다", () => {
    expect(parseResult({ todos: [{ assignee: "이팀원" }, "문자열", null] }, new Set()).todos).toEqual([])
    expect(parseResult(null, new Set())).toEqual({ decisions: [], todos: [], openQuestions: [], terms: [], changes: [] })
  })

  it("결정 변경은 진행 중인 이전 결정 번호를 가리킬 때만 받는다", () => {
    const r = parseResult(
      {
        changes: [
          { decision_id: 99, new_decision: "없는 결정", task_title: "무시" },
          { decision_id: 12, task_title: "새 결정 없음" },
          { decision_id: 12, new_decision: "로그인은 카카오 OAuth만 쓴다", task_title: "카카오 OAuth 로그인 구현" },
          { decision_id: "13", new_decision: "문자열 번호도 받는다", task_title: "다른 결정" },
        ],
      },
      new Set([12, 13]),
    )
    expect(r.changes.map((c) => c.new_decision)).toEqual(["로그인은 카카오 OAuth만 쓴다", "문자열 번호도 받는다"])
    expect(r.changes[0].task_description).toBe("로그인은 카카오 OAuth만 쓴다")
  })

  it("바뀐 할 일 이름이 빠져도 결정 변경은 받는다(이름은 연결된 태스크 이름을 그대로 쓴다)", () => {
    const r = parseResult({ changes: [{ decision_id: 12, new_decision: "로그인은 카카오 OAuth만 쓴다" }] }, new Set([12]))
    expect(r.changes).toHaveLength(1)
    expect(r.changes[0].task_title).toBeNull()
  })

  it("같은 이전 결정에 바뀐 결정이 둘 오면 첫 번째만 받아 수정안이 겹치지 않는다", () => {
    const r = parseResult(
      {
        changes: [
          { decision_id: 12, new_decision: "로그인은 카카오 OAuth만 쓴다", task_title: "카카오 OAuth 로그인 구현" },
          { decision_id: "12", new_decision: "로그인은 구글 OAuth만 쓴다", task_title: "구글 OAuth 로그인 구현" },
        ],
      },
      new Set([12]),
    )
    expect(r.changes.map((c) => c.new_decision)).toEqual(["로그인은 카카오 OAuth만 쓴다"])
  })
})

describe("findMember: 회의 대화의 담당자 이름을 팀원과 맞춘다", () => {
  it("정확히 같은 이름과 호칭이 붙은 이름을 찾는다", () => {
    expect(findMember(members, "이팀원")?.id).toBe(2)
    expect(findMember(members, "이팀원님")?.id).toBe(2)
    expect(findMember(members, " 김 팀장 ")?.id).toBe(1)
  })

  it("팀에 없는 이름이나 빈 값은 담당자로 정하지 않는다", () => {
    expect(findMember(members, "박외부")).toBeNull()
    expect(findMember(members, null)).toBeNull()
    expect(findMember(members, "  ")).toBeNull()
  })

  it("이름이 겹치면 더 긴 이름을 고른다", () => {
    const team: Member[] = [
      { id: 1, name: "민수", role: "member" },
      { id: 2, name: "김민수", role: "member" },
    ]
    expect(findMember(team, "김민수님")?.id).toBe(2)
    expect(findMember(team, "민수")?.id).toBe(1)
  })

  it("누군지 하나로 정할 수 없으면 담당을 비워 팀장이 확인하게 한다", () => {
    const team: Member[] = [
      { id: 1, name: "이팀원", role: "member" },
      { id: 2, name: "이팀원", role: "member" },
      { id: 3, name: "김팀장", role: "leader" },
    ]
    expect(findMember(team, "이팀원")).toBeNull()
    expect(findMember(team, "이팀원과 김팀장")).toBeNull()
  })
})
