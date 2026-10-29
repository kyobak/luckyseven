import fs from "node:fs"
import path from "node:path"
import { expect, test, type Page } from "@playwright/test"
import { E2E_USER_EMAIL, E2E_USER_PASSWORD } from "../env"

// 첫 화면(/)에서 '로그인'을 눌러 시드 계정으로 들어간다.
async function logIn(page: Page, email: string, password: string) {
  await page.goto("/")
  await page.getByRole("link", { name: "로그인" }).click()
  await page.getByLabel("이메일").fill(email)
  await page.getByLabel("비밀번호").fill(password)
  await page.getByRole("button", { name: "로그인" }).click()
  await expect(page.getByRole("button", { name: "로그아웃" })).toBeVisible()
}

const meeting2 = fs.readFileSync(path.join(__dirname, "../fixtures/meeting-2.txt"), "utf-8")

test("S1 팀원이 회의 대화를 올려 모두가 같은 형식으로 읽는 정리된 문서를 만들고, 문서의 할 일이 태스크로 이어진 것을 확인한다", async ({ page }) => {
  await logIn(page, E2E_USER_EMAIL, E2E_USER_PASSWORD)

  // 1. 상단 메뉴에서 '회의'를 누른다
  await page.getByRole("navigation").getByRole("link", { name: "회의", exact: true }).click()
  // 2. '회의 올리기' 버튼을 누른다
  await page.getByRole("button", { name: "회의 올리기" }).click()
  // 3. 제목에 '2차 기능 회의'를 입력한다
  await page.getByLabel("제목").fill("2차 기능 회의")
  // 4. 회의 내용 입력칸에 e2e/fixtures/meeting-2.txt의 회의 대화를 붙여 넣는다
  await page.getByLabel("회의 내용").fill(meeting2)
  // 5. '올리기' 버튼을 누른다 (AI 정리가 끝나 회의 목록에 새 회의가 보일 때까지 기다림)
  await page.getByRole("button", { name: "올리기", exact: true }).click()
  const meetingLink = page.getByRole("link", { name: "2차 기능 회의" })
  await expect(meetingLink).toBeVisible({ timeout: 75_000 })
  // 6. 회의 목록에서 '2차 기능 회의'를 연다
  await meetingLink.click()
  // 7. '정리된 문서' 탭을 누른다
  await page.getByRole("tab", { name: "정리된 문서" }).click()
  // (AI 정리는 5단계에서 이미 끝나 네 항목이 바로 보인다)
  for (const name of ["결정사항", "할 일", "미정 사항", "용어 풀이"]) {
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible()
  }
  const todos = page.getByRole("region", { name: "할 일" })
  await expect(todos).toContainText("신고 카테고리")
  // 8. '할 일'에서 '신고 카테고리'가 들어간 할 일을 연다
  await todos.getByRole("link", { name: /신고 카테고리/ }).first().click()

  // (그 할 일이 태스크로 이어져 '변경 기록'에 '2차 기능 회의'에서 만들어졌다는 기록이 남아 있다)
  await expect(page.getByRole("region", { name: "변경 기록" })).toContainText("'2차 기능 회의'에서 만들어졌어요")
  // 9. 상단 메뉴에서 '회의'를 누른다
  await page.getByRole("navigation").getByRole("link", { name: "회의", exact: true }).click()
  // 10. '팀 전체 문서'를 누른다
  await page.getByRole("link", { name: "팀 전체 문서" }).click()

  // expected: '팀 전체 문서'에도 같은 네 항목이 보이고, '할 일'에 그 '신고 카테고리' 할 일이 보인다
  for (const name of ["결정사항", "할 일", "미정 사항", "용어 풀이"]) {
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible()
  }
  await expect(page.getByRole("region", { name: "할 일" })).toContainText("신고 카테고리")
})
