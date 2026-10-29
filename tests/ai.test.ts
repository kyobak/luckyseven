import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { AiError, aiErrorMessage, chatJson, parseJson, retryOptions } from "@/lib/ai"

const opts = { model: "anthropic/claude-haiku-5.5", system: "s", user: "u", maxTokens: 10 }

function reply(content: unknown, status = 200, finish_reason = "stop") {
  return new Response(JSON.stringify({ choices: [{ finish_reason, message: { content } }] }), { status })
}

describe("chatJson: AI Gateway 응답 처리", () => {
  beforeEach(() => vi.stubEnv("AI_GATEWAY_API_KEY", "test-key"))
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it("코드 블록으로 감싼 JSON도 읽는다", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply('```json\n{"verdict":"충족"}\n```')))
    await expect(chatJson(opts)).resolves.toEqual({ verdict: "충족" })
  })

  it("키는 Authorization 헤더로만 보내고 요청 본문에 넣지 않는다", async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply("{}"))
    vi.stubGlobal("fetch", fetchMock)
    await chatJson(opts)
    const [, init] = fetchMock.mock.calls[0]
    expect(init.headers.Authorization).toBe("Bearer test-key")
    expect(init.body).not.toContain("test-key")
  })

  it("JSON이 아니면 한 번만 다시 묻고, 그래도 아니면 실패로 알린다", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => reply("정리할 수 없어요"))
    vi.stubGlobal("fetch", fetchMock)
    await expect(chatJson(opts)).rejects.toMatchObject({ kind: "bad_output" })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it("키가 없으면 호출하지 않고 이유를 알린다", async () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "")
    const fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)
    await expect(chatJson(opts)).rejects.toMatchObject({ kind: "no_key" })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("거절·예산 부족은 다시 시도하지 않는다", async () => {
    const denied = vi.fn().mockResolvedValue(new Response("", { status: 401 }))
    vi.stubGlobal("fetch", denied)
    await expect(chatJson(opts)).rejects.toMatchObject({ kind: "denied" })
    expect(denied).toHaveBeenCalledTimes(1)

    const budget = vi.fn().mockResolvedValue(new Response("", { status: 429 }))
    vi.stubGlobal("fetch", budget)
    await expect(chatJson(opts)).rejects.toMatchObject({ kind: "budget" })
    expect(budget).toHaveBeenCalledTimes(1)
  })

  it("한도에 걸려 잘린 응답(finish_reason=length)은 한도를 두 배로 늘려 한 번 다시 묻는다", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(reply('{"decisions": ["로그인은 카카오', 200, "length"))
      .mockResolvedValueOnce(reply('{"decisions": ["로그인은 카카오 OAuth만 쓴다"]}'))
    vi.stubGlobal("fetch", fetchMock)
    await expect(chatJson({ ...opts, maxTokens: 8000 })).resolves.toEqual({ decisions: ["로그인은 카카오 OAuth만 쓴다"] })
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).max_tokens).toBe(8000)
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).max_tokens).toBe(16000)
  })

  it("늘려도 또 잘리면 '응답이 끊겼어요'로 알린다", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => reply('{"decisions": [', 200, "length"))
    vi.stubGlobal("fetch", fetchMock)
    await expect(chatJson({ ...opts, maxTokens: 8000 })).rejects.toMatchObject({ kind: "truncated" })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(aiErrorMessage(new AiError("truncated", ""))).toContain("끊겼어요")
  })

  it("content가 텍스트 조각 배열로 와도 이어 붙여 읽는다", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply([{ type: "text", text: '{"ok":' }, { type: "text", text: "true}" }])))
    await expect(chatJson(opts)).resolves.toEqual({ ok: true })
  })

  it("추론을 줄이는 옵션은 Gateway reasoning 필드로 보내고, temperature는 보내지 않는다", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => reply("{}"))
    vi.stubGlobal("fetch", fetchMock)
    await chatJson({ ...opts, reasoningEffort: "low" })
    const body = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(body.reasoning).toEqual({ effort: "low" })
    expect(body).not.toHaveProperty("temperature")
    await chatJson(opts)
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).not.toHaveProperty("reasoning")
  })

  it("잘린 응답을 다시 물을 때 한도를 늘린 만큼 제한 시간도 늘린다", () => {
    expect(retryOptions({ ...opts, maxTokens: 8000, timeoutMs: 90_000 }, "truncated")).toMatchObject({ maxTokens: 16000, timeoutMs: 95_000 })
    expect(retryOptions({ ...opts, maxTokens: 16000 }, "truncated")).toBeNull()
    expect(retryOptions(opts, "timeout")).toBeNull()
    expect(retryOptions(opts, "bad_output")).toEqual(opts)
  })

  it("사용자에게 보여 줄 안내 문구를 고른다", () => {
    expect(aiErrorMessage(new AiError("no_key", ""))).toContain("AI_GATEWAY_API_KEY")
    expect(aiErrorMessage(new Error("x"))).toContain("다시 시도")
  })
})

describe("parseJson: 조금 깨진 AI 응답도 읽는다", () => {
  it("문자열 안의 큰따옴표와 줄바꿈을 고쳐 읽는다", () => {
    const text = '{"verdict": "일부 충족", "reasons": ["PR 설명에 "신고 버튼 숨김"만 있고\n완료 조건의 등록 차단은 없다", "둘째"]}'
    expect(parseJson(text)).toEqual({ verdict: "일부 충족", reasons: ['PR 설명에 "신고 버튼 숨김"만 있고\n완료 조건의 등록 차단은 없다', "둘째"] })
  })

  it("앞뒤 설명과 코드 블록은 걷어 내고, 정상 JSON은 그대로 읽는다", () => {
    expect(parseJson('결과입니다.\n```json\n{"a": "b: c", "n": 1}\n```')).toEqual({ a: "b: c", n: 1 })
  })

  it("고칠 수 없으면 bad_output으로 실패한다", () => {
    expect(() => parseJson("판정: 충족")).toThrow(AiError)
  })
})
