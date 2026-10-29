"use client"

import { useState, type ReactNode } from "react"
import { createMeeting } from "@/app/actions/meetings"
import { ActionForm } from "@/components/forms"

export function MeetingUpload({ today, children }: { today: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  return (
    <div className="stack">
      <div className="btn-row">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            setOpen(true)
            setNotice(null)
          }}
        >
          회의 올리기
        </button>
        {children}
      </div>
      {notice ? (
        <p className="form-note" role="status">
          {notice}
        </p>
      ) : null}
      {open ? (
        <section className="card-white" aria-labelledby="upload-title">
          <h2 id="upload-title">회의 올리기</h2>
          <ActionForm
            action={createMeeting}
            submitLabel="올리기"
            pendingLabel="AI가 회의를 정리하는 중…"
            onSuccess={(s) => {
              setOpen(false)
              setNotice(s.message ?? null)
            }}
            extraButtons={
              <button type="button" className="btn btn-outline" onClick={() => setOpen(false)}>
                취소
              </button>
            }
          >
            <div className="grid-2">
              <div className="field">
                <label htmlFor="title">제목</label>
                <input id="title" name="title" className="input" maxLength={100} required />
              </div>
              <div className="field">
                <label htmlFor="date">회의 날짜</label>
                <input id="date" name="date" type="date" className="input" defaultValue={today} required />
              </div>
            </div>
            <div className="field">
              <label htmlFor="content">회의 내용</label>
              <textarea id="content" name="content" className="textarea" rows={10} maxLength={20000} required />
              <span className="hint">카카오톡·디스코드 대화나 회의 메모를 그대로 붙여 넣어요. 최대 20,000자.</span>
            </div>
          </ActionForm>
        </section>
      ) : null}
    </div>
  )
}
