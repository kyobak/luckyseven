import { test, expect } from '@playwright/test';

test('S2: 쉬운 설명을 읽고 이해 여부 표시와 질문 남기기', async ({ page }) => {
  await page.goto('/');

  // 1. 목록에서 '가을 팝업 부스 운영 기획 및 진행 안내'를 눌러 상세 화면으로 들어간다
  await page.getByText('가을 팝업 부스 운영 기획 및 진행 안내').first().click();

  // 2. 상단의 '쉬운 설명' 탭을 눌러 쉽게 풀어진 내용을 확인한다
  await page.getByRole('tab', { name: '쉬운 설명' }).click();

  // 3. 첫 번째 내용('현장 예약 시간') 아래의 '이해했어요' 버튼을 누른다
  const firstItem = page.locator('section, div').filter({ hasText: '현장 예약 시간' }).first();
  await firstItem.getByRole('button', { name: '이해했어요' }).click();

  // 4. 두 번째 내용('대기 인원 안내 방식') 아래의 '헷갈려요' 버튼을 누른다
  const secondItem = page.locator('section, div').filter({ hasText: '대기 인원 안내 방식' }).first();
  await secondItem.getByRole('button', { name: '헷갈려요' }).click();

  // 5. 열린 질문 입력칸에 '비 오는 날에도 밖에서 번호표를 나눠주나요?'를 입력한다
  await page
    .getByPlaceholder('헷갈리거나 궁금한 점을 남겨주세요')
    .fill('비 오는 날에도 밖에서 번호표를 나눠주나요?');

  // 6. '질문 남기기' 버튼을 누른다
  await page.getByRole('button', { name: '질문 남기기' }).click();

  // Expected: 첫 번째 내용에 '이해했어요 1명'이 표시되고, 두 번째 내용에 '질문 1개' 표시와 함께 질문 문구가 나타난다
  await expect(page.getByText('이해했어요 1명')).toBeVisible();
  await expect(page.getByText('질문 1개')).toBeVisible();
  await expect(page.getByText('비 오는 날에도 밖에서 번호표를 나눠주나요?')).toBeVisible();
});
