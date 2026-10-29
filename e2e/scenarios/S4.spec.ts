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

const prDescription = fs.readFileSync(path.join(__dirname, "../fixtures/pr-12.txt"), "utf-8")

test("S4 팀원이 PR을 연결해 회의 결정과 대조한 검수를 받고, 근거를 본 팀장이 최종 확인한다", async ({ page, browser }) => {
  await logIn(page, E2E_USER_EMAIL, E2E_USER_PASSWORD)

  // 1. 상단 메뉴에서 '내 업무'를 누른다
  await page.getByRole("navigation").getByRole("link", { name: "내 업무" }).click()
  // 2. '본인인증 구현'을 연다
  await page.getByRole("link", { name: "본인인증 구현" }).click()
  // 3. 'PR 연결' 버튼을 누른다
  await page.getByRole("button", { name: "PR 연결" }).click()
  // 4. PR 링크를 입력한다
  await page.getByLabel("PR 링크").fill("https://github.com/example/goods-app/pull/12")
  // 5. PR 설명 입력칸에 PR 설명을 붙여 넣는다
  await page.getByLabel("PR 설명").fill(prDescription)
  // 6. '검수하기' 버튼을 누른다 (AI 판정을 기다림)
  await page.getByRole("button", { name: "검수하기" }).click()
  await expect(page.getByRole("region", { name: "검수 결과" })).toContainText(/충족|불일치/, { timeout: 60_000 })

  // 7. 팀장 계정으로 상단 메뉴에서 '검수 대기'를 누른다 (팀장 창은 새로 열고 팀원 창은 유지)
  const leaderContext = await browser.newContext()
  const leader = await leaderContext.newPage()
  await logIn(leader, E2E_LEADER_EMAIL, E2E_LEADER_PASSWORD)
  await leader.getByRole("navigation").getByRole("link", { name: "검수 대기" }).click()
  // 8. '본인인증 구현'을 열고 회의 결정·완료 조건·판정·근거를 확인한 뒤 '최종 확인' 버튼을 누른다
  await leader.getByRole("link", { name: "본인인증 구현" }).click()
  const review = leader.getByRole("region", { name: "검수 결과" })
  await expect(review).toContainText("회의 결정")
  await expect(review).toContainText("완료 조건")
  await expect(review).toContainText(/충족|일부 충족|불일치/)
  await expect(review).toContainText("근거")
  await leader.getByRole("button", { name: "최종 확인" }).click()

  // expected: 최종 확인한 뒤 상태가 '완료'로 바뀐다
  await expect(leader.getByTestId("task-status")).toHaveText("완료")
  await leaderContext.close()
})
