import Link from "next/link"

export function AuthHeader() {
  return (
    <header className="nav-bar">
      <div className="container nav-inner">
        <Link href="/" className="wordmark">
          <span className="wordmark-dot" aria-hidden />
          Workflower
        </Link>
      </div>
    </header>
  )
}
