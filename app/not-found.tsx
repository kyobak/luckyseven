import Link from "next/link"
import { SiteFooter } from "@/components/SiteFooter"

export default function NotFound() {
  return (
    <>
      <header className="nav-bar">
        <div className="container nav-inner">
          <Link href="/" className="wordmark">
            <span className="wordmark-dot" aria-hidden />
            Workflower
          </Link>
        </div>
      </header>
      <main className="container page">
        <div className="empty">
          <strong>찾는 화면이 없어요</strong>
          <p>주소가 바뀌었거나 다른 팀의 자료일 수 있어요.</p>
          <p style={{ marginTop: 20 }}>
            <Link href="/" className="btn btn-tint">
              첫 화면으로
            </Link>
            <Link href="/my" className="btn btn-outline" style={{ marginLeft: 8 }}>
              내 업무로
            </Link>
          </p>
        </div>
      </main>
      <SiteFooter />
    </>
  )
}
