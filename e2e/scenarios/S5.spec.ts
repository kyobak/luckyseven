import { test, expect } from '@playwright/test';

test('S5: 결정 기록에서 담당자와 마감이 있는 할 일 만들기', async ({ page }) => {
  await page.goto('/');

  // 1. 목록에서 '보스 레이드 난이도 및 보상 명세'를 누르고 상단의 '결정 기록' 탭을 누른다
  await page.getByText('보스 레이드 난이도 및 보상 명세').first().click();
  await page.getByRole('tab', { name: '결정 기록' }).click();

  // 2. '하드 난이도 보스 체력: 노멀의 2배' 결정의 '할 일로 만들기' 버튼을 누른다
  const decision = page.locator('section, div, li').filter({ hasText: '하드 난이도 보스 체력: 노멀의 2배' }).first();
  await decision.getByRole('button', { name: '할 일로 만들기' }).click();

  // 3. 담당자 입력칸에 '백엔드 담당'을 입력한다
  await page.getByLabel('담당자').fill('백엔드 담당');

  // 4. 마감일 입력칸에 '2026-11-05'를 입력한다
  await page.getByLabel('마감일').fill('2026-11-05');

  // 5. '확정' 버튼을 누른다
  await page.getByRole('button', { name: '확정' }).click();

  // Expected: '할 일 보드'에 할 일이 담당자·마감과 함께 보인다
  const board = page.locator('section, div').filter({ hasText: '할 일 보드' }).first();
  await expect(board.getByText('하드 난이도 보스 체력 2배 적용')).toBeVisible();
  await expect(board.getByText('백엔드 담당')).toBeVisible();
  await expect(board.getByText('2026-11-05')).toBeVisible();
});
