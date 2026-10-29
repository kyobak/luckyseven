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
  // Gateway의 reasoning 확장 필드. 정리처럼 형식이 정해진 일은 "low"로 추론을 줄여 한도와 시간을 아낀다.
  reasoningEffort?: "low" | "medium" | "high"
}

// 응답이 한도에 걸려 잘렸을 때 한 번만 늘려 다시 묻는 상한.
const MAX_TOKENS_CEILING = 16_000

type GatewayReply = {
  id?: string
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

function isAbort(err: unknown) {
  const name = (err as Error)?.name
  return name === "TimeoutError" || name === "AbortError"
}

async function callOnce({ model, system, user, maxTokens, timeoutMs = 60_000, reasoningEffort }: ChatOptions): Promise<string> {
  const key = process.env.AI_GATEWAY_API_KEY
  if (!key) throw new AiError("no_key", "AI_GATEWAY_API_KEY missing")
  const started = Date.now()
  // 실패하면 Vercel 로그에서 원인을 바로 볼 수 있게 상태·토큰 수만 남긴다(회의 내용·키는 남기지 않는다).
  const fail = (kind: AiErrorKind, extra: Record<string, unknown> = {}) => {
    console.error("AI 호출 실패", { kind, model, maxTokens, reasoningEffort, ms: Date.now() - started, ...extra })
    return new AiError(kind, `AI ${kind}`)
  }
  let res: Response
  try {
    res = await fetch(GATEWAY_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      // temperature는 넣지 않는다. Claude Haiku 5.5는 기본값 말고는 받지 않는다.
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        ...(reasoningEffort ? { reasoning: { effort: reasoningEffort } } : {}),
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    })
  } catch (err) {
    throw fail(isAbort(err) ? "timeout" : "failed")
  }
  if (res.status === 401 || res.status === 403) throw fail("denied", { status: res.status })
  if (res.status === 402 || res.status === 429) throw fail("budget", { status: res.status })
  if (!res.ok) throw fail("failed", { status: res.status })
  let data: GatewayReply | null
  try {
    data = (await res.json()) as GatewayReply
  } catch (err) {
    // 본문을 읽는 중에 제한 시간이 지나도 '응답을 읽지 못했어요'가 아니라 '너무 늦어요'로 알린다.
    throw fail(isAbort(err) ? "timeout" : "bad_output", { status: res.status })
  }
  const choice = data?.choices?.[0]
  const text = contentText(choice?.message?.content)
  const meta = {
    id: data?.id,
    finish: choice?.finish_reason,
    completion: data?.usage?.completion_tokens,
    reasoning: data?.usage?.completion_tokens_details?.reasoning_tokens,
    chars: text.length,
  }
  if (choice?.finish_reason === "length") throw fail("truncated", meta)
  if (!text.trim()) throw fail("bad_output", meta)
  return text
}

// 모델이 문자열 안에 큰따옴표나 줄바꿈을 그대로 넣으면 JSON이 깨진다(2026-10-30 CI 검수에서 재현).
// 문자열 안의 따옴표는 뒤에 , } ] : 가 오지 않으면 문자열 끝이 아닌 글자로 보고 이스케이프하고, 줄바꿈도 이스케이프한다.
export function repairJson(text: string): string {
  let out = ""
  let inString = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (!inString) {
      if (ch === '"') inString = true
      out += ch
      continue
    }
    if (ch === "\\") {
      out += ch + (text[i + 1] ?? "")
      i++
    } else if (ch === '"') {
      const rest = text.slice(i + 1).trimStart()
      if (rest === "" || /^[,}\]:]/.test(rest)) {
        inString = false
        out += ch
      } else out += '\\"'
    } else if (ch === "\n") out += "\\n"
    else if (ch === "\r") out += "\\r"
    else if (ch === "\t") out += "\\t"
    else out += ch
  }
  return out
}

export function parseJson(text: string): unknown {
  const cleaned = text.replace(/```(?:json)?/gi, "").trim()
  const start = cleaned.indexOf("{")
  const end = cleaned.lastIndexOf("}")
  const body = start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned
  for (const candidate of [cleaned, body, repairJson(body)]) {
    try {
      return JSON.parse(candidate)
    } catch {
      /* 다음 방법으로 */
    }
  }
  console.error("AI 응답이 JSON이 아님", { chars: text.length })
  throw new AiError("bad_output", "AI returned non-JSON")
}

// 잘린 응답을 다시 물을 때는 한도를 두 배로 늘리고, 그만큼 오래 걸리니 제한 시간도 늘린다(초당 약 200토큰 기준).
export function retryOptions(opts: ChatOptions, kind: AiErrorKind): ChatOptions | null {
  if (kind === "truncated") {
    if (opts.maxTokens >= MAX_TOKENS_CEILING) return null
    const maxTokens = Math.min(opts.maxTokens * 2, MAX_TOKENS_CEILING)
    return { ...opts, maxTokens, timeoutMs: Math.max(opts.timeoutMs ?? 60_000, (maxTokens / 200) * 1000 + 15_000) }
  }
  if (kind === "failed" || kind === "bad_output") return opts
  return null
}

// JSON 하나를 돌려받는 호출. 다시 묻는 건 한 번뿐이다(예산을 아끼려고 그 이상은 하지 않는다).
export async function chatJson(opts: ChatOptions): Promise<unknown> {
  try {
    return parseJson(await callOnce(opts))
  } catch (err) {
    if (!(err instanceof AiError)) throw err
    const next = retryOptions(opts, err.kind)
    if (!next) throw err
    return parseJson(await callOnce(next))
  }
}

export function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}\n…(이하 생략)` : text
}

// 사용자가 붙여 넣은 글을 태그로 감싸 AI에 넘긴다. 글 안에 닫는 태그를 넣어 지시처럼 보이게 하는 것을 막는다.
export function wrapUserText(tag: string, text: string): string {
  const safe = text.replace(new RegExp(`<\\s*/?\\s*${tag}\\b[^>]*>`, "gi"), (m) => m.replace("<", "&lt;"))
  return `<${tag}>\n${safe}\n</${tag}>`
}

export function asString(v: unknown, max = 400): string | null {
  return typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null
}

export function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : []
}
