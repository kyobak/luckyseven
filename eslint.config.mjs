import { dirname } from "node:path"
import { fileURLToPath } from "node:url"
import { FlatCompat } from "@eslint/eslintrc"

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) })

// Next.js 권장 규칙(React·접근성·Core Web Vitals)과 TypeScript 규칙을 쓴다. e2e는 따로 설치하는 패키지라 뺀다.
const config = [
  { ignores: ["node_modules/**", ".next/**", "e2e/**", "next-env.d.ts"] },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    // 서버 동작은 useActionState 형식에 맞춰 쓰지 않는 첫 인자(_prev)를 받는다.
    rules: { "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_" }] },
  },
]

export default config
