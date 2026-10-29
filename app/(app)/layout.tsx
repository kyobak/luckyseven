import Link from "next/link"
import { logout } from "@/app/actions/auth"
import { SiteFooter } from "@/components/SiteFooter"
import { requireUser } from "@/lib/auth"
import { NavLinks } from "./NavLinks"

export const dynamic = "force-dynamic"

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser()
  return (
    <>
      <header className="nav-bar">
        <div className="container nav-inner">
          <Link href="/meetings" className="wordmark">
            <span className="wordmark-dot" aria-hidden />
            Workflower
          </Link>
          <NavLinks />
          <div className="nav-right">
            <Link href="/settings" className="nav-user" title="내 정보">
              <strong>{user.name}</strong>
              <span>
                {user.teamName} · {user.role === "leader" ? "팀장" : "팀원"}
              </span>
            </Link>
            <form action={logout}>
              <button type="submit" className="btn btn-glass btn-sm">
                로그아웃
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="container page">{children}</main>
      <SiteFooter />
    </>
  )
}
