import { test, expect } from '@playwright/test';

test('S3: 해석 차이 해소를 위한 개선 의견 투표 및 최종 합의 확정', async ({ page }) => {
  await page.goto('/');

  // 1. 목록에서 '신규 알림 기능 명세 및 운영 절차' 문서를 클릭하여 상세 화면으로 이동한다
  await page.getByText('신규 알림 기능 명세 및 운영 절차').first().click();

  // 2. '모호함·질문 1건'이 표시된 두 번째 항목('실패 시 재시도 규칙')을 클릭한다
  await page.getByText('실패 시 재시도 규칙').first().click();

  // 3. '합의 투표 열기' 버튼을 클릭한다
  await page.getByRole('button', { name: '합의 투표 열기' }).click();

  // 4. 투표 안건 제목과 선택지 1, 2를 입력한 뒤 '투표 생성' 버튼을 클릭한다
  await page.getByLabel('투표 안건 제목').fill('3회 실패 후 처리 방식 확정');
  await page.getByLabel('선택지 1').fill('담당자 즉시 알림');
  await page.getByLabel('선택지 2').fill('다음날 오전 일괄 리포트');
  await page.getByRole('button', { name: '투표 생성' }).click();

  // 5. 생성된 투표 카드에서 '담당자 즉시 알림' 항목을 선택하고 '투표 제출' 버튼을 클릭한다
  await page.getByRole('radio', { name: '담당자 즉시 알림' }).check();
  await page.getByRole('button', { name: '투표 제출' }).click();

  // 6. '합의 결과 확정' 버튼을 클릭한다
  await page.getByRole('button', { name: '합의 결과 확정' }).click();

  // Expected: 해당 항목 상태가 '합의 완료'로 변경되고, 확정된 결정사항('담당자 즉시 알림')이 화면에 표시된다
  await expect(page.getByText('합의 완료')).toBeVisible();
  await expect(page.getByText('담당자 즉시 알림')).toBeVisible();
});
