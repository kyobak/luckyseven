import { defineConfig } from "@playwright/test"
import { E2E_BASE_URL } from "./env"

/**
 * 로컬·CI용 설정이다. 주최 측 실행은 이 파일을 쓰지 않고 같은 화면 크기·언어·시간대의 자체 설정으로 돈다.
 * docs/scenarios.yaml의 platform이 desktop이므로 desktop project만 둔다.
 */
export default defineConfig({
  testDir: "./scenarios",
  testMatch: /[\\/]S[1-9]\d*\.spec\.ts$/,
  workers: 1,
  retries: 0,
  // 주최 측 실행은 테스트마다 90초 제한이 있어 같게 둔다. AI 응답 대기는 spec에서 75초까지만 기다린다.
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: E2E_BASE_URL,
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    serviceWorkers: "block",
    trace: "retain-on-failure",
  },
  projects: [{ name: "desktop", use: { viewport: { width: 1440, height: 900 } } }],
})
