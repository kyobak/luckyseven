"use client"

import Link from "next/link"
import { useEffect } from "react"

// 예상하지 못한 서버 오류가 나도 기본 오류 화면 대신 이유와 다시 시도할 길을 보여 준다.
export function ErrorView({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error)
  }, [error])
  return (
    <div className="empty" role="alert">
      <strong>잠시 문제가 생겨 화면을 보여 드리지 못했어요</strong>
      <p>입력한 내용은 그대로예요. 다시 시도해도 같으면 잠시 뒤에 다시 와 주세요.</p>
      {error.digest ? <p className="hint">오류 번호 {error.digest}</p> : null}
      <div className="btn-row" style={{ justifyContent: "center", marginTop: 20 }}>
        <button type="button" className="btn btn-primary" onClick={() => reset()}>
          다시 시도
        </button>
        <Link href="/" className="btn btn-outline">
          첫 화면으로
        </Link>
      </div>
    </div>
  )
}
