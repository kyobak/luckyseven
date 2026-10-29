// 서버가 뜰 때 DB 테이블과 시드 데이터를 미리 만들어, 첫 요청이 기다리지 않게 한다.
// pg는 Node.js에서만 돌아서 Next.js 문서의 방식대로 nodejs 런타임에서만 불러온다.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./instrumentation-node")
  }
}
