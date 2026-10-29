import crypto from "node:crypto"

// 헷갈리는 글자(0/O, 1/I)를 빼고 팀원이 받아 적기 쉬운 초대 코드를 만든다.
export function makeInviteCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
  const bytes = crypto.randomBytes(8)
  const code = Array.from(bytes, (b) => chars[b % chars.length]).join("")
  return `${code.slice(0, 4)}-${code.slice(4)}`
}
