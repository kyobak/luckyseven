import Link from "next/link"
import { SiteFooter } from "@/components/SiteFooter"

const CYCLE = [
  { step: "01", title: "회의 올리기", body: "회의가 끝나면 대화나 메모를 그대로 붙여 넣어요.", own: false },
  { step: "02", title: "팀 메모리", body: "결정, 할 일, 담당자, 마감일, 미정 사항, 용어를 뽑아 팀 메모리에 쌓아요.", own: false },
  { step: "03", title: "통일된 문서", body: "누가 써도 같은 형식으로, 팀 전체가 같은 기준으로 읽는 기록을 만들어요.", own: false },
  { step: "04", title: "태스크 할당", body: "회의에서 정한 담당은 그대로, 정하지 않은 일만 근거와 함께 담당을 제안해요.", own: true },
  { step: "05", title: "이슈로 수행", body: "확정된 태스크를 이슈로 만들어 담당 팀원에게 지정해요.", own: false },
  { step: "06", title: "결정과 대조한 검수", body: "PR을 회의 결정·완료 조건과 대조해 판정과 근거를 보여 주고, 사람이 최종 확인해요.", own: true },
  { step: "07", title: "다음 회의 준비", body: "지난 결정, 남은 일, 미정 사항을 묶어 다음 회의를 시작해요.", own: false },
  { step: "+", title: "결정이 바뀌면", body: "새 회의에서 바뀐 결정을 찾아 연결된 태스크에 '결정 변경됨'과 수정안을 띄워요.", own: true },
]

export default function LandingPage() {
  return (
    <>
      <div className="landing">
        <header className="nav-bar">
          <div className="container nav-inner">
            <Link href="/" className="wordmark">
              <span className="wordmark-dot" aria-hidden />
              Workflower
            </Link>
            <div className="nav-right">
              <Link href="/login" className="btn btn-glass">
                로그인
              </Link>
              <Link href="/signup" className="btn btn-primary">
                회원가입
              </Link>
            </div>
          </div>
        </header>

        <main>
          <section className="hero container">
            <p className="eyebrow">회의에서 결과까지</p>
            <h1>그대의 협업에 기준이 생기길!</h1>
            <p>회의 내용을 업무로 정리하고, 담당자에게 할당하고, 결과까지 확인해 줘요.</p>
            <div className="btn-row">
              <Link href="/signup" className="btn btn-primary">
                팀 만들고 시작하기
              </Link>
              <a href="#how" className="btn btn-tint-dark">
                어떻게 동작하나요
              </a>
            </div>
          </section>

          <section id="how" className="dark-section container" aria-labelledby="how-title">
            <h2 id="how-title">회의 한 번으로 끝나지 않는 에이전트</h2>
            <p className="lead">
              회의 → 정리 → 할당 → 수행 → 검수 → 다음 회의 준비를 반복하며 팀 메모리를 쌓아요. 할당과 검수는 Workflower가 직접 하고, 확정은 언제나 사람이
              해요.
            </p>
            <ol className="cycle">
              {CYCLE.map((c) => (
                <li key={c.title} className={c.own ? "own" : undefined}>
                  <span className="step">{c.step}</span>
                  <h3>{c.title}</h3>
                  <p>{c.body}</p>
                </li>
              ))}
            </ol>
          </section>
        </main>
      </div>

      <section className="light-section" aria-labelledby="left-title">
        <div className="container">
          <h2 id="left-title">이 흐름이 돌면 팀에 남는 세 가지</h2>
          <p className="lead">할 일을 뽑는 데서 멈추지 않고, 결정이 바뀌어도, 결과물이 나와도 같은 기준으로 이어져요.</p>
          <div className="grid-3">
            <div className="card feature">
              <h3>통일된 문서</h3>
              <p>회의록 작성자 한 사람의 언어가 아니라, 팀 전체가 같은 기준으로 읽는 기록.</p>
            </div>
            <div className="card feature">
              <h3>누가 무엇을 맡았는지</h3>
              <p>회의 결정에서 바로 이어진 태스크와 담당자. 내 할 일과 마감이 누가 알려주지 않아도 보여요.</p>
            </div>
            <div className="card feature">
              <h3>했는지에 대한 근거</h3>
              <p>태스크와 PR이 연결된 검수 기록. 합의대로 만들었는지 제출 전에 알 수 있어요.</p>
            </div>
          </div>

          <figure className="quote">
            <blockquote>“엥? 회의에서 바뀌었는데, 이슈에는 왜 그대로야?”</blockquote>
            <p>바뀐 결정이 이슈에 반영되지 않아 이틀 치 작업을 버린 팀원의 경험에서 시작했어요.</p>
          </figure>
        </div>
      </section>

      <section className="landing closing">
        <div className="container">
          <h2>다음 회의부터 기준을 남겨 보세요</h2>
          <Link href="/signup" className="btn btn-primary">
            팀 만들고 시작하기
          </Link>
        </div>
      </section>
      <SiteFooter />
    </>
  )
}
