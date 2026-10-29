"use server"

import { revalidatePath } from "next/cache"
import { requireUser } from "@/lib/auth"
import { query, queryOne } from "@/lib/db"
import { formString, isIsoDate, parseId, todayInSeoul } from "@/lib/format"
import { MAX_MEETING_CHARS, STALE_PENDING_MINUTES, processMeeting } from "@/lib/meetings"
import { takeAiQuota } from "@/lib/rate-limit"
import type { ActionResult } from "@/lib/types"

const MAX_TEXT = MAX_MEETING_CHARS

// F1: 회의를 저장하고 바로 AI 정리(F2·F3)와 결정 변경 확인(F9)까지 끝낸 뒤 응답한다.
export async function createMeeting(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const user = await requireUser()
  const title = formString(form, "title")
  const date = formString(form, "date") || todayInSeoul()
  const content = typeof form.get("content") === "string" ? (form.get("content") as string).trim() : ""

  if (!title) return { ok: false, message: "회의 제목을 입력해 주세요." }
  if (title.length > 100) return { ok: false, message: "회의 제목은 100자까지 쓸 수 있어요." }
  if (!content) return { ok: false, message: "회의 내용을 붙여 넣어 주세요." }
  if (content.length > MAX_TEXT) return { ok: false, message: `회의 내용은 ${MAX_TEXT.toLocaleString()}자까지 올릴 수 있어요.` }
  if (!isIsoDate(date)) return { ok: false, message: "회의 날짜를 확인해 주세요." }
  const blocked = await takeAiQuota(user)
  if (blocked) return { ok: false, message: blocked }

  const meeting = await queryOne<{ id: number }>(
    `INSERT INTO meetings (team_id, title, meeting_date, raw_text, uploaded_by)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [user.teamId, title, date, content, user.id],
  )
  if (!meeting) return { ok: false, message: "회의를 저장하지 못했어요." }

  const result = await processMeeting(meeting.id, user.teamId, user.id)
  revalidatePath("/", "layout")
  if (!result.ok) {
    return { ok: true, message: `회의는 저장했지만 AI 정리는 하지 못했어요. ${result.message ?? ""} 회의를 열어 'AI 정리 다시 시도'를 눌러 주세요.` }
  }
  return { ok: true, message: `'${title}'을 정리했어요.` }
}

export async function retryMeeting(meetingId: number, _prev: ActionResult | null): Promise<ActionResult> {
  const user = await requireUser()
  if (!parseId(meetingId)) return { ok: false, message: "회의를 찾을 수 없어요." }
  const blocked = await takeAiQuota(user)
  if (blocked) return { ok: false, message: blocked }
  // 실패했거나, 처리 중에 서버가 멈춰 오래 '정리 중'으로 남은 회의만 다시 정리해 같은 할 일이 두 번 만들어지지 않게 한다.
  const updated = await query(
    `UPDATE meetings SET ai_status = 'pending', ai_started_at = now()
      WHERE id = $1 AND team_id = $2
        AND (ai_status = 'failed'
             OR (ai_status = 'pending' AND COALESCE(ai_started_at, created_at) < now() - ($3 || ' minutes')::interval))
      RETURNING id`,
    [meetingId, user.teamId, String(STALE_PENDING_MINUTES)],
  )
  if (!updated.length) return { ok: false, message: "다시 정리할 회의가 아니에요." }
  const result = await processMeeting(meetingId, user.teamId, user.id)
  revalidatePath("/", "layout")
  return result.ok ? { ok: true, message: "회의를 정리했어요." } : { ok: false, message: result.message }
}
