import { databaseUrl, ensureReady } from "@/lib/db"
import { isGithubConfigured } from "@/lib/github"

// 대시보드 UP 표시와 주최 측 실행의 기동 확인용. 로그인·리다이렉트 없이 배포된 commit을 돌려준다.
// Next.js는 _로 시작하는 폴더를 주소로 만들지 않아서 폴더 이름을 %5F%5Fhealth로 둔다.
export const dynamic = "force-dynamic"

export async function GET() {
  const releaseId = process.env.RELEASE_ID || process.env.VERCEL_GIT_COMMIT_SHA || "dev"
  const headers = { "Cache-Control": "no-store" }
  // DB 준비(테이블·시드)가 끝나야 로그인할 수 있으니, DB를 쓸 수 없으면 503으로 알린다(값·주소는 담지 않는다).
  if (!databaseUrl()) return Response.json({ releaseId, db: "missing" }, { status: 503, headers })
  try {
    await ensureReady()
  } catch (err) {
    const code = (err as { code?: unknown })?.code
    console.error("health: DB 준비 실패", err)
    return Response.json({ releaseId, db: "error", code: typeof code === "string" ? code : "unknown" }, { status: 503, headers })
  }
  // github는 이슈 연동 설정이 들어왔는지만 true/false로 알린다(토큰 값은 담지 않는다).
  return Response.json({ releaseId, db: "ok", github: isGithubConfigured() }, { headers })
}
