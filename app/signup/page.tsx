import Link from "next/link"
import { redirect } from "next/navigation"
import { AuthHeader } from "@/components/AuthHeader"
import { SiteFooter } from "@/components/SiteFooter"
import { getCurrentUser } from "@/lib/auth"
import { SignupForm } from "./SignupForm"

export const dynamic = "force-dynamic"

export default async function SignupPage() {
  if (await getCurrentUser()) redirect("/meetings")
  return (
    <>
      <AuthHeader />
      <main className="auth-wrap">
        <div className="auth-card">
          <h1>팀과 함께 시작해요</h1>
          <p className="sub">팀장은 팀을 만들고, 팀원은 팀장에게 받은 초대 코드로 들어와요.</p>
          <SignupForm />
          <p className="auth-alt">
            이미 계정이 있나요? <Link href="/login">로그인 화면으로</Link>
          </p>
        </div>
      </main>
      <SiteFooter />
    </>
  )
}
