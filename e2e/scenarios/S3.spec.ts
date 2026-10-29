import { test, expect } from '@playwright/test';

test('S3: 질문이 나온 부분에 대해 투표로 의견 모으고 결정하기', async ({ page }) => {
  await page.goto('/');

  // 1. 목록에서 '가을 팝업 부스 운영 기획 및 진행 안내'를 눌러 상세 화면으로 들어간다
  await page.getByText('가을 팝업 부스 운영 기획 및 진행 안내').first().click();

  // 2. '질문 1개'가 표시된 '대기 인원 안내 방식' 항목을 누른다
  await page.getByText('대기 인원 안내 방식').first().click();

  // 3. '투표로 정하기' 버튼을 누른다
  await page.getByRole('button', { name: '투표로 정하기' }).click();

  // 4. 투표 제목과 보기 1, 보기 2를 입력한 뒤 '투표 올리기' 버튼을 누른다
  await page.getByLabel('투표 제목').fill('비 오는 날 대기 안내 방법');
  await page.getByLabel('보기 1').fill('실내 복도에서 번호표 배부');
  await page.getByLabel('보기 2').fill('모바일 호출로 변경');
  await page.getByRole('button', { name: '투표 올리기' }).click();

  // 5. 올라온 투표에서 '모바일 호출로 변경'을 고르고 '투표하기' 버튼을 누른다
  await page.getByRole('radio', { name: '모바일 호출로 변경' }).check();
  await page.getByRole('button', { name: '투표하기' }).click();

  // 6. '이 내용으로 결정' 버튼을 누른다
  await page.getByRole('button', { name: '이 내용으로 결정' }).click();

  // Expected: 해당 항목에 '결정 완료' 표시가 나타나고, 최종 결정된 '모바일 호출로 변경' 문구가 화면에 보인다
  await expect(page.getByText('결정 완료')).toBeVisible();
  await expect(page.getByText('모바일 호출로 변경')).toBeVisible();
});
