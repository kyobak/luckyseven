import { test, expect } from '@playwright/test';

test('S6: 회의 대화를 붙여 넣어 결정 사항과 할 일 후보 정리하기', async ({ page }) => {
  await page.goto('/');

  // 1. 상단 메뉴에서 '회의 정리'를 누른다
  await page.getByRole('link', { name: '회의 정리' }).click();

  // 2. 대화 입력칸에 회의 대화를 입력한다
  await page
    .getByLabel('대화 내용')
    .fill('보상은 하드에서만 전설 아이템 드랍으로 하자. 드랍 확률 표는 기획 담당이 금요일까지 정리해줘.');

  // 3. '정리하기' 버튼을 누른다
  await page.getByRole('button', { name: '정리하기' }).click();

  // Expected: '결정 사항'에 전설 아이템 드랍, '할 일 후보'에 드랍 확률 표 정리 항목이 보인다 (AI 실제 응답을 기다림)
  const decisions = page.locator('section, div').filter({ hasText: '결정 사항' }).first();
  const tasks = page.locator('section, div').filter({ hasText: '할 일 후보' }).first();
  await expect(decisions.getByText(/전설 아이템/)).toBeVisible({ timeout: 45_000 });
  await expect(tasks.getByText(/드랍 확률/)).toBeVisible({ timeout: 45_000 });
});
