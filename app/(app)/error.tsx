"use client"

import { ErrorView } from "@/components/ErrorView"

// 로그인 뒤 화면에서 난 오류. 상단 메뉴는 그대로 두고 본문만 바꾼다.
export default function AppError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorView {...props} />
}
