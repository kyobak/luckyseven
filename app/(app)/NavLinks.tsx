"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"

const LINKS = [
  { href: "/meetings", label: "회의" },
  { href: "/tasks", label: "태스크 보드" },
  { href: "/my", label: "내 업무" },
  { href: "/reviews", label: "검수 대기" },
  { href: "/progress", label: "진척도" },
]

export function NavLinks() {
  const pathname = usePathname()
  return (
    <nav aria-label="주 메뉴" className="nav-links">
      {LINKS.map((l) => (
        <Link key={l.href} href={l.href} className="nav-link" aria-current={pathname.startsWith(l.href) ? "page" : undefined}>
          {l.label}
        </Link>
      ))}
    </nav>
  )
}
