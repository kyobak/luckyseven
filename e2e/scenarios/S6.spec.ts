import { expect, test } from "@playwright/test"

// 회원가입부터 하는 흐름이라 시드 계정으로 로그인하지 않는다. 다시 실행해도 겹치지 않게 이메일을 실행마다 다르게 만든다.
const email = `leader-${Date.now()}@example.com`

test("S6 팀장이 회원가입으로 새 팀을 만들고, 팀원에게 줄 초대 코드를 '내 정보'에서 확인한다", async ({ page }) => {
  await page.goto("/")

  // 1. 첫 화면에서 '회원가입'을 누른다
  await page.getByRole("link", { name: "회원가입" }).first().click()
  // 2. 이름에 '박팀장'을 입력한다
  await page.getByLabel("이름", { exact: true }).fill("박팀장")
  // 3. 이메일에 새 이메일 주소를 입력한다
  await page.getByLabel("이메일").fill(email)
  // 4. 비밀번호에 8자 이상의 비밀번호를 입력한다
  await page.getByLabel("비밀번호").fill("capstone-2026")
  // 5. '새 팀 만들기(팀장)'를 고른다
  await page.getByLabel("새 팀 만들기(팀장)").check()
  // 6. 팀 이름에 '캡스톤 3팀'을 입력한다
  await page.getByLabel("팀 이름").fill("캡스톤 3팀")
  // 7. '회원가입' 버튼을 누른다
  await page.getByRole("button", { name: "회원가입" }).click()
  await expect(page.getByRole("button", { name: "로그아웃" })).toBeVisible()
  // 8. 상단의 내 이름을 눌러 '내 정보'를 연다
  await page.getByTitle("내 정보").click()

  // expected: '내 정보'에 이름 '박팀장', 팀 '캡스톤 3팀', 역할 '팀장'과 XXXX-XXXX 형식의 초대 코드가 보인다
  await expect(page.getByRole("heading", { name: "내 정보" })).toBeVisible()
  const main = page.getByRole("main")
  await expect(main).toContainText("박팀장")
  await expect(main).toContainText("캡스톤 3팀")
  await expect(main).toContainText("팀장")
  await expect(page.getByRole("region", { name: "팀원 초대" })).toContainText(/[A-Z0-9]{4}-[A-Z0-9]{4}/)
})
