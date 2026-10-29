import { test, expect } from '@playwright/test';

test('S4: 전달자의 질문 집중 구간 확인 및 설명 개선 업데이트', async ({ page }) => {
  await page.goto('/');

  // 1. 목록에서 '신규 알림 기능 명세 및 운영 절차' 문서를 클릭하고 상단의 '전달자 분석 뷰' 탭을 클릭한다
  await page.getByText('신규 알림 기능 명세 및 운영 절차').first().click();
  await page.getByRole('tab', { name: '전달자 분석 뷰' }).click();

  // 2. 질문 집중 구간 알림 카드에서 '실패 시 재시도 규칙' 항목의 '설명 개선하기' 버튼을 클릭한다
  await page.getByRole('button', { name: '설명 개선하기' }).first().click();

  // 3. 개선 내용 입력란에 수정 내용을 입력한다
  await page
    .getByLabel('개선 내용')
    .fill('3회 재시도 실패 시 즉시 운영 담당자에게 슬랙 알림을 발송함');

  // 4. '변경사항 반영 및 재공유' 버튼을 클릭한다
  await page.getByRole('button', { name: '변경사항 반영 및 재공유' }).click();

  // Expected: 문서 상단에 '최신 합의 반영됨 (v2)' 버전 배지가 표시되고, 수정된 설명 문구와 '미해결 질문 0건' 상태가 노출된다
  await expect(page.getByText('최신 합의 반영됨 (v2)')).toBeVisible();
  await expect(page.getByText('3회 재시도 실패 시 즉시 운영 담당자에게 슬랙 알림을 발송함')).toBeVisible();
  await expect(page.getByText('미해결 질문 0건')).toBeVisible();
});
