import { requireUser } from "@/lib/auth"
import { queryOne } from "@/lib/db"
import { isGithubConfigured } from "@/lib/github"
import { GithubLoginForm } from "./GithubLoginForm"

export default async function SettingsPage() {
  const user = await requireUser()
  const row = await queryOne<{ github_login: string | null }>("SELECT github_login FROM users WHERE id = $1", [user.id])
  const githubLogin = row?.github_login ?? ""

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">{user.teamName}</p>
          <h1>내 정보</h1>
          <p>깃허브 이슈의 담당자 지정에 쓰는 내 깃허브 아이디를 여기서 넣거나 고쳐요.</p>
        </div>
      </div>
      <div className="grid-2">
        <section className="card-white" aria-labelledby="me-account">
          <h2 id="me-account">계정</h2>
          <dl className="kv">
            <dt>이름</dt>
            <dd>{user.name}</dd>
            <dt>이메일</dt>
            <dd>{user.email}</dd>
            <dt>팀</dt>
            <dd>{user.teamName}</dd>
            <dt>역할</dt>
            <dd>{user.role === "leader" ? "팀장" : "팀원"}</dd>
          </dl>
        </section>
        <section className="card" aria-labelledby="me-github">
          <h2 id="me-github">깃허브 아이디</h2>
          <p className="muted" style={{ marginBottom: 16 }}>
            {isGithubConfigured()
              ? "팀 저장소가 연결돼 있어요. 내 태스크로 이슈를 만들면 이 아이디가 담당자로 지정돼요. 저장소 협업자로 초대된 아이디여야 해요."
              : "팀 저장소가 아직 연결되지 않았어요. 연결되면 이 아이디가 이슈 담당자로 지정돼요."}
          </p>
          <GithubLoginForm current={githubLogin} />
        </section>
      </div>
    </>
  )
}
