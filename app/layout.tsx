import type { Metadata } from "next"
import "./globals.css"

export const metadata: Metadata = {
  title: "Workflower — 그대의 협업에 기준이 생기길!",
  description: "회의 내용을 업무로 정리하고, 담당자에게 할당하고, 결과까지 확인해 줘요.",
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  )
}
