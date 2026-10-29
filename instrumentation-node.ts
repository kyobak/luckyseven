import { ensureReady } from "./lib/db"

await ensureReady().catch((err) => console.error("DB 준비 실패", err))
