import { test, expect } from '@playwright/test';

test('S2: 수신자의 눈높이 설명 확인 및 구간별 이해 상태·질문 남기기', async ({ page }) => {
  await page.goto('/');

  // 1. 목록에서 '신규 알림 기능 명세 및 운영 절차' 문서를 클릭하여 상세 화면으로 이동한다
  await page.getByText('신규 알림 기능 명세 및 운영 절차').first().click();

  // 2. 상단 역할 전환 탭에서 '비개발자 맞춤' 탭을 클릭해 쉬운 설명과 시각 자료를 확인한다
  await page.getByRole('tab', { name: '비개발자 맞춤' }).click();

  // 3. 첫 번째 핵심 항목('발송 주기 설정')의 '이해 완료' 버튼을 클릭한다
  const firstSection = page.locator('section, div').filter({ hasText: '발송 주기 설정' }).first();
  await firstSection.getByRole('button', { name: '이해 완료' }).click();

  // 4. 두 번째 핵심 항목('실패 시 재시도 규칙')의 '추가 설명 필요' 버튼을 클릭한다
  const secondSection = page.locator('section, div').filter({ hasText: '실패 시 재시도 규칙' }).first();
  await secondSection.getByRole('button', { name: '추가 설명 필요' }).click();

  // 5. 열린 질문·피드백 입력창에 '재시도 3회 실패 후 수동 알림 전환 기준이 모호합니다'를 입력한다
  await page
    .getByPlaceholder('이해되지 않거나 모호한 부분을 질문해 주세요')
    .fill('재시도 3회 실패 후 수동 알림 전환 기준이 모호합니다');

  // 6. '질문 등록' 버튼을 클릭한다
  await page.getByRole('button', { name: '질문 등록' }).click();

  // Expected: 첫 번째 항목에 '이해 완료(1명)' 표시가 나타나고, 두 번째 항목에 '모호함·질문 1건' 배지와 질문 텍스트가 표시된다
  await expect(page.getByText('이해 완료(1명)')).toBeVisible();
  await expect(page.getByText('모호함·질문 1건')).toBeVisible();
  await expect(page.getByText('재시도 3회 실패 후 수동 알림 전환 기준이 모호합니다')).toBeVisible();
});
