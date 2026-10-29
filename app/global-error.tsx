"use client"

import "./globals.css"
import { ErrorView } from "@/components/ErrorView"

// 최상위 레이아웃까지 실패했을 때만 쓰인다. 이때는 html·body를 직접 그린다.
export default function GlobalError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="ko">
      <body>
        <main className="container page">
          <ErrorView {...props} />
        </main>
      </body>
    </html>
  )
}
