"use client"

import { AuthHeader } from "@/components/AuthHeader"
import { ErrorView } from "@/components/ErrorView"

// 첫 화면·로그인·회원가입에서 난 오류.
export default function RootError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <>
      <AuthHeader />
      <main className="container page">
        <ErrorView {...props} />
      </main>
    </>
  )
}
