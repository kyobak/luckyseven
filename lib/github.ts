// F5: 팀 저장소가 연결돼 있으면 앱 안의 이슈를 깃허브 이슈로 내보낸다.
// 연결 정보(GITHUB_TOKEN, GITHUB_REPO)는 배포 환경변수에만 두고 저장소에는 넣지 않는다.
// GITHUB_REPO는 "owner/repo"가 기본이지만, 저장소 주소(https://github.com/owner/repo)를 넣어도 읽는다.
function repoPath(): string | null {
  const raw = (process.env.GITHUB_REPO ?? "").trim()
  const path = raw.replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").replace(/\/+$/, "")
  return /^[\w.-]+\/[\w.-]+$/.test(path) ? path : null
}

// 배포 사이트에는 다른 팀도 가입할 수 있으므로, 저장소 연동은 GITHUB_TEAM_ID에 적은 우리 팀에서만 켠다.
// teamId를 주면 그 팀이 연동 대상인지까지 본다. 주지 않으면 설정이 들어왔는지만 본다(/__health용).
export function isGithubConfigured(teamId?: number) {
  const ownerTeam = process.env.GITHUB_TEAM_ID?.trim()
  if (!process.env.GITHUB_TOKEN?.trim() || repoPath() === null || !ownerTeam) return false
  return teamId === undefined || ownerTeam === String(teamId)
}

function githubHeaders() {
  return {
    Authorization: `Bearer ${process.env.GITHUB_TOKEN?.trim()}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "Content-Type": "application/json",
  }
}

async function postIssue(input: { title: string; body: string }, assignees: string[]) {
  return fetch(`https://api.github.com/repos/${repoPath()}/issues`, {
    method: "POST",
    headers: githubHeaders(),
    body: JSON.stringify({ title: input.title, body: input.body, assignees }),
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  })
}

export async function createGithubIssue(input: { title: string; body: string; assigneeLogin: string | null }): Promise<string> {
  let res = await postIssue(input, input.assigneeLogin ? [input.assigneeLogin] : [])
  // 담당자 아이디가 저장소 협업자가 아니면 422가 난다. 이슈는 먼저 만들고 담당 지정만 빼서 다시 보낸다.
  if (res.status === 422 && input.assigneeLogin) res = await postIssue(input, [])
  if (!res.ok) throw new Error(`GitHub ${res.status}`)
  const data = (await res.json()) as { html_url?: string }
  if (!data.html_url) throw new Error("GitHub response without url")
  return data.html_url
}

// F9: 결정 변경이 승인되면 이미 만든 깃허브 이슈의 제목·내용도 맞춰 고친다.
export async function updateGithubIssue(issueUrl: string, input: { title: string; body: string }) {
  const number = issueUrl.match(/\/issues\/(\d+)$/)?.[1]
  if (!number) throw new Error("issue number not found")
  const res = await fetch(`https://api.github.com/repos/${repoPath()}/issues/${number}`, {
    method: "PATCH",
    headers: githubHeaders(),
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  })
  if (!res.ok) throw new Error(`GitHub ${res.status}`)
}

export function issueBody(task: { description: string; done_criteria: string; decision_text: string | null; due_date: string | null }) {
  return [
    task.decision_text ? `**회의 결정**: ${task.decision_text}` : null,
    task.description ? `**할 일**: ${task.description}` : null,
    task.done_criteria ? `**완료 조건**: ${task.done_criteria}` : null,
    task.due_date ? `**마감일**: ${task.due_date}` : null,
    "",
    "_Workflower가 회의 결정에서 만든 이슈예요._",
  ]
    .filter((l) => l !== null)
    .join("\n")
}
