"use server"

import { revalidatePath } from "next/cache"
import { requireUser } from "@/lib/auth"
import { query, queryOne } from "@/lib/db"
import { formString, isIsoDate, todayInSeoul } from "@/lib/format"
import { processMeeting } from "@/lib/meetings"
import { buildMeetingPrep } from "@/lib/tasks"
import type { ActionResult } from "@/lib/types"

const MAX_TEXT = 20_000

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
  // 실패한 회의만 다시 정리해 같은 할 일이 두 번 만들어지지 않게 한다.
  const updated = await query(
    "UPDATE meetings SET ai_status = 'pending' WHERE id = $1 AND team_id = $2 AND ai_status = 'failed' RETURNING id",
    [meetingId, user.teamId],
  )
  if (!updated.length) return { ok: false, message: "다시 정리할 회의가 아니에요." }
  const result = await processMeeting(meetingId, user.teamId, user.id)
  revalidatePath("/", "layout")
  return result.ok ? { ok: true, message: "회의를 정리했어요." } : { ok: false, message: result.message }
}

// F7: 다음 회의 전에 지난 결정·미완료 태스크·미정 사항을 묶어 둔다.
export async function prepareNextMeeting(_prev: ActionResult | null): Promise<ActionResult> {
  const user = await requireUser()
  const prep = await buildMeetingPrep(user.teamId)
  await query("INSERT INTO meeting_preps (team_id, content, ai_used, created_by) VALUES ($1, $2, $3, $4)", [
    user.teamId,
    JSON.stringify(prep.content),
    prep.aiUsed,
    user.id,
  ])
  revalidatePath("/meetings")
  return { ok: prep.aiUsed, message: prep.message }
}
