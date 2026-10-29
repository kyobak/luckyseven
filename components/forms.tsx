"use client"

import { startTransition, useActionState, useEffect, useState, type FormEvent, type ReactNode } from "react"
import type { ActionResult } from "@/lib/types"

type Action = (prev: ActionResult | null, form: FormData) => Promise<ActionResult>

// <form action>만 쓰면 React 19가 실패한 뒤에도 입력 칸을 비운다. onSubmit에서 직접 보내 입력이 남게 한다.
// action은 그대로 둬서, 화면 스크립트가 뜨기 전에 누르면 브라우저가 서버 동작으로 POST한다(비밀번호가 주소에 붙지 않게).
// onSubmit이 기본 동작을 막고 전환을 시작하면 React는 action을 다시 부르지도, 입력을 비우지도 않는다(react-dom 19.1).
export function submitKeepingInput(formAction: (form: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    startTransition(() => formAction(form))
  }
}

function Message({ state }: { state: ActionResult | null }) {
  if (!state?.message) return null
  return (
    <p className={state.ok ? "form-note" : "form-error"} role={state.ok ? "status" : "alert"}>
      {state.message}
    </p>
  )
}

// 버튼 하나로 끝나는 서버 동작(수락, 이슈 만들기, 최종 확인 등).
export function ActionButton({
  action,
  label,
  pendingLabel,
  variant = "tint",
}: {
  action: Action
  label: string
  pendingLabel?: string
  variant?: "primary" | "tint" | "outline"
}) {
  const [state, formAction, pending] = useActionState(action, null)
  return (
    <form action={formAction} className="inline-form">
      <button type="submit" className={`btn btn-${variant}`} disabled={pending}>
        {pending && pendingLabel ? pendingLabel : label}
      </button>
      <Message state={state} />
    </form>
  )
}

// 입력 칸이 있는 서버 동작. 성공하면 onSuccess로 바깥 화면(펼친 폼 닫기 등)에 알린다.
export function ActionForm({
  action,
  submitLabel,
  pendingLabel,
  children,
  onSuccess,
  extraButtons,
}: {
  action: Action
  submitLabel: string
  pendingLabel?: string
  children: ReactNode
  onSuccess?: (state: ActionResult) => void
  extraButtons?: ReactNode
}) {
  const [state, formAction, pending] = useActionState(action, null)
  useEffect(() => {
    if (state?.ok) onSuccess?.(state)
    // onSuccess는 매번 새로 만들어져도 같은 결과에는 한 번만 부르면 된다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state])
  return (
    <form action={formAction} onSubmit={submitKeepingInput(formAction)} className="form">
      {children}
      <div className="btn-row">
        <button type="submit" className="btn btn-primary" disabled={pending}>
          {pending && pendingLabel ? pendingLabel : submitLabel}
        </button>
        {extraButtons}
      </div>
      {pending && pendingLabel ? (
        <p className="hint" role="status">
          {pendingLabel}
        </p>
      ) : null}
      <Message state={state} />
    </form>
  )
}

// 버튼을 누르면 아래에 폼이 펼쳐지는 영역(PR 연결, 결정 변경 제안 등).
export function Reveal({ label, children, variant = "tint" }: { label: string; children: ReactNode; variant?: "primary" | "tint" | "outline" }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="stack">
      {!open ? (
        <div>
          <button type="button" className={`btn btn-${variant}`} onClick={() => setOpen(true)}>
            {label}
          </button>
        </div>
      ) : (
        <div>{children}</div>
      )}
    </div>
  )
}

export function Tabs({ tabs }: { tabs: { id: string; label: string; content: ReactNode }[] }) {
  const [active, setActive] = useState(tabs[0]?.id)
  return (
    <div>
      <div role="tablist" className="tabs">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={active === t.id}
            aria-controls={`panel-${t.id}`}
            className="tab"
            onClick={() => setActive(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map((t) => (
        <div key={t.id} role="tabpanel" id={`panel-${t.id}`} aria-labelledby={`tab-${t.id}`} hidden={active !== t.id}>
          {t.content}
        </div>
      ))}
    </div>
  )
}
