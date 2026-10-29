import { test, expect } from '@playwright/test';

test('S1: 전달자의 원문 등록 및 AI 맞춤형 설명·시각화 생성', async ({ page }) => {
  await page.goto('/');

  // 1. 메인 화면에서 '새 설명 문서 만들기' 버튼을 클릭한다
  await page.getByRole('button', { name: '새 설명 문서 만들기' }).click();

  // 2. 제목 입력란에 '신규 알림 기능 명세 및 운영 절차'를 입력한다
  await page.getByLabel('제목').fill('신규 알림 기능 명세 및 운영 절차');

  // 3. 원문 내용 입력란에 기능 동작 조건과 예외 처리 규칙을 입력한다
  await page
    .getByLabel('원문 내용')
    .fill('발송 주기는 5분 단위로 동작하며, 네트워크 오류로 실패 시 최대 3회까지 재시도한다.');

  // 4. 수신 대상 역할에서 '개발자'와 '비개발자(운영·디자인)' 옵션을 선택한다
  await page.getByRole('checkbox', { name: '개발자' }).check();
  await page.getByRole('checkbox', { name: '비개발자(운영·디자인)' }).check();

  // 5. 'AI 맞춤 설명 생성' 버튼을 클릭한다
  await page.getByRole('button', { name: 'AI 맞춤 설명 생성' }).click();

  // 6. 생성된 역할별 맞춤 설명 탭과 핵심 구조도(시각화) 미리보기를 확인하고 '공유 게시' 버튼을 클릭한다
  await page.getByRole('button', { name: '공유 게시' }).click();

  // Expected: 화면 상단에 '공유 준비 완료' 상태 배지가 표시되고, 역할별 맞춤 설명 탭과 핵심 요약 카드가 화면에 노출된다
  await expect(page.getByText('공유 준비 완료')).toBeVisible();
  await expect(page.getByRole('tab', { name: '개발자 맞춤' })).toBeVisible();
  await expect(page.getByRole('tab', { name: '비개발자 맞춤' })).toBeVisible();
});
