# PR #15 v2.1 인증 수정 및 통합 검증

> #14 병합 전의 검증 기록입니다. 현재는 실제 PostgreSQL 사용 시 명시적 활성화와 실행별 격리 검증이 필요합니다. 아래 과거 명령 대신 [Backend README의 실행 절차](../../README.md#redis-세션-관리)를 사용하세요.

검증일: 2026-12-16 (Asia/Seoul). 기준 명세: Product Designer의 `PR15-spec-v2.1.md` 전체 및 `PR14-spec-v1.md`의 14-01/02/08.

## 기준과 변경 범위

- 시작 #15: `81096162b51ecd1857b329c54180466199a6c335`, 기존 브랜치 `camomilekr/dashboard-api`, 시작 시 사용자 변경 없음.
- 착수 시 안내된 main `0a9d783158be21e7e156b372163745dac551b5e1`에서 원격이 진전했습니다. 실제 통합 main은 `bd768ed3bf7243d7d42601467ff75f2a774d3eac` (#16 환경 예제 및 tsconfig)입니다.
- main 병합 커밋: `28f3298`. 환경 예제 3개의 충돌은 최신 main의 설명·값과 Dashboard의 기존 인증 사용 안내를 함께 보존했습니다. production REDIS_URL은 최신 main의 빈 값이 우선합니다. 기존 로컬 환경 파일은 읽거나 변경하지 않았습니다.
- 인증·회귀 소스 검증 커밋: `cb45809` (앞선 인증 수정 `a9e3f2b`, 통합 테스트 키 수정 `0740a2c` 포함). 이후 보고서 추가는 문서 변경입니다.
- #14는 OPEN이며 승인본 `8c175f2d8c47e4cb676e412920ee30734afa15c3` 그대로입니다. 실제 #15에는 OpsModule·운영자 API·#14 전체를 가져오지 않았습니다. 필요한 공통 인증의 최초 세션 재검증 동작과 단위 회귀만 재사용했습니다.
- #14 의존성: 운영자 생성·승급이 필요한 15-01~08 인수는 승인본 #14와 별도 로컬 통합본에서 수행했습니다. #15 원격 브랜치 자체에서 운영자 기능을 사용할 수 있다는 의미가 아닙니다.

Dashboard SQL·통계·정렬·응답 DTO는 최초 #15와 바이트 단위로 동일합니다. 스키마·마이그레이션·의존성·FE·Electron 변경이 없습니다.

## 원인과 수정 전후

수정 전에는 JWT → 최초 Redis 검사 → DB 회원 조회 → ACTIVE/ADMIN 허용 순서였습니다. 최초 검사 이후 세션을 폐기하고 승급하면 DB에서 새 ADMIN을 읽은 이전 요청도 허용했습니다. 같은 회원 재로그인으로 세션을 교체한 경우에도 진행 중인 이전 요청이 통과했습니다.

수정 후에는 JWT → 최초 Redis 검사 → DB 회원 조회 1회 → ACTIVE 확인 → 최초 userId·sessionHash로 Redis 재검증 → ADMIN 확인 → Dashboard 데이터 조회 순서입니다. 공통 `IdentityService.authenticate`와 `DashboardGuard`가 `IdentityService.revalidate`를 공유합니다. 새 세션으로 최초 인증을 대체하지 않으며 재검증 실패 시 세션을 삭제하지 않습니다. 폐기·교체는 401, Redis 장애는 기존 503 SERVICE_UNAVAILABLE 계약입니다.

주요 파일:

- `src/auth/identity.service.ts`: #14와 호환되는 조회 후 원 세션 재검증과 공유 메서드.
- `src/dashboard/dashboard.guard.ts`: DB 조회 후 위 메서드 호출, 권한 정책·DB 조회 횟수 유지.
- `src/auth/identity.service.spec.ts`: #14 승인본의 현재·폐기·교체 세션 단위 회귀 3건 재사용.
- `test/dashboard-session.e2e-spec.ts`: G1~G7 및 조건부 임시 통합 인수 22건. 기본 #15 실행은 14건 실행·통합 전용 8건 제외.
- 루트 README, BE README, FE 연동 문서: 인증 순서 및 전용 DB 테스트 주의사항.

## 수정 전후 증거

동일 G 테스트를 제품 코드 수정 전에 실행했습니다. PGlite·세션 대역에서 11건 통과, G4 승급·G5 교체·G6 두 번째 Redis 검사 3건 실패였습니다. G4/G5는 401 대신 200, G6은 두 번째 검사가 없어 503 대신 200을 관찰했습니다. 이 시점의 통합 전용 테스트 4건은 이후 8건으로 보강됐습니다.

수정 후 G1~G7 14건은 PGlite·대역과 실제 PostgreSQL 17·Redis 8.4에서 각각 통과했습니다. 경합은 최초 identity 성공 신호 → actor DB 호출 직전 정지 → 변경·커밋 완료 → 재개 신호로 제어합니다. setTimeout·임의 sleep·실행 속도로 경합을 만들지 않습니다.

## G1~G7 근거

| ID  | 저장소 테스트와 관찰                                                                                                                                                                                                                         |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1  | 5개 경로 각각 ACTIVE ADMIN 200, 기존 공통 응답 유지. repository.actor 및 manager.findOne 각각 정확히 1회.                                                                                                                                    |
| G2  | 5개 경로 ACTIVE MEMBER 각각 403 FORBIDDEN.                                                                                                                                                                                                   |
| G3  | 5개 경로에서 만료 JWT 및 폐기 세션 각각 401 UNAUTHORIZED.                                                                                                                                                                                    |
| G4  | 최초 검사를 마친 MEMBER 요청을 DB 조회 전에 정지. #15 자체는 행 잠금 트랜잭션에서 세션 폐기·ADMIN 저장·커밋을 재현. 임시 통합본은 실제 PUT /api/ops/admins/:id로 승급. 재개 후 DB ADMIN을 읽은 것을 확인하면서 이전 요청 401, 새 로그인 200. |
| G5  | 최초 검사를 마친 ADMIN 요청 정지 후 실제 로그인 API로 세션 교체. 이전 요청 401, Redis의 새 세션 값 보존, 새 토큰 Dashboard 200 및 새 쿠키 refresh 200.                                                                                       |
| G6  | 실제 SessionRedisService.read의 최초 및 DB 조회 후 두 번째 호출에 각각 ServiceUnavailableException 주입. 두 요청 모두 503 SERVICE_UNAVAILABLE. 실제 네트워크 단절 실험과 구분.                                                               |
| G7  | 위 G2~G6 실패 요청마다 5개 데이터 메서드 spy 호출 0회. 권한 확인용 actor 조회와 분리. 공통 오류의 data:null 및 기존 code 확인, 통계·목록 미노출.                                                                                             |

## 임시 통합본 15-01~08 근거

`/tmp/pr15-integration`에서 #15와 승인본 #14만 로컬 병합했습니다. 실제 PR 브랜치로 통합 변경을 가져오지 않았습니다. 충돌은 두 모듈·필터 경로·문서·Postman·테스트·live 검증 블록을 모두 보존하도록 해결했습니다. 보고서는 현재 관찰과 기존 이력을 구분합니다.

| ID    | 검증 결과                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 15-01 | OpsModule·DashboardModule 함께 등록. 양쪽 정상 200, 인증 오류 401과 공통 ApiResponseFilter 형식 유지. #14 logger 실제 HTTP 회귀가 운영자 Authorization·쿼리 키·본문 평문 미기록 확인.                                                                                                                                                                                                                                         |
| 15-02 | POST ops로 C ACTIVE ADMIN 생성. 응답 토큰·Set-Cookie 없음, Redis 세션 없음, 일반 로그인 후 5개 200.                                                                                                                                                                                                                                                                                                                           |
| 15-03 | 운영자 생성 C와 탈퇴·CREATED·ACTIVE·PAUSED·서울 자정 직전/정각·동률 고정 SQL 픽스처로 5개 HTTP 응답 비교. 보고 시각만 2027-01-01 00:00 KST로 고정. summary 전체 4/ADMIN 2/오늘 가입 2/어제 1/월 2/오늘 로그인 2, 상태 1/2/1, 7일 건수 1,0,0,0,0,1,2. 최근 가입 ID 4,3,2,1·로그인 4,1,3, 탈퇴 ID 5 제외, 동률 ID 내림차순, 기존 공개 필드·UTC 시각 유지.                                                                       |
| 15-04 | A MEMBER 로그인 → 5개 각각 403 → 실제 운영자 승급 → 이전 토큰 5개 각각 401·refresh 401. B me·refresh 각각 200.                                                                                                                                                                                                                                                                                                                |
| 15-05 | A 새 로그인 → ADMIN으로 5개 각각 200.                                                                                                                                                                                                                                                                                                                                                                                         |
| 15-06 | 사례마다 beforeEach로 전용 DB·해당 세션을 초기화. 각 초기 상태에 운영자 승급 A와 운영자 생성 C, ADMIN 정확히 2명. C가 A 강등하는 사례, A가 C 강등하는 사례 각각 회원 수정 API 200. 각 대상의 이전 토큰 5개 401·refresh 401, MEMBER 재로그인 후 5개 403, 나머지 관리자 200.                                                                                                                                                    |
| 15-07 | 14-01 폐기 예외 503·별도 DB 조회 MEMBER·승급 성공 로그 0. 14-02 수동 DB 수정 없이 재시도 200·DB ADMIN·이전 토큰/refresh 거부. 트랜잭션 완료를 관찰하는 대역으로 성공 로그가 커밋 뒤 1회인지 확인. 14-08 회원 목록·타인 단건 각각 최초 세션 검사 후 DB 조회 전에 정지하고 실제 승급 후 재개하여 401·data:null. 기존 1~7차 E2E 전체와 단위 테스트 통과. live에서도 두 진행 중 조회·폐기 실패 재시도·지연 로그인·동시 승급 검증. |
| 15-08 | 두 브랜치 및 최신 main과 환경 예제 3개 모든 key/value 대조. production REDIS_URL은 최신 main의 빈 값, OPS 키도 빈 예제. Postman JSON 로드 후 기존 01~08·#14 09·#15 10 폴더를 원본과 객체 단위 비교, root script·양쪽 변수 보존, 총 95개 요청. README 2개·FE 문서의 양쪽 추가 줄 보존(개수 안내만 95로 통합), 기존 테스트 파일·테스트명 보존, main tsconfig 일치. 실제 Postman 스크립트 VM 회귀와 로그 회귀 23건도 통과.       |

## 명령과 결과

실제 연결 주소는 새로 만든 루프백 전용 컨테이너였습니다. 기존 개발/공유 DB·Redis에는 접속하지 않았습니다. 예외는 프로세스 내부에서 주입하고 복구했습니다. 모든 이메일은 MailService 대역입니다.

| 범위                    | 명령                                                                                                                                                                                                     | 결과                                                                |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| #15                     | `pnpm typecheck`                                                                                                                                                                                         | 전체 앱 통과                                                        |
| #15                     | `pnpm lint`                                                                                                                                                                                              | 전체 앱·루트 통과                                                   |
| #15                     | `pnpm format:check`                                                                                                                                                                                      | 통과                                                                |
| #15                     | `pnpm build:be`                                                                                                                                                                                          | 통과                                                                |
| #15 단위                | `pnpm --filter @member-platform/be test --runInBand`                                                                                                                                                     | 11 suite, 99건 통과                                                 |
| #15 기본 E2E            | `pnpm --filter @member-platform/be test:e2e --runInBand`                                                                                                                                                 | 14 suite, 181건 통과, 11건 제외(실제 Redis 전용 3·통합 전용 8)      |
| #15 실제 Redis E2E      | `AUTH_TEST_REDIS_URL=... SESSION_TEST_REDIS_URL=... pnpm --filter @member-platform/be test:e2e --runInBand`                                                                                              | 14 suite, 184건 통과, 통합 전용 8건 제외. DB는 PGlite.              |
| #15 G 실제 DB·Redis     | `PR15_TEST_DATABASE_URL=... AUTH_TEST_REDIS_URL=... pnpm --filter @member-platform/be test:e2e --runInBand dashboard-session`                                                                            | 14건 통과, 통합 전용 8건 제외                                       |
| #15 live                | 격리 환경변수 주입 후 `NODE_ENV=development node test/verify-user-live.cjs`                                                                                                                              | 실제 PostgreSQL·Redis·Nest HTTP 140/140, 생성 회원 4개 정리·잔여 0  |
| #15 종료                | 같은 격리 환경의 `node test/verify-db-shutdown.cjs`                                                                                                                                                      | SIGINT·SIGTERM 모두 진행 HTTP 완료 → DB 연결 0 → 종료               |
| 임시 통합 단위          | `node node_modules/jest/bin/jest.js --runInBand`                                                                                                                                                         | 100건 통과                                                          |
| 임시 통합 기존 E2E      | 실제 Redis 변수 및 `NODE_OPTIONS=--experimental-vm-modules node node_modules/jest/bin/jest.js --config test/jest-e2e.json --runInBand --testPathIgnorePatterns dashboard-session`                        | 13 suite, 180건 모두 통과, DB PGlite                                |
| 임시 통합 인수          | `PR15_WITH_OPS=1 PR15_TEST_DATABASE_URL=... AUTH_TEST_REDIS_URL=... NODE_OPTIONS=--experimental-vm-modules node node_modules/jest/bin/jest.js --config test/jest-e2e.json --runInBand dashboard-session` | 실제 PostgreSQL·Redis 22/22, G4 실제 운영자 승급 포함               |
| 임시 통합 Postman·로그  | 같은 Jest 명령의 경로 필터 `postman logger`                                                                                                                                                              | 3 suite, 23건 통과                                                  |
| 임시 통합 live          | `OPS_API_ENABLED=true`와 임시 난수 키·격리 환경 주입 후 `node test/verify-user-live.cjs`                                                                                                                 | 실제 PostgreSQL·Redis·Nest HTTP 146/146, 생성 회원 12개 정리·잔여 0 |
| 임시 통합 운영자 비활성 | 같은 live, OPS_API_ENABLED 생략                                                                                                                                                                          | 141/141, 운영자 비활성 404 포함. 활성 검증과 별도 결과.             |
| 임시 통합 도구          | `node node_modules/typescript/bin/tsc --noEmit --incremental false`, ESLint, Prettier, Nest build                                                                                                        | BE 타입·린트·포맷·빌드 통과                                         |

임시 통합본은 node_modules 심볼릭 링크 때문에 pnpm의 task state 안전 검사에 거부되어 동일 로컬 패키지의 node 진입점으로 실행했습니다. 최초 통합 테스트의 운영자 키가 64자리 hex가 아니어 9건 실패한 것은 테스트 구성 오류였으며 키를 난수 hex로 수정하고 22건을 재실행했습니다. 직접 지정한 .env 예제에 대한 Prettier 검사는 parser 미지원으로 실패했으며, .env를 명시하지 않는 저장소 표준 검사 및 지원 파일 검사로 통과했습니다. 제품 코드 수정 전의 의도된 3건 실패와 이 구성 오류를 제품 수정 후 통과 결과에 섞지 않습니다.

## 제약·증거·정리

- 기본 E2E의 DB는 PGlite 전송 어댑터입니다. 실제 PostgreSQL 동시 연결 근거는 별도 G/통합 인수/live 실행입니다.
- Redis 장애는 호출 예외 주입입니다. 실제 Redis 프로세스 중단·네트워크 분리, 운영/Supabase, 외부 Brevo 메일, 배포 환경은 미실행입니다.
- Postman 09·10은 JSON 구조와 실제 스크립트 VM 회귀로 검증했습니다. 이번 실행에서 Postman GUI/Newman 전체 폴더 실행은 하지 않았습니다. 최초 PR의 Newman 결과는 과거 이력입니다.
- 실제 PR에는 #14 기능이 없으므로 15-01~08의 운영자 통합을 실제 원격 #15 단독 결과로 주장하지 않습니다. #14 병합 뒤 실제 최신 main과 다시 대조해야 합니다.
- 원시 명령 결과·수정 전후 실패·통합 대조 스크립트·정리 결과는 `/tmp/pr15-evidence/`에 보관합니다. 응답의 비밀번호·토큰·쿠키·인증번호·실제 비밀값은 저장하지 않습니다. 기존 `user-live.latest.json`은 원래 이력으로 복원했고 이번 live 결과는 별도 증거 디렉터리에 보관했습니다.
- 실행 후 users 전체 0, Redis DB 0·1의 잔여 키 0을 확인하고 테스트 컨테이너·볼륨·임시 worktree를 정리합니다. 로컬 통합 해결 패치는 증거 디렉터리에 남깁니다.
- #14 브랜치·PR, 대상 브랜치, 승인 요청은 변경하지 않습니다. 강제 push·새 PR·직접/자동 병합은 하지 않습니다. Reviewer 재검토 요청과 Product Designer 회신은 코디네이터 담당입니다.
