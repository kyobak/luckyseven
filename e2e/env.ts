/**
 * 주최 측 실행·CI·로컬이 같은 이름으로 넘기는 값. 기본값은 docker-compose.yml의 시드 계정과 같아야 한다.
 * 모든 흐름(docs/scenarios.yaml의 account: 팀원)은 이 계정으로 먼저 로그인한다.
 * 주최 측 실행은 docker-compose.yml의 SEED_USER_EMAIL·SEED_USER_PASSWORD(역할 '팀원')를 E2E_USER_EMAIL·E2E_USER_PASSWORD로 넘긴다.
 * 역할 '팀장'은 주최 측 실행이 넘기지 않으므로 아래 기본값으로 로그인한다. compose의 SEED_LEADER_* 값과 같게 둔다.
 */
export const E2E_BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000"
export const E2E_USER_EMAIL = process.env.E2E_USER_EMAIL ?? "member@example.com"
export const E2E_USER_PASSWORD = process.env.E2E_USER_PASSWORD ?? "loopthon-2026"
export const E2E_LEADER_EMAIL = process.env.E2E_LEADER_EMAIL ?? "leader@example.com"
export const E2E_LEADER_PASSWORD = process.env.E2E_LEADER_PASSWORD ?? "loopthon-2026"
