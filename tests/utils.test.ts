import { describe, expect, it } from "vitest"
import { poolConfig } from "@/lib/db"
import { isIsoDate, todayInSeoul } from "@/lib/format"
import { makeInviteCode } from "@/lib/invite"

describe("isIsoDate: 마감일 검사", () => {
  it("실제로 있는 YYYY-MM-DD만 받는다", () => {
    expect(isIsoDate("2026-11-14")).toBe(true)
    expect(isIsoDate("2026-02-30")).toBe(false)
    expect(isIsoDate("2026-1-5")).toBe(false)
    expect(isIsoDate("11월 14일")).toBe(false)
  })

  it("오늘 날짜는 서울 기준 YYYY-MM-DD 형식이다", () => {
    expect(isIsoDate(todayInSeoul())).toBe(true)
  })
})

describe("makeInviteCode: 팀 초대 코드", () => {
  it("헷갈리는 글자 없이 XXXX-XXXX 형식으로 만든다", () => {
    for (let i = 0; i < 50; i++) expect(makeInviteCode()).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/)
  })
})

describe("poolConfig: DB 연결 설정", () => {
  it("sslmode=require는 암호화하되 인증서 체인은 검증하지 않는다(libpq와 같은 뜻)", () => {
    const c = poolConfig("postgres://u:p@db.example.com:5432/app?sslmode=require&application_name=wf")
    expect(c.ssl).toEqual({ rejectUnauthorized: false })
    expect(c.connectionString).not.toContain("sslmode")
    expect(c.connectionString).toContain("application_name=wf")
  })

  it("sslmode가 없거나 verify-full이면 주소를 그대로 쓴다", () => {
    expect(poolConfig("postgres://app:app@db:5432/app")).toEqual({ connectionString: "postgres://app:app@db:5432/app", max: 5 })
    expect(poolConfig("postgres://u:p@h/app?sslmode=verify-full").ssl).toBeUndefined()
  })
})
