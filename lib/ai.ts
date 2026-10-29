// Vercel AI Gateway 호출. 키는 서버 환경변수 AI_GATEWAY_API_KEY에서만 읽는다(주최 측 실행도 이 이름으로 넣는다).
const GATEWAY_URL = "https://ai-gateway.vercel.sh/v1/chat/completions"

export const MODEL_FAST = process.env.AI_MODEL_FAST || "anthropic/claude-haiku-5.5"
export const MODEL_REVIEW = process.env.AI_MODEL_REVIEW || "anthropic/claude-sonnet-5.5"

export type AiErrorKind = "no_key" | "denied" | "budget" | "timeout" | "failed" | "bad_output" | "truncated"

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
      case "truncated":
        return "내용이 길어 AI 응답이 중간에 끊겼어요. 다시 시도하거나, 회의를 주제별로 나눠 올려 주세요."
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
  // 모델이 답하기 전에 하는 추론(reasoning)도 이 한도 안에서 쓴다. 긴 입력이면 넉넉히 잡아야 답이 잘리지 않는다.
  maxTokens: number
  timeoutMs?: number
}

// 응답이 한도에 걸려 잘렸을 때 한 번만 늘려 다시 묻는 상한.
const MAX_TOKENS_CEILING = 16_000

type GatewayReply = {
  choices?: { finish_reason?: string; message?: { content?: unknown } }[]
  usage?: { prompt_tokens?: number; completion_tokens?: number; completion_tokens_details?: { reasoning_tokens?: number } }
}

// 일부 공급자는 content를 [{type:"text", text}] 배열로 돌려줘서 글자만 이어 붙인다.
function contentText(content: unknown): string {
  if (typeof content === "string") return content
  if (Array.isArray(content)) {
    return content
      .map((part) => (part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string" ? (part as { text: string }).text : ""))
      .join("")
  }
  return ""
}

async function callOnce({ model, system, user, maxTokens, timeoutMs = 60_000 }: ChatOptions): Promise<string> {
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
  const data = (await res.json().catch(() => null)) as GatewayReply | null
  const choice = data?.choices?.[0]
  const text = contentText(choice?.message?.content)
  if (choice?.finish_reason === "length") {
    // 배포 로그에서 원인을 바로 볼 수 있게 잘린 사실과 토큰 수만 남긴다(회의 내용은 남기지 않는다).
    console.warn("AI 응답이 max_tokens에서 잘림", {
      model,
      maxTokens,
      completion: data?.usage?.completion_tokens,
      reasoning: data?.usage?.completion_tokens_details?.reasoning_tokens,
      chars: text.length,
    })
    throw new AiError("truncated", "AI output hit max_tokens")
  }
  if (!text.trim()) throw new AiError("bad_output", "AI empty")
  return text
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

// JSON 하나를 돌려받는 호출. 다시 묻는 건 한 번뿐이다(예산을 아끼려고 그 이상은 하지 않는다).
// 한도에 걸려 잘렸으면 같은 요청을 되풀이해도 또 잘리므로, 한도를 두 배로 늘려 묻는다.
export async function chatJson(opts: ChatOptions): Promise<unknown> {
  try {
    return parseJson(await callOnce(opts))
  } catch (err) {
    if (!(err instanceof AiError)) throw err
    if (err.kind === "truncated" && opts.maxTokens < MAX_TOKENS_CEILING) {
      return parseJson(await callOnce({ ...opts, maxTokens: Math.min(opts.maxTokens * 2, MAX_TOKENS_CEILING) }))
    }
    if (err.kind === "failed" || err.kind === "bad_output") {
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
