import { afterEach, describe, expect, it, vi } from "vitest"
import { createGithubIssue, isGithubConfigured } from "@/lib/github"

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe("isGithubConfigured: 저장소 연결 설정 읽기", () => {
  it("owner/repo와 저장소 주소를 모두 받는다", () => {
    vi.stubEnv("GITHUB_TOKEN", "t")
    vi.stubEnv("GITHUB_TEAM_ID", "1")
    for (const repo of ["kyobak/luckyseven", "https://github.com/kyobak/luckyseven", "https://github.com/kyobak/luckyseven.git/"]) {
      vi.stubEnv("GITHUB_REPO", repo)
      expect(isGithubConfigured()).toBe(true)
    }
  })

  it("토큰이 없거나 저장소 이름이 이상하면 연결되지 않은 것으로 본다", () => {
    vi.stubEnv("GITHUB_TOKEN", "")
    vi.stubEnv("GITHUB_REPO", "kyobak/luckyseven")
    expect(isGithubConfigured()).toBe(false)
    vi.stubEnv("GITHUB_TOKEN", "t")
    vi.stubEnv("GITHUB_REPO", "luckyseven")
    expect(isGithubConfigured()).toBe(false)
  })

  it("저장소는 GITHUB_TEAM_ID로 정한 한 팀에만 연결해, 다른 팀 태스크가 우리 저장소에 이슈로 올라가지 않게 한다", () => {
    vi.stubEnv("GITHUB_TOKEN", "t")
    vi.stubEnv("GITHUB_REPO", "kyobak/luckyseven")
    vi.stubEnv("GITHUB_TEAM_ID", "")
    expect(isGithubConfigured()).toBe(false)
    vi.stubEnv("GITHUB_TEAM_ID", "1")
    expect(isGithubConfigured(1)).toBe(true)
    expect(isGithubConfigured(2)).toBe(false)
  })
})

describe("createGithubIssue: 깃허브 이슈 만들기", () => {
  it("담당자 지정이 거절(422)되면 담당 없이 다시 만든다", async () => {
    vi.stubEnv("GITHUB_TOKEN", "t")
    vi.stubEnv("GITHUB_REPO", "https://github.com/kyobak/luckyseven")
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status: 422 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ html_url: "https://github.com/kyobak/luckyseven/issues/7" }), { status: 201 }))
    vi.stubGlobal("fetch", fetchMock)

    await expect(createGithubIssue({ title: "본인인증 구현", body: "b", assigneeLogin: "outsider" })).resolves.toBe(
      "https://github.com/kyobak/luckyseven/issues/7",
    )
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.github.com/repos/kyobak/luckyseven/issues")
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).assignees).toEqual(["outsider"])
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).assignees).toEqual([])
  })

  it("권한 오류는 그대로 실패로 알린다", async () => {
    vi.stubEnv("GITHUB_TOKEN", "t")
    vi.stubEnv("GITHUB_REPO", "kyobak/luckyseven")
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 403 })))
    await expect(createGithubIssue({ title: "x", body: "b", assigneeLogin: null })).rejects.toThrow("GitHub 403")
  })
})
