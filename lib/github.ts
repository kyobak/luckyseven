// F5: 팀 저장소가 연결돼 있으면 앱 안의 이슈를 깃허브 이슈로 내보낸다.
// 연결 정보(GITHUB_TOKEN, GITHUB_REPO)는 배포 환경변수에만 두고 저장소에는 넣지 않는다.
export function isGithubConfigured() {
  return !!process.env.GITHUB_TOKEN && /^[\w.-]+\/[\w.-]+$/.test(process.env.GITHUB_REPO ?? "")
}

export async function createGithubIssue(input: { title: string; body: string; assigneeLogin: string | null }): Promise<string> {
  const res = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPO}/issues`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      title: input.title,
      body: input.body,
      assignees: input.assigneeLogin ? [input.assigneeLogin] : [],
    }),
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  })
  if (!res.ok) throw new Error(`GitHub ${res.status}`)
  const data = (await res.json()) as { html_url?: string }
  if (!data.html_url) throw new Error("GitHub response without url")
  return data.html_url
}

// F9: 결정 변경이 승인되면 이미 만든 깃허브 이슈의 제목·내용도 맞춰 고친다.
export async function updateGithubIssue(issueUrl: string, input: { title: string; body: string }) {
  const number = issueUrl.match(/\/issues\/(\d+)$/)?.[1]
  if (!number) throw new Error("issue number not found")
  const res = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPO}/issues/${number}`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
    },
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
