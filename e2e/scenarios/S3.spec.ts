import { test, expect } from '@playwright/test';

test('S3: 해석이 갈리는 질문을 투표로 정하고 결정 기록 남기기', async ({ page }) => {
  await page.goto('/');

  // 1. 목록에서 '보스 레이드 난이도 및 보상 명세'를 눌러 상세 화면으로 들어간다
  await page.getByText('보스 레이드 난이도 및 보상 명세').first().click();

  // 2. '질문 1개'가 표시된 '난이도 단계' 문단을 누른다
  await page.getByText('난이도 단계').first().click();

  // 3. '투표로 정하기' 버튼을 누른다
  await page.getByRole('button', { name: '투표로 정하기' }).click();

  // 4. 투표 제목과 보기 1, 보기 2를 입력한 뒤 '투표 올리기' 버튼을 누른다
  await page.getByLabel('투표 제목').fill('하드 난이도 보스 체력');
  await page.getByLabel('보기 1').fill('노멀의 1.5배');
  await page.getByLabel('보기 2').fill('노멀의 2배');
  await page.getByRole('button', { name: '투표 올리기' }).click();

  // 5. 올라온 투표에서 '노멀의 2배'를 고르고 '투표하기' 버튼을 누른다
  await page.getByRole('radio', { name: '노멀의 2배' }).check();
  await page.getByRole('button', { name: '투표하기' }).click();

  // 6. '이 내용으로 결정' 버튼을 누른다
  await page.getByRole('button', { name: '이 내용으로 결정' }).click();

  // Expected: 해당 문단에 '결정 완료' 표시가 나타나고, 결정된 '노멀의 2배' 문구가 화면에 보인다
  await expect(page.getByText('결정 완료')).toBeVisible();
  await expect(page.getByText('노멀의 2배').first()).toBeVisible();
});
