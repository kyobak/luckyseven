import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

// 화면 없이 돌릴 수 있는 핵심 로직 단위 테스트. 흐름 E2E는 e2e/에서 따로 돈다.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./", import.meta.url)) } },
  test: { include: ["tests/**/*.test.ts"], environment: "node" },
})
