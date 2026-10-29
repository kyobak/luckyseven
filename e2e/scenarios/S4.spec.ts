import { test, expect } from '@playwright/test';

test('S4: 질문이 모인 문단을 고쳐 최신본으로 다시 공유하기', async ({ page }) => {
  await page.goto('/');

  // 1. 목록에서 '보스 레이드 난이도 및 보상 명세'를 누르고 상단의 '질문 모음 보기' 탭을 누른다
  await page.getByText('보스 레이드 난이도 및 보상 명세').first().click();
  await page.getByRole('tab', { name: '질문 모음 보기' }).click();

  // 2. 질문이 모인 '난이도 단계' 카드에서 '내용 고치기' 버튼을 누른다
  const card = page.locator('section, div').filter({ hasText: '난이도 단계' }).first();
  await card.getByRole('button', { name: '내용 고치기' }).click();

  // 3. 수정 입력칸에 고친 설명을 입력한다
  await page.getByLabel('수정 내용').fill('하드 난이도에서는 보스 체력이 노멀의 2배입니다.');

  // 4. '고친 내용 반영하기' 버튼을 누른다
  await page.getByRole('button', { name: '고친 내용 반영하기' }).click();

  // Expected: 화면 상단에 '수정 완료' 표시가 나타나고, 바뀐 문구가 화면에 보인다
  await expect(page.getByText('수정 완료')).toBeVisible();
  await expect(page.getByText('하드 난이도에서는 보스 체력이 노멀의 2배입니다.')).toBeVisible();
});
