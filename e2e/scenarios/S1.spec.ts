import { test, expect } from '@playwright/test';

test('S1: 새로운 기획 내용을 올리고 눈높이 쉬운 설명 만들기', async ({ page }) => {
  await page.goto('/');

  // 1. 첫 화면에서 '새 설명 만들기' 버튼을 누른다
  await page.getByRole('button', { name: '새 설명 만들기' }).click();

  // 2. 제목 입력칸에 '가을 팝업 부스 운영 기획 및 진행 안내'를 입력한다
  await page.getByLabel('제목').fill('가을 팝업 부스 운영 기획 및 진행 안내');

  // 3. 내용 입력칸에 부스 운영 시간과 대기 인원 안내 방법을 입력한다
  await page
    .getByLabel('내용')
    .fill('오전 10시부터 현장 예약을 받으며, 대기 인원이 20명을 넘으면 번호표 안내로 전환합니다.');

  // 4. 설명 방식 선택에서 '처음 보는 사람용 쉬운 설명'과 '한눈에 보는 순서도'를 고른다
  await page.getByRole('checkbox', { name: '처음 보는 사람용 쉬운 설명' }).check();
  await page.getByRole('checkbox', { name: '한눈에 보는 순서도' }).check();

  // 5. '쉬운 설명 만들기' 버튼을 누른다
  await page.getByRole('button', { name: '쉬운 설명 만들기' }).click();

  // 6. 만들어진 쉬운 설명과 순서도를 확인한 뒤 '공유하기' 버튼을 누른다
  await page.getByRole('button', { name: '공유하기' }).click();

  // Expected: 화면 상단에 '공유 중' 표시가 나타나고, '쉬운 설명' 탭과 '한눈에 보는 순서도' 영역이 화면에 보인다
  await expect(page.getByText('공유 중')).toBeVisible();
  await expect(page.getByRole('tab', { name: '쉬운 설명' })).toBeVisible();
  await expect(page.getByText('한눈에 보는 순서도')).toBeVisible();
});
