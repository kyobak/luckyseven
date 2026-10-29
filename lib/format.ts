import type { TaskStatus } from "./types"

export const STATUS_LABEL: Record<TaskStatus, string> = {
  needs_check: "확인 필요",
  pending_accept: "수락 대기",
  in_progress: "진행 중",
  in_review: "검수 대기",
  done: "완료",
}

export const STATUS_ORDER: TaskStatus[] = ["needs_check", "pending_accept", "in_progress", "in_review", "done"]

export function todayInSeoul(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date())
}

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const d = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value
}

export function formatDateTime(value: string | Date): string {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value))
}

// 주소·폼·버튼에서 받은 번호를 DB의 INT 범위(1~2147483647)로 확인한다. 범위를 넘는 번호가 DB 오류(500)로 번지지 않게 한다.
export function parseId(raw: unknown): number | null {
  const n = typeof raw === "number" ? raw : typeof raw === "string" && /^\d{1,10}$/.test(raw.trim()) ? Number(raw.trim()) : NaN
  return Number.isInteger(n) && n >= 1 && n <= 2_147_483_647 ? n : null
}

export function formString(form: FormData, key: string): string {
  const v = form.get(key)
  return typeof v === "string" ? v.trim() : ""
}
