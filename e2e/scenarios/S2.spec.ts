import { expect, test, type Page } from "@playwright/test"
import { E2E_MEMBER_EMAIL, E2E_MEMBER_PASSWORD } from "../env"

async function logIn(page: Page, email: string, password: string) {
  await page.goto("/")
  await page.getByRole("link", { name: "로그인" }).click()
  await page.getByLabel("이메일").fill(email)
  await page.getByLabel("비밀번호").fill(password)
  await page.getByRole("button", { name: "로그인" }).click()
  await expect(page.getByRole("button", { name: "로그아웃" })).toBeVisible()
}

test("S2 팀원이 회의에서 정해진 내 담당을 '내 업무'에서 확인하고 수락해 업무를 시작한다", async ({ page }) => {
  await logIn(page, E2E_MEMBER_EMAIL, E2E_MEMBER_PASSWORD)

  // 1. 상단 메뉴에서 '내 업무'를 누른다
  await page.getByRole("navigation").getByRole("link", { name: "내 업무" }).click()
  // 2. '거래 후기 작성 화면 구현'의 '수락' 버튼을 누른다
  const task = page.getByRole("listitem").filter({ hasText: "거래 후기 작성 화면 구현" })
  await task.getByRole("button", { name: "수락" }).click()

  // expected: 담당자 '이팀원', 마감일 '2026-11-14', 상태 '진행 중'
  await expect(task).toContainText("이팀원")
  await expect(task).toContainText("2026-11-14")
  await expect(task).toContainText("진행 중")
})
