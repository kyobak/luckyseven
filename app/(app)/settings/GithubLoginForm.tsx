"use client"

import { updateGithubLogin } from "@/app/actions/auth"
import { ActionForm } from "@/components/forms"

export function GithubLoginForm({ current }: { current: string }) {
  return (
    <ActionForm action={updateGithubLogin} submitLabel="저장" pendingLabel="저장하는 중…">
      <div className="field">
        <label htmlFor="githubLogin">깃허브 아이디</label>
        <input id="githubLogin" name="githubLogin" className="input" maxLength={60} defaultValue={current} placeholder="예: octocat" />
        <span className="hint">비워 두고 저장하면 아이디를 지워요.</span>
      </div>
    </ActionForm>
  )
}
