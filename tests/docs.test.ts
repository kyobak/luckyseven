import { existsSync, readFileSync } from "node:fs"
import { load } from "js-yaml"
import { describe, expect, it } from "vitest"

// 주최 측은 docs/scenarios.yaml을 읽어 흐름을 돌리고, 사이트는 docs/problem.yaml을 그대로 보여 준다.
// 들여쓰기 하나로 두 파일이 깨진 적이 있어(2026-10-30) push 전에 문법과 키를 여기서 확인한다.
const read = (path: string) => load(readFileSync(path, "utf8")) as Record<string, unknown>

describe("docs/scenarios.yaml", () => {
  const doc = read("docs/scenarios.yaml")
  const scenarios = doc.scenarios as Record<string, unknown>[]

  it("키트가 읽는 키를 모두 갖춘다", () => {
    expect(typeof doc.platform).toBe("string")
    expect(typeof doc.platformReason).toBe("string")
    expect(scenarios.length).toBeGreaterThan(0)
    for (const s of scenarios) {
      for (const key of ["id", "title", "expected"]) expect(typeof s[key], `${s.id}.${key}`).toBe("string")
      // 로그인이 필요 없는 흐름은 account를 생략할 수 있다. 쓰면 빈 값이 아니어야 한다.
      if (s.account !== undefined) expect(String(s.account).trim(), `${s.id}.account`).not.toBe("")
      expect(Array.isArray(s.steps) && (s.steps as unknown[]).every((step) => typeof step === "string"), `${s.id}.steps`).toBe(true)
    }
  })

  it("키트의 개수·길이 한도를 지킨다", () => {
    expect(scenarios.length).toBeGreaterThanOrEqual(3)
    expect(scenarios.length).toBeLessThanOrEqual(8)
    const ids = scenarios.map((s) => s.id as string)
    expect(new Set(ids).size).toBe(ids.length)
    for (const s of scenarios) {
      expect(s.id as string).toMatch(/^S[1-9]\d*$/)
      expect((s.title as string).length, `${s.id}.title`).toBeLessThanOrEqual(120)
      expect((s.expected as string).length, `${s.id}.expected`).toBeLessThanOrEqual(500)
      const steps = s.steps as string[]
      for (const step of steps) expect(step.trim().length, `${s.id} step`).toBeGreaterThan(0)
      for (const step of steps) expect(step.length, `${s.id} step`).toBeLessThanOrEqual(300)
      expect(steps.length, `${s.id}.steps`).toBeGreaterThanOrEqual(1)
      expect(steps.length, `${s.id}.steps`).toBeLessThanOrEqual(12)
    }
  })

  it("흐름마다 같은 번호의 E2E spec이 있고, spec의 단계 주석이 steps와 같은 순서·문장이다", () => {
    for (const s of scenarios) {
      const file = `e2e/scenarios/${s.id}.spec.ts`
      expect(existsSync(file), file).toBe(true)
      // spec의 '// 1. …' 주석은 steps 문장으로 시작한다(뒤에 괄호로 덧붙인 설명은 허용).
      const comments = [...readFileSync(file, "utf8").matchAll(/^\s*\/\/ (\d+)\. (.+)$/gm)].map((m) => ({ n: Number(m[1]), text: m[2].trim() }))
      const steps = s.steps as string[]
      expect(comments.map((c) => c.n), `${s.id} 단계 번호`).toEqual(steps.map((_, i) => i + 1))
      comments.forEach((c, i) => expect(c.text.startsWith(steps[i]), `${s.id} ${c.n}단계: "${c.text}" ≠ "${steps[i]}"`).toBe(true))
    }
  })
})

describe("docs/problem.yaml", () => {
  const doc = read("docs/problem.yaml")

  it("캔버스와 기록 칸이 키트 형식대로 있다", () => {
    expect(typeof doc.statement).toBe("string")
    const canvas = doc.canvas as Record<string, unknown>
    for (const key of ["context", "customer", "root_problem", "impact", "alternatives"]) expect(canvas[key], `canvas.${key}`).toBeDefined()
    for (const key of ["personas", "experiences", "sources", "solution_paths", "features"]) expect(Array.isArray(doc[key]), key).toBe(true)
    const whys = doc.five_whys as Record<string, unknown>
    expect(Array.isArray(whys.whys)).toBe(true)
  })

  it("해결 경로의 status는 chosen·rejected·deferred 중 하나다", () => {
    for (const p of doc.solution_paths as Record<string, unknown>[]) expect(["chosen", "rejected", "deferred"]).toContain(p.status)
  })

  it("기능마다 id·name·input·output·done이 있고 번호가 겹치지 않는다", () => {
    const features = doc.features as Record<string, unknown>[]
    for (const f of features) for (const key of ["id", "name", "input", "output", "done"]) expect(f[key], `${f.id}.${key}`).toBeTruthy()
    const ids = features.map((f) => f.id as string)
    expect(new Set(ids).size).toBe(ids.length)
    // 기능 번호는 F1, F2…처럼 쓴다(F0은 제출 점검에서 읽히지 않을 수 있다). 최대 25개.
    for (const id of ids) expect(id).toMatch(/^F[1-9]\d*$/)
    expect(ids.length).toBeLessThanOrEqual(25)
  })
})
