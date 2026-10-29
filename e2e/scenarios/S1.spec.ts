import { test, expect } from '@playwright/test';

test('S1: 명세를 올리고 직군별 쉬운 설명과 순서도 만들기', async ({ page }) => {
  await page.goto('/');

  // 1. 첫 화면에서 '새 명세 올리기' 버튼을 누른다
  await page.getByRole('button', { name: '새 명세 올리기' }).click();

  // 2. 제목 입력칸에 '보스 레이드 난이도 및 보상 명세'를 입력한다
  await page.getByLabel('제목').fill('보스 레이드 난이도 및 보상 명세');

  // 3. 내용 입력칸에 입장 조건과 난이도 단계별 보스 설정을 입력한다
  await page
    .getByLabel('내용')
    .fill('입장 조건: 캐릭터 레벨 30 이상, 파티 4인.\n난이도 단계: 노멀과 하드가 있으며, 하드에서는 보스 체력과 공격 패턴이 강화됩니다.');

  // 4. 설명 대상에서 '프론트엔드용 쉬운 설명'과 '한눈에 보는 순서도'를 고른다
  await page.getByRole('checkbox', { name: '프론트엔드용 쉬운 설명' }).check();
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
