import { test, expect } from '@playwright/test';

test('S4: 질문이 모인 부분을 확인하고 설명을 고쳐서 다시 공유하기', async ({ page }) => {
  await page.goto('/');

  // 1. 목록에서 '가을 팝업 부스 운영 기획 및 진행 안내'를 누르고 상단의 '질문 모음 보기' 탭을 누른다
  await page.getByText('가을 팝업 부스 운영 기획 및 진행 안내').first().click();
  await page.getByRole('tab', { name: '질문 모음 보기' }).click();

  // 2. 질문이 모인 '대기 인원 안내 방식' 카드에서 '내용 고치기' 버튼을 누른다
  await page.getByRole('button', { name: '내용 고치기' }).first().click();

  // 3. 수정 입력칸에 고친 설명을 입력한다
  await page
    .getByLabel('수정 내용')
    .fill('대기 인원이 20명을 넘거나 비가 오면 모바일 호출로 안내합니다.');

  // 4. '고친 내용 반영하기' 버튼을 누른다
  await page.getByRole('button', { name: '고친 내용 반영하기' }).click();

  // Expected: 화면 상단에 '수정 완료' 표시가 나타나고, 바뀐 설명 문구가 화면에 보인다
  await expect(page.getByText('수정 완료')).toBeVisible();
  await expect(
    page.getByText('대기 인원이 20명을 넘거나 비가 오면 모바일 호출로 안내합니다.')
  ).toBeVisible();
});
