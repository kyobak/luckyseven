# luckyseven

SUMTECH 2026 루프톤 팀 프로젝트예요. 문제정의는 [docs/problem.yaml](docs/problem.yaml), 사용자 흐름은 [docs/scenarios.yaml](docs/scenarios.yaml)에 있어요(2단계에서 작성).

## 설치·실행

기술 스택이 정해지면 채워요(3단계).

```bash
docker compose up --build
```

## 환경변수

| 이름 | 용도 | 설정 위치 |
| --- | --- | --- |
| `RELEASE_ID` | 배포된 버전(commit) 표시, `/__health` 응답에 사용 | 배포 환경 |
| `AI_GATEWAY_API_KEY` | 서비스 AI 기능용 키(필요할 때만) | 로컬 `.env`, 배포 환경, GitHub Secrets |

## 구현 설계

2단계 이후에 채워요.
