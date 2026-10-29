// Vercel AI Gateway 호출. 키는 서버 환경변수 AI_GATEWAY_API_KEY에서만 읽는다(주최 측 실행도 이 이름으로 넣는다).
const GATEWAY_URL = "https://ai-gateway.vercel.sh/v1/chat/completions"

export const MODEL_FAST = process.env.AI_MODEL_FAST || "anthropic/claude-haiku-5.5"
export const MODEL_REVIEW = process.env.AI_MODEL_REVIEW || "anthropic/claude-sonnet-5.5"

export type AiErrorKind = "no_key" | "denied" | "budget" | "timeout" | "failed" | "bad_output"

export class AiError extends Error {
  constructor(
    public kind: AiErrorKind,
    message: string,
  ) {
    super(message)
  }
}

export function aiErrorMessage(err: unknown): string {
  if (err instanceof AiError) {
    switch (err.kind) {
      case "no_key":
        return "AI 키가 설정되지 않았어요. 서버 환경변수 AI_GATEWAY_API_KEY를 확인해 주세요."
      case "denied":
        return "AI 키가 거절됐어요. 키가 비활성 상태인지 확인해 주세요."
      case "budget":
        return "AI 사용 예산이 부족하거나 요청이 너무 많아요. 잠시 뒤 다시 시도해 주세요."
      case "timeout":
        return "AI 응답이 너무 늦어요. 잠시 뒤 다시 시도해 주세요."
      case "bad_output":
        return "AI 응답을 읽지 못했어요. 다시 시도해 주세요."
      default:
        return "AI 호출에 실패했어요. 잠시 뒤 다시 시도해 주세요."
    }
  }
  return "AI 호출에 실패했어요. 잠시 뒤 다시 시도해 주세요."
}

type ChatOptions = {
  model: string
  system: string
  user: string
  maxTokens: number
  timeoutMs?: number
}

async function callOnce({ model, system, user, maxTokens, timeoutMs = 40_000 }: ChatOptions): Promise<string> {
  const key = process.env.AI_GATEWAY_API_KEY
  if (!key) throw new AiError("no_key", "AI_GATEWAY_API_KEY missing")
  let res: Response
  try {
    res = await fetch(GATEWAY_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        temperature: 0,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    })
  } catch (err) {
    const name = (err as Error)?.name
    if (name === "TimeoutError" || name === "AbortError") throw new AiError("timeout", "AI timeout")
    throw new AiError("failed", "AI network error")
  }
  if (res.status === 401 || res.status === 403) throw new AiError("denied", `AI ${res.status}`)
  if (res.status === 402 || res.status === 429) throw new AiError("budget", `AI ${res.status}`)
  if (!res.ok) throw new AiError("failed", `AI ${res.status}`)
  const data = (await res.json().catch(() => null)) as { choices?: { message?: { content?: unknown } }[] } | null
  const content = data?.choices?.[0]?.message?.content
  if (typeof content !== "string" || !content.trim()) throw new AiError("bad_output", "AI empty")
  return content
}

function parseJson(text: string): unknown {
  const cleaned = text.replace(/```(?:json)?/gi, "").trim()
  try {
    return JSON.parse(cleaned)
  } catch {
    const start = cleaned.indexOf("{")
    const end = cleaned.lastIndexOf("}")
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1))
      } catch {
        /* 아래에서 실패로 처리 */
      }
    }
    throw new AiError("bad_output", "AI returned non-JSON")
  }
}

// JSON 하나를 돌려받는 호출. 일시적인 실패만 한 번 다시 시도한다(예산을 아끼려고 그 이상은 하지 않는다).
export async function chatJson(opts: ChatOptions): Promise<unknown> {
  try {
    return parseJson(await callOnce(opts))
  } catch (err) {
    if (err instanceof AiError && (err.kind === "failed" || err.kind === "bad_output")) {
      return parseJson(await callOnce(opts))
    }
    throw err
  }
}

export function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}\n…(이하 생략)` : text
}

export function asString(v: unknown, max = 400): string | null {
  return typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null
}

export function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : []
}
