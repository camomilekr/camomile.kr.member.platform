# 회원 플랫폼 작업 지침

이 프로젝트는 Frontend 개발 실습과 포트폴리오 제작을 위한 회원 플랫폼입니다. Backend는 인증·권한·세션·회원 관리와 실패 상황을 실제 API로 연습할 수 있도록 지원합니다.

- 사용자에게는 한국어 존댓말로 답변합니다. 확인한 사실과 미검증 항목을 구분합니다.
- PR 본문과 코멘트는 반드시 한글로 작성합니다.
- 프로젝트 소유자가 Frontend와 Electron을 담당합니다. 별도 요청이 없으면 `apps/fe`와 `apps/electron`을 수정하지 않습니다.
- 작업 전 현재 브랜치와 변경사항을 확인하고 [루트 README](README.md), [Backend README](apps/be/README.md), 관련 구현과 테스트를 대조합니다. 문서와 동작이 다르면 먼저 보고합니다.
- 기존 NestJS 모듈과 인프라를 재사용합니다. 정상 흐름과 주요 실패·동시성 처리를 우선하고 불필요한 추상화, 외부 라이브러리, 큐, 복구 워커를 추가하지 않습니다.
- 공유 DB·Redis를 임의로 초기화하거나 공유 환경에 마이그레이션을 실행하지 않습니다. 운영 Secret을 변경하지 않습니다. 실제 이메일 발송은 별도 승인을 받습니다.

## 저장소 구조와 기술 스택

pnpm 워크스페이스입니다. 루트 `package.json` 기준 Node.js `>=24.14.0 <25`, pnpm `12.23.0`, TypeScript `5.9.3`을 사용합니다. 의존성은 각 패키지의 `package.json`과 루트 `pnpm-lock.yaml`을 확인합니다. ESLint와 Prettier 설정은 루트에서 관리합니다.

| 경로                       | 역할과 주요 기술                                                                                                                            |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/be/`                 | NestJS 11, Express, TypeORM 0.3, PostgreSQL(Supabase), Redis, Argon2id, JWT, Brevo HTTP API, Pino                                           |
| `apps/fe/`                 | React 19, Vite 8, Tailwind CSS 4. React Router, TanStack Query, Zustand, shadcn 관련 패키지는 FE 의존성으로 등록되어 있습니다.              |
| `apps/electron/`           | Electron 45의 Main·Preload입니다. 개발 중에는 기존 Vite 화면을 Renderer로 사용합니다. 격리와 sandbox를 유지하고 Node 통합은 비활성화합니다. |
| `packages/`                | 공유 패키지용 위치입니다. 현재 구현된 공용 패키지는 없습니다.                                                                               |
| `infra/compose.redis.yaml` | 로컬 개발용 Redis 8.4를 루프백 포트 6379에 제공합니다.                                                                                      |
| `apps/be/test/`            | Jest·Supertest E2E, PGlite 테스트 DB, 실제 HTTP·종료 검증 스크립트와 보고서입니다. 단위 테스트는 `apps/be/src/**/*.spec.ts`에 둡니다.       |

### Backend 코드 위치

`apps/be/src/main.ts`에서 앱을 시작하고 `app.module.ts`에서 모듈과 전역 예외 필터를 연결합니다. Controller는 HTTP 입력·응답을, Service는 업무 규칙과 트랜잭션을, Repository는 저장소 접근을 담당합니다. Module에서 의존성을 연결합니다.

| `apps/be/src/` 하위 경로        | 책임                                                                                             |
| ------------------------------- | ------------------------------------------------------------------------------------------------ |
| `auth/`                         | `/api/auth`의 가입·활성화·로그인·me·refresh·logout·비밀번호 찾기, CSRF 검사, JWT와 비밀번호 처리 |
| `dashboard/`                    | ACTIVE MEMBER·ADMIN용 `/api/dashboard` 조회 5개, 서울 기준 집계와 최근 회원 목록                 |
| `user/`                         | `/api/users`의 목록·단건 조회·수정·탈퇴, User 엔티티와 공개 프로필 변환                          |
| `ops/`                          | 운영자 전용 ApiKey Guard와 관리자 생성·승급                                                      |
| `session/`                      | 서명 쿠키, 사용자당 단일 세션, Redis 연결·원자 연산, IP 요청 제한과 회원별 로그인 잠금           |
| `verification/`                 | 두 목적의 인증번호 발급·검증·폐기, `/api/verification/resend`, 재설정 권한과 메일 템플릿         |
| `mail/`                         | `MailService`를 통한 Brevo 이메일 발송                                                           |
| `common/`, `database/`          | 공통 입력 검증·정규화·응답 필터·기본 엔티티, TypeORM 설정과 `database/migrations/`               |
| `config/`, `logger/`, `health/` | 환경변수와 정책 검증, 로그 마스킹, `/health/live`와 `/health/ready`                              |

`AuthModule`과 `UserModule`은 `IdentityModule`과 `VerificationModule`을 공유합니다. 공통 인증은 `IdentityModule`, 회원 저장소는 `UserDataModule`을 통해 사용해 순환 의존성을 피합니다.

## 주요 설계 결정

- **1~2차** — 비밀번호는 Argon2id로 저장합니다. 엔티티에서 공개 필드만 선택하고, 화면이 메시지 문자열에 의존하지 않도록 HTTP 상태와 `error.code`를 구분합니다.
- **3~4차** — JWT가 남아 있어도 세션 폐기와 최신 권한을 반영할 수 있도록 Redis 단일 세션과 DB 회원 상태를 함께 검증합니다. 브라우저 요청은 CORS·CSRF 검사와 Redis 요청 제한을 적용합니다.
- **5~6차** — 회원 활성화와 비밀번호 재설정은 인증번호 처리만 공유합니다. 두 목적의 권한을 분리해 비밀번호 재설정으로 회원이 활성화되거나 로그인되는 일을 막습니다.
- **7차** — `/api/ops/admins`의 생성·승급만 독립적인 운영자 키와 IP 한도를 사용합니다. 기본 비활성이며 FE·`VITE_*`에 키를 노출하지 않습니다. 신규 ADMIN은 ACTIVE로 생성하고 기존 ACTIVE MEMBER 승급은 행 잠금 중 대상 세션만 먼저 폐기한 뒤 커밋합니다. 기존 ADMIN은 변경하지 않습니다. [운영자 설정 및 Postman 09](apps/be/README.md#운영자-관리자-계정-관리)를 참고하세요.

## 회원 상태와 API 계약

`role`은 권한, `status`는 계정 이용 상태입니다. 탈퇴는 `deletedAt`으로만 표현합니다. 아래 로그인 결과는 비밀번호가 맞고 로그인 잠금이 없는 경우입니다.

| 회원 상태 | 로그인 결과                                                               | 조회할 수 있는 요청자 | 비밀번호 찾기               |
| --------- | ------------------------------------------------------------------------- | --------------------- | --------------------------- |
| `CREATED` | 200 `EMAIL_VERIFICATION_REQUIRED`, 세션·쿠키·JWT 미발급                   | ADMIN                 | 허용, 재설정 후에도 CREATED |
| `ACTIVE`  | 200 `AUTHENTICATED`, 공개 프로필·Access Token·만료 시각 및 세션 쿠키 발급 | MEMBER·ADMIN          | 허용                        |
| `PAUSED`  | 403 `ACCOUNT_PAUSED`, 기존 인증과 갱신도 거부                             | ADMIN                 | 불가, 상태 비공개           |

- 이메일 `loginId`는 `normalizeLoginId`로 앞뒤 공백을 제거하고 전체를 소문자로 바꿉니다. 저장·중복 확인·조회·인증·메일·요청 제한에 같은 값을 사용합니다. 점과 `+alias`는 유지합니다.
- 공개 가입은 MEMBER·CREATED 전용이며 `status` 입력을 거부합니다. 상태 컬럼을 추가한 마이그레이션은 기존 회원도 CREATED로 설정합니다. 미탈퇴 계정의 중복 가입은 미인증·정지 상태도 409입니다. 탈퇴한 이메일로는 신규 MEMBER·CREATED 계정으로 재가입할 수 있습니다. 비밀번호를 덮어쓰거나 가입 API에서 재발송하지 않습니다.
- 가입은 CREATED 로그인과 같은 응답을 반환합니다. 미인증 로그인은 유효한 인증 요청을 재사용합니다. 가입 자격 증명에 연결된 이메일 인증에 성공하면 요청을 소비하고 CREATED → ACTIVE 전환을 먼저 커밋합니다. 이후 자동 로그인 시도에는 일반 로그인과 같은 잠금 기준을 적용합니다.
- 인증된 ACTIVE 회원만 회원 API를 이용합니다. 목록·total·페이지네이션·단건에 같은 조회 범위를 적용합니다. 탈퇴 회원은 항상 제외하고 숨긴 단건은 404로 응답합니다.
- Dashboard는 ACTIVE MEMBER와 ADMIN이 모두 접근하며 영역별로 독립 조회합니다. 탈퇴 회원은 제외하고 두 역할과 세 상태를 포함합니다. 날짜는 Asia/Seoul, 개인 시각은 UTC로 반환합니다. 최근 로그인은 회원별 마지막 시각만 사용합니다.
- 수정·탈퇴는 MEMBER 본인 또는 ADMIN에게만 허용합니다. role·status 수정은 ADMIN 전용입니다. 관리자 상태 변경은 ACTIVE ↔ PAUSED로 제한하고 본인 정지는 금지합니다.
- 목록 항목·단건·수정·me는 `presentUserProfile`의 `userId`, `loginId`, `name`, `phone`, `role`, `status`, `createdAt`, `updatedAt`, `deletedAt`만 공개합니다. ADMIN이 타인을 수정할 때도 동일합니다.
- 성공은 `{ status: 200, data, error: null }`, 실패는 `{ status, data: null, error: { code, message } }`입니다. 로그인 결과는 평면 구조로 유지합니다. 최상위 `status`는 HTTP 상태, `data.status`는 회원 상태, `data.result`는 화면 분기 기준입니다.
- `ApiResponseFilter`와 도메인 오류 코드를 유지합니다. 입력 오류 400, 인증 실패 401, 권한 부족 403, 리소스 부재 404, 중복·상태 충돌 409, 요청 제한 429, 인증 저장소 장애 503을 구분합니다. 미가입·탈퇴·잠금 전 비밀번호 불일치 로그인은 동일한 401과 메시지를 반환합니다.

### 로그인 요청 제한과 계정 잠금

- `RateLimitService`는 CSRF 검사를 통과한 로그인 요청을 입력 검증 전부터 IP 기준으로 집계합니다. 기본 60초에 100회이며 101번째부터 429와 `Retry-After`를 반환합니다. 로그인 성공·비밀번호 변경·재설정으로 IP 집계를 지우지 않습니다.
- `LoginFailureService`는 삭제되지 않은 회원의 실제 비밀번호 불일치만 `member-platform:<NODE_ENV>:login-failure:<userId>`에 누적합니다. TTL 없이 Redis에만 저장합니다. 키가 없으면 0회이며 오류·미가입·잘못된 입력·이미 잠긴 계정은 증가시키지 않습니다. 이메일 인증번호의 예약·반환 방식은 별도로 유지합니다.
- `LOGIN_MAX_FAILED_ATTEMPTS`는 양의 정수로 기본 5입니다. 기준에 도달한 요청부터 403 `PASSWORD_LOCKED`입니다. 이는 회원 상태와 독립적이며 기존 세션을 폐기하지 않습니다. PAUSED의 올바른 비밀번호에는 403 `ACCOUNT_PAUSED`를 우선합니다. 정지·해제는 실패 횟수를 바꾸지 않습니다.
- Redis Lua에서 한도 확인과 증가를 함께 처리합니다. 잠금 전 정상 로그인은 ACTIVE의 세션 교체 또는 CREATED의 인증 재개 시 잠금을 다시 확인하고 횟수를 지웁니다. 이메일 활성화는 잠금 여부와 관계없이 실패 횟수를 유지합니다.
- `POST /api/auth/activate`에서 잠금이 확인되면 403 `PASSWORD_LOCKED`를 반환합니다. 이미 완료한 인증과 ACTIVE 전환은 유지합니다. 기존 세션과 `lastLoginAt`은 그대로 두고 새 세션·쿠키·JWT를 발급하지 않습니다. 화면은 비밀번호 재설정으로 안내합니다.
- 잠금 중에도 CREATED·ACTIVE는 비밀번호 찾기가 가능합니다. 본인·ADMIN의 비밀번호 변경, 재설정, 탈퇴는 DB 커밋 후 대상 회원 키만 삭제합니다. 프로필·권한 변경, 갱신·로그아웃은 횟수를 유지합니다. Redis 데이터 유실 시 잠금이 사라질 수 있고, 잠금 응답은 상태를 외부에 노출합니다.

## PostgreSQL과 비밀번호

- 새 TypeORM 엔티티는 [BaseEntity](apps/be/src/common/entities/base.entity.ts)를 상속합니다. `createdAt`·`updatedAt`·`deletedAt`은 각각 `created_at`·`updated_at`·`deleted_at`에 매핑하며 모두 `timestamp with time zone`입니다.
- 생성·수정 시각은 NOT NULL이며 생성 시 자동 기록합니다. TypeORM 저장·수정·soft delete 시 수정 시각을 갱신합니다. 직접 SQL로 수정할 때는 `updated_at = CURRENT_TIMESTAMP`를 명시합니다.
- `deletedAt`의 기본값은 NULL입니다. 도메인 삭제는 `softDelete` 또는 `softRemove`를 사용합니다. 일반 조회·인증·권한 확인은 삭제 행을 제외합니다. `withDeleted: true`는 중복 확인·관리·감사 등 목적이 명확한 경우에만 사용합니다.
- `loginId`는 varchar를 유지하고 `deleted_at IS NULL`인 미탈퇴 행에만 부분 UNIQUE 인덱스를 적용합니다. 탈퇴한 이메일로 재가입하면 새 userId의 MEMBER·CREATED 계정을 생성하며 이메일 인증이 필요합니다. 기존 탈퇴 행·사유를 보존하고 이전 권한·세션·재설정 권한을 복원하거나 임의 병합·삭제하지 않습니다.
- 자동 동기화는 비활성으로 유지합니다. 기존 마이그레이션 수정 없이 신규 파일에 up/down을 구현합니다. 새 엔티티의 공통 세 컬럼, 시각 갱신과 삭제 후 조회 제외를 검증합니다.
- 비밀번호는 HTTPS JSON 본문으로 원문을 받습니다. 가입·변경·재설정은 유니코드 코드 포인트 15~128자입니다. 공백·대소문자·유니코드를 보존합니다.
- 비동기 `argon2`의 Argon2id hash·verify와 자동 Salt를 사용합니다. memoryCost 19456 KiB, timeCost 2, parallelism 1, hashLength 32로 생성한 PHC 문자열만 `users.password`에 저장합니다. 이전 형식은 지원하지 않습니다.
- Argon2id 연산은 트랜잭션과 행 잠금 밖에서 수행합니다. 잠금 후 로그인은 검증한 해시, 회원 수정은 현재 권한, 재설정은 상태와 발급 당시 자격 증명을 재확인합니다.

## 세션과 동시성

- PostgreSQL에는 회원 정보를 저장합니다. Redis의 `member-platform:<NODE_ENV>:` 아래에 세션(`active:`), 인증 요청·권한(`verification:`), 요청 제한(`rate:`)을 분리합니다. 실제 role 변경(운영자 승급·회원 수정)만 예외로 행 잠금 중 대상 세션을 먼저 폐기하고 DB 변경을 커밋합니다. 폐기 실패 시 기존 role을 유지하며, 폐기 후 DB 롤백 시 세션은 복원하지 않습니다. 그 외에는 DB 트랜잭션 안에서 Redis 데이터를 변경하지 않습니다.
- 이메일 인증 후 자동 로그인 또는 ACTIVE 로그인 성공 시 무작위 세션 ID를 발급합니다. 사용자당 활성 세션은 하나이며, 검증 시점의 세션과 일치할 때만 원자적으로 교체합니다. 쿠키 설정 직전에 활성 세션을 재확인하고 교체된 요청에는 쿠키를 보내지 않습니다. 만료는 최초 발급부터 30일로 고정합니다.
- 서명 쿠키 `member.sid`는 HttpOnly, SameSite=Lax, Path=/이며 production에서 Secure입니다. JWT와 Redis에는 세션 ID의 SHA-256 해시만 사용합니다. 원문 ID와 별도 Refresh Token을 본문에 포함하지 않습니다.
- `GET /api/auth/me`와 회원 API는 Bearer 전용입니다. JWT의 HS256 서명·issuer·audience·종류·만료, Redis의 회원·세션 연결·만료, DB의 활성 상태와 현재 권한을 검증합니다.
- `POST /api/auth/refresh`는 쿠키로 검증하고 Access Token과 만료 시각만 반환합니다. JWT는 최대 15분이며 세션 만료를 넘지 않습니다. 기존 JWT, 세션 ID와 만료는 유지합니다. 최종 인증 실패 시 해당 세션만 안전하게 폐기하고 401을 반환합니다. 429·일시 장애로 정상 세션을 지우지 않습니다.
- `PUT /api/auth/logout`은 쿠키로 멱등 처리합니다. 비밀번호 변경·재설정, 실제 role·상태 변경, 탈퇴 시 대상 세션을 폐기합니다. 해시 일치 여부를 확인해 이전 요청이 새 세션을 삭제하지 않도록 합니다. 일반 프로필 변경은 세션을 유지합니다.
- DB 커밋 후 Redis 폐기 실패는 민감정보 없이 기록하고 503과 부분 반영 가능성을 안내합니다. `passwordChangedAt`은 변경 시각 기록에만 사용합니다. 세션별 비교, `authVersion`, 분산 트랜잭션은 도입하지 않습니다.

## 이메일 인증과 비밀번호 찾기

- `ACCOUNT_ACTIVATION`과 `PASSWORD_RESET`을 분리합니다. 암호학적 난수로 요청 ID와 6자리 숫자 문자열을 생성합니다. Redis에는 번호의 HMAC과 발급 당시 자격 증명에 대한 HMAC을 저장합니다. 이메일에 요청 ID를 넣지 않습니다.
- 기본 유효기간 1시간, 재발송 대기 60초, 요청별 오답 5회입니다. 서버에 저장된 유효 요청만 재발송하고 수신자·목적 변경을 허용하지 않습니다. Redis Lua로 요청 교체와 일회성 소비를 원자적으로 처리합니다.
- 검증 전 누적 실패 횟수를 예약합니다. 마지막 오답을 포함해 실제 불일치만 집계합니다. 성공·만료·교체·선행 소비·내부 오류 시 가능한 범위에서 해당 요청의 예약만 반환합니다. 재발송으로 누적 한도를 초기화하지 않습니다.
- 오답 1~4회는 `INVALID_VERIFICATION_CODE`, 5회째·만료·교체·소비는 `VERIFICATION_EXPIRED`입니다. 만료 시 활성화는 로그인, 재설정은 forgot부터 재개합니다. 활성화 메일 실패 시 해당 요청만 폐기하고 503을 반환합니다. 생성된 회원은 로그인으로 복구합니다.

비밀번호 찾기는 `/api/auth/password` 아래 세 POST 요청으로 처리합니다. 어느 단계에서도 로그인 세션·JWT를 발급하지 않습니다.

1. `forgot`은 가입 여부·상태와 관계없이 동일한 응답 형식·기한·제한을 적용합니다. CREATED·ACTIVE에만 비동기로 발송합니다. 미가입·탈퇴·정지 주소의 요청으로는 권한을 발급할 수 없습니다.
2. `verify`는 재설정 번호 소비와 회원별 권한 교체를 함께 처리합니다. `resetToken`은 32바이트 난수이며 Redis에는 토큰 해시와 권한 정보만 보관합니다. 기본 10분·1회용으로 일반 API에 사용할 수 없습니다.
3. `reset`은 토큰에 연결된 회원만 변경하며 상태를 유지합니다. 만료·교체·재사용은 400 `INVALID_RESET_TOKEN`입니다. 권한 소비 후 DB 저장 실패 시 forgot부터 다시 진행합니다. 성공 후 새 비밀번호로 로그인합니다.

본인·ADMIN의 비밀번호 변경, 재설정, 정지·탈퇴 시 기존 세션과 두 목적의 요청 및 재설정 권한을 폐기합니다. 비밀번호를 변경하거나 재설정하면 커밋 후 대상 회원에게 변경 시각을 알립니다. 비동기 발송 실패는 내부에 기록하며 API 결과를 바꾸지 않습니다.

## 환경 설정과 운영

- `apps/be/src/config/`의 기존 검증 방식을 사용합니다. 개발·테스트·운영은 각각 `.env.dev`, `.env.test`, `.env.production`을 사용합니다. 실제 설정값은 커밋하지 않습니다.
- `JWT_SECRET`, `SESSION_SECRET`, `VERIFICATION_SECRET`은 각각 독립적인 32바이트 이상 비밀값을 사용합니다. production에서는 인증 설정, `APP_ORIGIN`, `BREVO_API_KEY`, `MAIL_FROM_EMAIL`, `MAIL_FROM_NAME`이 누락되거나 잘못되면 기동에 실패해야 합니다.
- 브라우저는 `/api` 상대경로를 사용하고 프록시는 경로와 Origin을 보존합니다. CORS는 기본 비활성이며 `CORS_ALLOWED_ORIGINS`만 허용합니다. `APP_ORIGIN`은 브라우저의 외부 Origin입니다.
- 가입·로그인·활성화·재발송·비밀번호 찾기·갱신·로그아웃은 APP_ORIGIN 또는 CORS 허용 Origin을 확인합니다. Origin 누락·null·불일치 또는 본문이 있는 요청의 잘못된 Content-Type은 403입니다. 본문은 JSON이며 갱신·로그아웃은 본문 없이 호출합니다.
- IP는 `TRUST_PROXY_HOPS`를 적용한 Express `req.ip`를 사용합니다. Host·전달 헤더를 직접 신뢰하지 않습니다. [요청 제한 정책](apps/be/src/config/rate-policy.ts)에 따라 Redis에서 원문 식별자 없이 원자적으로 집계합니다. 초과 시 429와 `Retry-After`(초), 저장소 장애 시 503을 반환합니다.
- 비밀번호·해시·인증번호·인증 요청 ID·토큰·쿠키·비밀값·예외 원문을 로그와 검증 보고서에 노출하지 않습니다. Pino 마스킹과 HTTP 본문 로그 테스트를 유지합니다.
- SIGINT·SIGTERM 종료 훅을 유지합니다. 종료 중 readiness를 내리고 진행 중인 HTTP 요청이 완료된 뒤 DB 연결을 닫습니다. 비동기 메일 발송도 정상 종료 시 완료를 기다립니다.

## 개발과 검증

루트에서 실행합니다. Backend 기본 포트는 3000, Vite는 `127.0.0.1:5173`입니다. `pnpm dev:be`는 Backend만, `pnpm dev`는 FE와 BE를 실행합니다.

| 확인 항목           | 명령                                                                                             |
| ------------------- | ------------------------------------------------------------------------------------------------ |
| 타입·린트·포맷      | `pnpm typecheck`, `pnpm lint`, `pnpm format:check`                                               |
| Backend 빌드        | `pnpm build:be`                                                                                  |
| 단위 테스트         | `pnpm --filter @member-platform/be test --runInBand`                                             |
| E2E                 | `pnpm --filter @member-platform/be test:e2e --runInBand`                                         |
| 실제 HTTP·종료 검증 | `pnpm --filter @member-platform/be test:live`, `pnpm --filter @member-platform/be test:shutdown` |

- 변경 범위에 맞게 검증합니다. 실제 Redis E2E에는 전용 `AUTH_TEST_REDIS_URL`과 `SESSION_TEST_REDIS_URL`을 설정합니다. 기본 E2E와 실제 저장소 검증 결과, 건너뛴 항목을 구분해 보고합니다.
- 실제 HTTP·종료 검증은 격리된 PostgreSQL과 Redis를 사용합니다. `test:live` 전 빌드와 전용 DB 마이그레이션 적용 상태를 확인합니다. 테스트별 제한 키를 격리하고 해당 실행이 생성한 고유 픽스처만 물리 삭제합니다. 종료 후 잔여 데이터와 연결을 확인합니다.
- 자동 테스트와 HTTP 검증에서 `MailService`를 대체합니다. 운영 인증을 우회하는 API나 고정 번호를 추가하지 않습니다.
- API 변경 시 [FE 연동 문서](apps/be/docs/frontend-integration.md), 두 README, 환경변수 예제, [Postman 컬렉션](apps/be/postman/user-api.postman_collection.json), [HTTP 검증 스크립트](apps/be/test/verify-user-live.cjs)와 회귀 테스트를 함께 갱신합니다.
- Postman 변수는 성공 상태와 유효한 `data`를 확인한 뒤 갱신합니다. 활성화가 403 `PASSWORD_LOCKED`이면 소비된 활성화 요청 정보만 지웁니다. 오류의 `data: null`을 처리하고 재발송 429에는 기존 정보를 유지합니다. 성공한 재발송에서만 새 ID·기한으로 교체하고 입력 번호를 지웁니다.
- Postman 08의 새 forgot 성공 시 이전 재설정 권한과 입력 번호를 지웁니다. 진행 중인 계정이 달라지면 후속 요청을 건너뛰고 reset 성공 시 임시 변수를 정리합니다.
