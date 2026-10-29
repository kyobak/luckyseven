import { test, expect } from '@playwright/test';

test('S2: 명세를 읽고 문단별 이해 표시와 질문 남기기', async ({ page }) => {
  await page.goto('/');

  // 1. 목록에서 '보스 레이드 난이도 및 보상 명세'를 눌러 상세 화면으로 들어간다
  await page.getByText('보스 레이드 난이도 및 보상 명세').first().click();

  // 2. 상단의 '쉬운 설명' 탭을 누른다
  await page.getByRole('tab', { name: '쉬운 설명' }).click();

  // 3. 첫 번째 문단('입장 조건') 아래의 '이해했어요' 버튼을 누른다
  const firstItem = page.locator('section, div').filter({ hasText: '입장 조건' }).first();
  await firstItem.getByRole('button', { name: '이해했어요' }).click();

  // 4. 두 번째 문단('난이도 단계') 아래의 '헷갈려요' 버튼을 누른다
  const secondItem = page.locator('section, div').filter({ hasText: '난이도 단계' }).first();
  await secondItem.getByRole('button', { name: '헷갈려요' }).click();

  // 5. 열린 질문 입력칸에 질문을 입력한다
  await page
    .getByPlaceholder('헷갈리거나 궁금한 점을 남겨주세요')
    .fill('하드 난이도에서 보스 체력이 노멀의 몇 배인가요?');

  // 6. '질문 남기기' 버튼을 누른다
  await page.getByRole('button', { name: '질문 남기기' }).click();

  // Expected: '이해했어요 1명', '질문 1개'와 질문 문구가 화면에 나타난다
  await expect(page.getByText('이해했어요 1명')).toBeVisible();
  await expect(page.getByText('질문 1개')).toBeVisible();
  await expect(page.getByText('하드 난이도에서 보스 체력이 노멀의 몇 배인가요?')).toBeVisible();
});
