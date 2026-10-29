import Link from "next/link"
import { redirect } from "next/navigation"
import { AuthHeader } from "@/components/AuthHeader"
import { SiteFooter } from "@/components/SiteFooter"
import { getCurrentUser } from "@/lib/auth"
import { LoginForm } from "./LoginForm"

export const dynamic = "force-dynamic"

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/meetings")
  return (
    <>
      <AuthHeader />
      <main className="auth-wrap">
        <div className="auth-card">
          <h1>다시 오셨네요</h1>
          <p className="sub">팀의 회의와 내 업무를 이어서 확인해요.</p>
          <LoginForm />
          <p className="auth-alt">
            아직 계정이 없나요? <Link href="/signup">회원가입</Link>
          </p>
        </div>
      </main>
      <SiteFooter />
    </>
  )
}
