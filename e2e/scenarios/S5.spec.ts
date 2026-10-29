import fs from "node:fs"
import path from "node:path"
import { expect, test, type Page } from "@playwright/test"
import { E2E_LEADER_EMAIL, E2E_LEADER_PASSWORD, E2E_USER_EMAIL, E2E_USER_PASSWORD } from "../env"

async function logIn(page: Page, email: string, password: string) {
  await page.goto("/")
  await page.getByRole("link", { name: "로그인" }).click()
  await page.getByLabel("이메일").fill(email)
  await page.getByLabel("비밀번호").fill(password)
  await page.getByRole("button", { name: "로그인" }).click()
  await expect(page.getByRole("button", { name: "로그아웃" })).toBeVisible()
}

const meeting3 = fs.readFileSync(path.join(__dirname, "../fixtures/meeting-3.txt"), "utf-8")

test("S5 팀원이 결정이 바뀐 회의를 올리면 연결된 태스크에 '결정 변경됨'이 떠 이전 결정으로 작업하는 일을 막고, 팀장이 변경을 승인한다", async ({ page, browser }) => {
  await logIn(page, E2E_USER_EMAIL, E2E_USER_PASSWORD)

  // 1. 상단 메뉴에서 '회의'를 누른다
  await page.getByRole("navigation").getByRole("link", { name: "회의", exact: true }).click()
  // 2. '회의 올리기' 버튼을 누른다
  await page.getByRole("button", { name: "회의 올리기" }).click()
  // 3. 제목에 '3차 기능 회의'를 입력한다
  await page.getByLabel("제목").fill("3차 기능 회의")
  // 4. 회의 내용 입력칸에 e2e/fixtures/meeting-3.txt의 회의 대화를 붙여 넣는다
  await page.getByLabel("회의 내용").fill(meeting3)
  // 5. '올리기' 버튼을 누른다 (회의 목록에 새 회의가 보일 때까지 기다림)
  await page.getByRole("button", { name: "올리기", exact: true }).click()
  await expect(page.getByRole("link", { name: "3차 기능 회의" })).toBeVisible({ timeout: 75_000 })

  // 6. 팀장 계정으로 상단 메뉴에서 '태스크 보드'를 누른다 (팀장 창은 새로 열고 팀원 창은 유지)
  const leaderContext = await browser.newContext()
  const leader = await leaderContext.newPage()
  await logIn(leader, E2E_LEADER_EMAIL, E2E_LEADER_PASSWORD)
  await leader.getByRole("navigation").getByRole("link", { name: "태스크 보드" }).click()
  // 7. '결정 변경됨'이 표시된 '이메일 로그인 구현'을 연다 (회의를 올릴 때 변경 확인까지 끝나 바로 보임)
  const changed = leader.getByRole("listitem").filter({ hasText: "이메일 로그인 구현" })
  await expect(changed).toContainText("결정 변경됨")
  await changed.getByRole("link", { name: "이메일 로그인 구현" }).click()
  // 8. '결정 변경'의 이전 결정과 새 결정을 보고 '변경 승인' 버튼을 누른다
  const change = leader.getByRole("region", { name: "결정 변경" })
  await expect(change).toContainText("이메일")
  await expect(change).toContainText("카카오")
  // (승인 전에는 태스크의 회의 결정이 그대로다)
  await expect(leader.getByRole("region", { name: "태스크 내용" })).toContainText("로그인은 이메일 로그인으로 구현한다")
  await change.getByRole("button", { name: "변경 승인" }).click()

  // expected: 태스크 내용에 카카오 OAuth가 반영되고, 변경 기록에 승인 기록과 이전 결정·새 결정이 남는다
  await expect(leader.getByRole("region", { name: "태스크 내용" })).toContainText("카카오")
  const approval = leader.getByRole("region", { name: "변경 기록" }).getByRole("listitem").filter({ hasText: "결정 변경을 승인했어요" })
  await expect(approval).toContainText("이메일")
  await expect(approval).toContainText("카카오")
  await leaderContext.close()
})
