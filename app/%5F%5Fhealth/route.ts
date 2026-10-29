import { ensureReady } from "@/lib/db"

// 대시보드 UP 표시와 주최 측 실행의 기동 확인용. 로그인·리다이렉트 없이 200과 배포된 commit을 돌려준다.
// Next.js는 _로 시작하는 폴더를 주소로 만들지 않아서 폴더 이름을 %5F%5Fhealth로 둔다.
export const dynamic = "force-dynamic"

export async function GET() {
  // DB 준비(테이블·시드)가 끝난 뒤에 200을 줘야 E2E가 시드 계정으로 로그인할 수 있다.
  await ensureReady()
  const releaseId = process.env.RELEASE_ID || process.env.VERCEL_GIT_COMMIT_SHA || "dev"
  return Response.json({ releaseId }, { headers: { "Cache-Control": "no-store" } })
}
