import Link from "next/link"
import { notFound } from "next/navigation"
import {
  acceptTask,
  approveChange,
  rejectChange,
  confirmAssignment,
  confirmReview,
  createIssue,
  proposeChange,
  requestReview,
  resyncGithub,
  retryGithub,
  suggestForTask,
} from "@/app/actions/tasks"
import { ActionButton, ActionForm, Reveal } from "@/components/forms"
import { TaskChips } from "@/components/TaskBits"
import { requireUser } from "@/lib/auth"
import { query, queryOne } from "@/lib/db"
import { STATUS_LABEL, formatDateTime, parseId } from "@/lib/format"
import { isGithubConfigured } from "@/lib/github"
import { canAccept, canApproveChange, canAssign, canManageIssue, canProposeChange, canRejectChange, canRequestReview, confirmBlockReason } from "@/lib/permissions"
import { MAX_PR_CHARS, loadTask } from "@/lib/tasks"

// 이 화면의 서버 동작은 AI 응답을 기다리므로, 잘려서 한 번 더 묻는 경우까지 함수 제한 시간을 넉넉히 둔다(Vercel Fluid 기본·최대 300초).
export const maxDuration = 300

export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser()
  const id = parseId((await params).id)
  if (!id) notFound()
  const task = await loadTask(user.teamId, id)
  if (!task) notFound()

  const [issue, review, proposal, events, members] = await Promise.all([
    queryOne<{ number: number; github_state: "unlinked" | "linked" | "failed"; github_url: string | null; github_error: string | null }>(
      "SELECT number, github_state, github_url, github_error FROM issues WHERE task_id = $1",
      [id],
    ),
    queryOne<{
      pr_url: string
      verdict: string | null
      reasons: string[] | null
      ai_error: string | null
      requester: string | null
      requested_by: number | null
      confirmer: string | null
      confirmed_at: string | null
      created_at: string
    }>(
      `SELECT r.pr_url, r.verdict, r.reasons, r.ai_error, r.created_at, r.confirmed_at, r.requested_by,
              ru.name AS requester, cu.name AS confirmer
         FROM reviews r
         LEFT JOIN users ru ON ru.id = r.requested_by
         LEFT JOIN users cu ON cu.id = r.confirmed_by
        WHERE r.task_id = $1 ORDER BY r.id DESC LIMIT 1`,
      [id],
    ),
    queryOne<{ id: number; old_decision: string; new_decision: string; new_title: string; new_description: string; new_done_criteria: string; proposer: string | null }>(
      `SELECT p.id, p.old_decision, p.new_decision, p.new_title, p.new_description, p.new_done_criteria, u.name AS proposer
         FROM change_proposals p LEFT JOIN users u ON u.id = p.proposed_by
        WHERE p.task_id = $1 AND p.status = 'pending' ORDER BY p.id DESC LIMIT 1`,
      [id],
    ),
    query<{ detail: string; created_at: string }>("SELECT detail, created_at FROM task_events WHERE task_id = $1 ORDER BY id DESC", [id]),
    query<{ id: number; name: string; role: string; github_login: string | null }>(
      "SELECT id, name, role, github_login FROM users WHERE team_id = $1 ORDER BY id",
      [user.teamId],
    ),
  ])

  // 버튼을 보여 줄지는 서버 동작과 같은 규칙(lib/permissions.ts)으로 정한다.
  const isAssignee = task.assignee_id === user.id
  const canWork = canManageIssue(user, task)
  const suggestion = task.suggestion
  const suggestedMember = members.find((m) => m.name === suggestion?.assignee)
  // 깃허브 이슈의 담당 지정은 담당자가 등록한 깃허브 아이디로 한다(F5).
  const assigneeHasGithub = !!members.find((m) => m.id === task.assignee_id)?.github_login
  const githubOn = isGithubConfigured(user.teamId)
  const confirmBlock = confirmBlockReason(user, task, review ?? null)

  return (
    <>
      <p className="small" style={{ marginBottom: 16 }}>
        <Link href="/tasks" className="muted">
          ← 태스크 보드
        </Link>
      </p>
      <div className="page-head">
        <div>
          <p className="eyebrow">{task.meeting_title ? `${task.meeting_title}에서 나온 태스크` : "태스크"}</p>
          <h1>{task.title}</h1>
          <div style={{ marginTop: 14 }}>
            <TaskChips task={task} />
          </div>
        </div>
      </div>

      <div className="split">
        <div className="stack">
          {/* 태스크가 나온 회의 결정과 완료 조건. 결정 변경이 승인되면 이 내용이 바뀐다. */}
          <section className="card-white" aria-labelledby="task-body">
            <h2 id="task-body">태스크 내용</h2>
            <dl className="kv">
              <dt>회의 결정</dt>
              <dd>
                {task.decision_text ?? "연결된 결정이 없어요"}
                {task.meeting_id ? (
                  <>
                    {" "}
                    <Link href={`/meetings/${task.meeting_id}`} className="muted small">
                      회의 보기
                    </Link>
                  </>
                ) : null}
              </dd>
              <dt>할 일</dt>
              <dd>{task.description || task.title}</dd>
              <dt>완료 조건</dt>
              <dd>{task.done_criteria || "정해진 완료 조건이 없어요"}</dd>
              <dt>담당</dt>
              <dd>{task.assignee_name ?? "담당 미정"}</dd>
              <dt>마감</dt>
              <dd>{task.due_date ?? "마감 미정"}</dd>
              <dt>상태</dt>
              <dd>
                <span data-testid="task-status">{STATUS_LABEL[task.status]}</span>
              </dd>
            </dl>
          </section>

          {proposal ? (
            <section className="card" aria-labelledby="task-change">
              <h2 id="task-change">결정 변경</h2>
              <p className="muted small">
                <span className="chip chip-ink">결정 변경됨</span> {proposal.proposer ?? "팀원"}님이 올린 회의·제안에서 결정이 바뀌었어요. 승인 전까지 태스크는 그대로예요.
              </p>
              <div className="compare">
                <div>
                  <p className="eyebrow">이전 결정</p>
                  <p>{proposal.old_decision}</p>
                </div>
                <div>
                  <p className="eyebrow">새 결정</p>
                  <p>{proposal.new_decision}</p>
                </div>
              </div>
              <dl className="kv" style={{ marginBottom: 18 }}>
                <dt>바뀔 이름</dt>
                <dd>{proposal.new_title}</dd>
                <dt>바뀔 할 일</dt>
                <dd>{proposal.new_description}</dd>
                <dt>바뀔 완료 조건</dt>
                <dd>{proposal.new_done_criteria || "그대로"}</dd>
              </dl>
              {canApproveChange(user) ? (
                <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
                  <ActionButton action={approveChange.bind(null, task.id, proposal.id)} label="변경 승인" pendingLabel="반영하는 중…" variant="primary" />
                  {canRejectChange(user) ? <ActionButton action={rejectChange.bind(null, task.id, proposal.id)} label="변경 거절" pendingLabel="거절하는 중…" /> : null}
                </div>
              ) : (
                <p className="hint">팀장이 승인하면 태스크에 반영되고, 거절하면 지금 결정 그대로예요.</p>
              )}
            </section>
          ) : null}

          {task.status === "needs_check" ? (
            <section className="card" aria-labelledby="task-assign">
              <h2 id="task-assign">담당 정하기</h2>
              {canAssign(user, task) ? (
                <div className="stack">
                  <p className="muted">회의에서 담당자나 마감일이 정해지지 않았어요. AI 제안을 참고해 팀장이 확정해요.</p>
                  <ActionButton action={suggestForTask.bind(null, task.id)} label="담당 제안 받기" pendingLabel="AI가 담당을 고르는 중…" />
                  {suggestion ? (
                    <div className="card-white" role="region" aria-label="담당 제안">
                      <p className="eyebrow">AI 제안</p>
                      <p>
                        {suggestion.assignee ?? "제안 없음"} · {suggestion.due_date ?? "마감 제안 없음"}
                      </p>
                      <p className="muted small" style={{ marginTop: 6 }}>
                        근거: {suggestion.reason}
                      </p>
                    </div>
                  ) : null}
                  <ActionForm action={confirmAssignment.bind(null, task.id)} submitLabel="확정" pendingLabel="확정하는 중…">
                    <div className="grid-2">
                      <div className="field">
                        <label htmlFor="assignee">담당자</label>
                        <select id="assignee" name="assignee" className="select" defaultValue={suggestedMember?.id ?? ""} required>
                          <option value="">고르기</option>
                          {members.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="field">
                        <label htmlFor="due">마감일</label>
                        <input id="due" name="due" type="date" className="input" defaultValue={suggestion?.due_date ?? ""} required />
                      </div>
                    </div>
                  </ActionForm>
                </div>
              ) : (
                <p className="muted">팀장이 담당과 마감을 확정하면 담당 팀원의 ‘내 업무’에 떠요.</p>
              )}
            </section>
          ) : null}

          {task.status === "pending_accept" ? (
            <section className="card" aria-labelledby="task-accept">
              <h2 id="task-accept">담당 수락</h2>
              {canAccept(user, task) ? (
                <div className="stack">
                  <p className="muted">회의에서 내가 담당으로 정해졌어요. 수락하면 업무가 시작돼요.</p>
                  <ActionButton action={acceptTask.bind(null, task.id)} label="수락" pendingLabel="수락하는 중…" variant="primary" />
                </div>
              ) : (
                <p className="muted">{task.assignee_name}님이 수락하면 시작돼요.</p>
              )}
            </section>
          ) : null}

          {task.status !== "needs_check" ? (
            <section className="card" aria-labelledby="task-issue">
              <h2 id="task-issue">이슈</h2>
              {githubOn && task.assignee_id && !assigneeHasGithub ? (
                <p className="hint" style={{ marginBottom: 12 }}>
                  {task.assignee_name}님의 깃허브 아이디가 없어 깃허브 이슈에는 담당이 지정되지 않아요.
                  {isAssignee ? (
                    <>
                      {" "}
                      <Link href="/settings">내 정보에서 등록하기</Link>
                    </>
                  ) : null}
                </p>
              ) : null}
              {issue ? (
                <div className="stack" style={{ gap: 10 }}>
                  <p>
                    <strong style={{ fontWeight: 600 }}>이슈 생성됨</strong> · #{issue.number} · 담당 {task.assignee_name}
                  </p>
                  {issue.github_state === "linked" && issue.github_url ? (
                    <div className="stack" style={{ gap: 10 }}>
                      <p>
                        <a href={issue.github_url} target="_blank" rel="noreferrer">
                          깃허브 이슈 열기
                        </a>
                      </p>
                      {issue.github_error ? (
                        <>
                          <p className="muted">{issue.github_error}</p>
                          {canWork && githubOn ? (
                            <ActionButton action={resyncGithub.bind(null, task.id)} label="이슈 내용 다시 맞추기" pendingLabel="맞추는 중…" />
                          ) : null}
                        </>
                      ) : null}
                    </div>
                  ) : issue.github_state === "failed" ? (
                    <div className="stack" style={{ gap: 10 }}>
                      <p className="muted">{issue.github_error ?? "깃허브로 보내지 못했어요."} 앱 안의 이슈로 관리하고 있어요.</p>
                      {canWork && githubOn ? <ActionButton action={retryGithub.bind(null, task.id)} label="다시 보내기" pendingLabel="보내는 중…" /> : null}
                    </div>
                  ) : githubOn ? (
                    <p className="muted">아직 깃허브로 보내지 않았어요. 앱 안의 이슈로 관리하고 있어요.</p>
                  ) : (
                    <p className="muted">깃허브 미연결 · 팀 저장소가 연결되지 않아 앱 안의 이슈로 관리해요.</p>
                  )}
                  {issue.github_state === "unlinked" && githubOn && canWork ? (
                    <ActionButton action={retryGithub.bind(null, task.id)} label="다시 보내기" pendingLabel="보내는 중…" />
                  ) : null}
                </div>
              ) : canWork ? (
                <div className="stack">
                  <p className="muted">이슈를 만들면 담당자에게 지정돼요. 팀 저장소가 연결돼 있으면 깃허브 이슈로도 만들어요.</p>
                  <ActionButton action={createIssue.bind(null, task.id)} label="이슈 만들기" pendingLabel="만드는 중…" />
                </div>
              ) : (
                <p className="muted">담당 팀원이나 팀장이 이슈를 만들 수 있어요.</p>
              )}
            </section>
          ) : null}

          {task.status === "in_progress" && canRequestReview(user, task) ? (
            <section className="card" aria-labelledby="task-pr">
              <h2 id="task-pr">PR로 검수받기</h2>
              <p className="muted" style={{ marginBottom: 16 }}>
                작업을 마치면 PR을 연결해요. AI가 회의 결정·완료 조건과 대조해 판정과 근거를 보여 줘요.
              </p>
              <Reveal label="PR 연결" variant="primary">
                <ActionForm action={requestReview.bind(null, task.id)} submitLabel="검수하기" pendingLabel="AI가 회의 결정과 대조하는 중…">
                  <div className="field">
                    <label htmlFor="prUrl">PR 링크</label>
                    <input id="prUrl" name="prUrl" type="url" className="input" placeholder="https://github.com/…/pull/1" required />
                  </div>
                  <div className="field">
                    <label htmlFor="prBody">PR 설명</label>
                    <textarea id="prBody" name="prBody" className="textarea" rows={8} maxLength={MAX_PR_CHARS} required />
                    <span className="hint">
                      무엇을 바꿨고 어떻게 확인하는지 PR 본문을 그대로 붙여 넣어요. 검수를 위해 PR 설명과 태스크의 회의 결정이 AI 모델로 보내져요.
                    </span>
                  </div>
                </ActionForm>
              </Reveal>
            </section>
          ) : null}

          {review ? (
            <section className="card-white" aria-labelledby="task-review">
              <h2 id="task-review">검수 결과</h2>
              <dl className="kv">
                <dt>회의 결정</dt>
                <dd>{task.decision_text ?? "연결된 결정이 없어요"}</dd>
                <dt>완료 조건</dt>
                <dd>{task.done_criteria || "정해진 완료 조건이 없어요"}</dd>
                <dt>AI 판정</dt>
                <dd>{review.verdict ? <span className="verdict" data-testid="ai-verdict">{review.verdict}</span> : <span className="muted">{review.ai_error ?? "판정이 없어요."}</span>}</dd>
                <dt>근거</dt>
                <dd>
                  {review.reasons?.length ? (
                    <ul className="bullets" style={{ fontSize: 16 }} data-testid="ai-reasons">
                      {review.reasons.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  ) : (
                    <span className="muted">AI 근거가 없어요. PR을 열어 직접 확인해 주세요.</span>
                  )}
                </dd>
                <dt>PR</dt>
                <dd>
                  <a href={review.pr_url} target="_blank" rel="noreferrer">
                    {review.pr_url}
                  </a>
                  <span className="muted small">
                    {" "}
                    · {review.requester ?? "팀원"} · {formatDateTime(review.created_at)}
                  </span>
                </dd>
              </dl>
              <div style={{ marginTop: 20 }}>
                {task.status === "in_review" && !confirmBlock ? (
                  <div className="stack" style={{ gap: 10 }}>
                    <p className="hint">근거를 보고 PR을 직접 확인한 뒤 눌러 주세요. AI 판정은 확인을 돕는 근거예요. PR을 올린 본인은 확인할 수 없어요.</p>
                    <ActionButton action={confirmReview.bind(null, task.id)} label="최종 확인" pendingLabel="확인하는 중…" variant="primary" />
                  </div>
                ) : task.status === "in_review" ? (
                  <p className="hint">{confirmBlock}</p>
                ) : review.confirmed_at ? (
                  <p className="muted small">
                    최종 확인 {review.confirmer ?? "팀원"} · {formatDateTime(review.confirmed_at)}
                  </p>
                ) : null}
              </div>
            </section>
          ) : null}
        </div>

        <div className="stack">
          {!proposal && canProposeChange(user, task) ? (
            <section className="card" aria-labelledby="task-propose">
              <h2 id="task-propose">결정이 바뀌었나요?</h2>
              <p className="muted small" style={{ marginBottom: 14 }}>
                회의 밖에서 정한 변경도 제안할 수 있어요. 팀장이 승인해야 반영돼요.
              </p>
              <Reveal label="결정 변경 제안">
                <ActionForm action={proposeChange.bind(null, task.id)} submitLabel="제안하기" pendingLabel="수정안을 만드는 중…">
                  <div className="field">
                    <label htmlFor="newDecision">새 결정</label>
                    <textarea id="newDecision" name="newDecision" className="textarea" style={{ minHeight: 100 }} maxLength={300} required />
                  </div>
                </ActionForm>
              </Reveal>
            </section>
          ) : null}

          <section className="card-white" aria-labelledby="task-history">
            <h2 id="task-history">변경 기록</h2>
            {events.length ? (
              <ol className="timeline">
                {events.map((e, i) => (
                  <li key={i}>
                    <span>{e.detail}</span>
                    <time dateTime={new Date(e.created_at).toISOString()}>{formatDateTime(e.created_at)}</time>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="empty-inline">아직 기록이 없어요.</p>
            )}
          </section>
        </div>
      </div>
    </>
  )
}
