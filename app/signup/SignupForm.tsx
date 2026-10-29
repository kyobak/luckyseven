"use client"

import { useActionState, useState } from "react"
import { signup } from "@/app/actions/auth"
import { submitKeepingInput } from "@/components/forms"

export function SignupForm() {
  const [state, formAction, pending] = useActionState(signup, null)
  const [mode, setMode] = useState<"create" | "join">("create")
  return (
    <form action={formAction} onSubmit={submitKeepingInput(formAction)} className="form">
      <div className="field">
        <label htmlFor="name">이름</label>
        <input id="name" name="name" className="input" autoComplete="name" maxLength={30} required />
      </div>
      <div className="field">
        <label htmlFor="email">이메일</label>
        <input id="email" name="email" type="email" className="input" autoComplete="email" required />
      </div>
      <div className="field">
        <label htmlFor="password">비밀번호</label>
        <input id="password" name="password" type="password" className="input" autoComplete="new-password" minLength={8} required />
        <span className="hint">8자 이상</span>
      </div>
      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="label" style={{ marginBottom: 8 }}>
          참여 방식
        </legend>
        <div className="radio-row">
          <label className="radio-pill">
            <input type="radio" name="mode" value="create" checked={mode === "create"} onChange={() => setMode("create")} />새 팀 만들기(팀장)
          </label>
          <label className="radio-pill">
            <input type="radio" name="mode" value="join" checked={mode === "join"} onChange={() => setMode("join")} />
            초대 코드로 참여(팀원)
          </label>
        </div>
      </fieldset>
      {mode === "create" ? (
        <div className="field">
          <label htmlFor="teamName">팀 이름</label>
          <input id="teamName" name="teamName" className="input" maxLength={40} required />
        </div>
      ) : (
        <div className="field">
          <label htmlFor="inviteCode">초대 코드</label>
          <input id="inviteCode" name="inviteCode" className="input" placeholder="예: ABCD-2345" required />
        </div>
      )}
      <div className="field">
        <label htmlFor="githubLogin">깃허브 아이디(선택)</label>
        <input id="githubLogin" name="githubLogin" className="input" maxLength={39} />
        <span className="hint">팀 저장소가 연결되면 이슈가 이 아이디로 지정돼요.</span>
      </div>
      {state?.message ? (
        <p className="form-error" role="alert">
          {state.message}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={pending}>
        회원가입
      </button>
    </form>
  )
}
