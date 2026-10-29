import Link from "next/link"

export type DocItems = {
  decisions: { text: string; note?: string }[]
  todos: { title: string; assignee: string | null; due: string | null; href?: string }[]
  questions: string[]
  terms: { term: string; meaning: string }[]
  changes?: { old: string; next: string; taskTitle: string; href: string }[]
}

// F3: 회의별 문서와 팀 전체 문서를 같은 네 항목(결정사항, 할 일, 미정 사항, 용어 풀이)으로 보여 준다.
export function SummaryDoc({ items, idPrefix }: { items: DocItems; idPrefix: string }) {
  return (
    <div className="stack">
      {items.changes && items.changes.length ? (
        <section className="card-white" aria-labelledby={`${idPrefix}-changes`}>
          <h2 id={`${idPrefix}-changes`}>바뀐 결정</h2>
          <ul className="bullets">
            {items.changes.map((c, i) => (
              <li key={i}>
                {c.old} → <strong>{c.next}</strong>{" "}
                <Link href={c.href} className="muted">
                  ({c.taskTitle}에 수정안이 올라갔어요)
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <div className="grid-2">
        <section className="card" aria-labelledby={`${idPrefix}-decisions`}>
          <h2 id={`${idPrefix}-decisions`}>결정사항</h2>
          {items.decisions.length ? (
            <ul className="bullets">
              {items.decisions.map((d, i) => (
                <li key={i}>
                  {d.text}
                  {d.note ? <span className="muted small"> · {d.note}</span> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty-inline">정한 결정이 없어요.</p>
          )}
        </section>
        <section className="card" aria-labelledby={`${idPrefix}-todos`}>
          <h2 id={`${idPrefix}-todos`}>할 일</h2>
          {items.todos.length ? (
            <ul className="bullets">
              {items.todos.map((t, i) => (
                <li key={i}>
                  {t.href ? <Link href={t.href}>{t.title}</Link> : t.title}
                  <span className="muted small">
                    {" "}
                    · {t.assignee ? `담당 ${t.assignee}` : "담당 미정"} · {t.due ? `마감 ${t.due}` : "마감 미정"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty-inline">새로 생긴 할 일이 없어요.</p>
          )}
        </section>
        <section className="card" aria-labelledby={`${idPrefix}-questions`}>
          <h2 id={`${idPrefix}-questions`}>미정 사항</h2>
          {items.questions.length ? (
            <ul className="bullets">
              {items.questions.map((q, i) => (
                <li key={i}>{q}</li>
              ))}
            </ul>
          ) : (
            <p className="empty-inline">남은 미정 사항이 없어요.</p>
          )}
        </section>
        <section className="card" aria-labelledby={`${idPrefix}-terms`}>
          <h2 id={`${idPrefix}-terms`}>용어 풀이</h2>
          {items.terms.length ? (
            <dl className="terms">
              {items.terms.map((t, i) => (
                <div key={i} style={{ display: "contents" }}>
                  <dt>{t.term}</dt>
                  <dd>{t.meaning}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="empty-inline">따로 풀이할 용어가 없어요.</p>
          )}
        </section>
      </div>
    </div>
  )
}
