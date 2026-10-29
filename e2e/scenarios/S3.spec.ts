import { expect, test, type Page } from "@playwright/test"
import { E2E_USER_EMAIL, E2E_USER_PASSWORD } from "../env"

async function logIn(page: Page, email: string, password: string) {
  await page.goto("/")
  await page.getByRole("link", { name: "로그인" }).click()
  await page.getByLabel("이메일").fill(email)
  await page.getByLabel("비밀번호").fill(password)
  await page.getByRole("button", { name: "로그인" }).click()
  await expect(page.getByRole("button", { name: "로그아웃" })).toBeVisible()
}

test("S3 팀원이 수락한 내 태스크를 이슈로 만들어 이슈 등록 누락을 막는다", async ({ page }) => {
  await logIn(page, E2E_USER_EMAIL, E2E_USER_PASSWORD)

  // 1. 상단 메뉴에서 '내 업무'를 누른다
  await page.getByRole("navigation").getByRole("link", { name: "내 업무" }).click()
  // 2. '본인인증 구현'을 연다
  await page.getByRole("link", { name: "본인인증 구현" }).click()
  // 3. '이슈 만들기' 버튼을 누른다
  await page.getByRole("button", { name: "이슈 만들기" }).click()

  // expected: '이슈 생성됨', 담당자 '이팀원', '깃허브 미연결'이 표시된다
  const issue = page.getByRole("region", { name: "이슈" })
  await expect(issue).toContainText("이슈 생성됨")
  await expect(issue).toContainText("담당 이팀원")
  await expect(issue).toContainText("깃허브 미연결")
  await expect(page.getByRole("region", { name: "변경 기록" })).toContainText("담당자 이팀원에게 지정했어요")
})
