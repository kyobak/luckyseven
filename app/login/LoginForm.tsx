"use client"

import { useActionState } from "react"
import { login } from "@/app/actions/auth"
import { submitKeepingInput } from "@/components/forms"

export function LoginForm() {
  const [state, formAction, pending] = useActionState(login, null)
  return (
    <form action={formAction} onSubmit={submitKeepingInput(formAction)} className="form">
      <div className="field">
        <label htmlFor="email">이메일</label>
        <input id="email" name="email" type="email" className="input" autoComplete="email" required />
      </div>
      <div className="field">
        <label htmlFor="password">비밀번호</label>
        <input id="password" name="password" type="password" className="input" autoComplete="current-password" required />
      </div>
      {state?.message ? (
        <p className="form-error" role="alert">
          {state.message}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={pending}>
        로그인
      </button>
    </form>
  )
}
