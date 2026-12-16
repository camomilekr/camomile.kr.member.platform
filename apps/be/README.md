# Backend

NestJS CLI 기본 Module / Controller / Service 구조를 유지한 실행 환경입니다.
`GET /`는 기본 `Hello World!`를 반환합니다.

프로젝트 루트에서 `pnpm install` 후 이 디렉터리에서 실행합니다.

```bash
pnpm dev
pnpm build
pnpm start:prod
pnpm lint
pnpm typecheck
pnpm test --runInBand
pnpm test:e2e --runInBand
```

기본 포트는 3000이며 `PORT` 환경 변수로 변경할 수 있습니다.
전체 프로젝트 구조, 설치 버전과 검증 결과는 [루트 README](../../README.md)를 참고하세요.

## 로깅

`src/logger/logger.module.ts`에서 Pino 로거를 구성하며 NestJS 내부 로그도
같은 로거를 사용합니다. 로그는 표준 출력에 다음 형식으로 기록됩니다.

```text
[2026-12-15 14:30:05:007] INFO : request completed : {"reqId":1,"res":{"statusCode":200,"body":"Hello World!"},"responseTime":3}
```

시간은 서버의 로컬 시간이며 마지막 세 자리는 밀리초입니다. 시간은 청록색,
레벨은 TRACE 회색·DEBUG 파란색·INFO 초록색·WARN 노란색·ERROR 빨간색·FATAL 자홍색으로 표시합니다.
`message` 뒤에는 요청·응답, 에러, NestJS context 등 부가 필드를 한 줄 JSON으로 출력하며,
부가 필드가 없으면 `{}`로 표시합니다. `NO_COLOR=1`을 설정하면 색상을 끌 수 있습니다.

`LOG_LEVEL` 환경 변수로 최소 출력 레벨을 지정할 수 있습니다(기본값: `info`).
로거는 ConfigService를 통해 환경 파일 로딩 후 초기화되므로 `.env.dev`·`.env.production`의 `LOG_LEVEL`도 적용됩니다.

```bash
LOG_LEVEL=debug pnpm dev
```

요청 완료 시 `req.body`, `res.body`, `reqId`, HTTP 상태 코드와 응답 시간을
하나의 로그에 기록합니다. JSON 응답은 객체로, 일반 문자열 응답은 문자열로
남으며 NestJS 예외 응답과 404 응답도 포함됩니다. 4xx는 `warn`, 5xx는
`error` 레벨입니다.

본문과 헤더의 `password`, `currentPassword`, `newPassword`,
`passwordConfirmation`, `token`, `accessToken`, `refreshToken`, `secret`,
`clientSecret`, `apiKey`, `authorization`, `cookie`, `set-cookie` 값은
`[Redacted]`로 치환합니다. 대소문자, 하이픈, 밑줄 차이를 무시하며 중첩 객체와
배열에도 적용됩니다. 실제 요청·응답 데이터는 변경하지 않습니다.
마스킹 필드는 `src/logger/logger.config.ts`의 `sensitiveKeys`에서 확장합니다.

요청 본문은 Express가 파싱한 JSON / URL-encoded 데이터를 기준으로 기록합니다.
응답 본문은 Express `send` / `json` 경로에서 수집하며, 스트림·파일 전송은
수집하지 않고 Buffer 본문은 생략 표시만 남깁니다. HEAD / 204 / 304 응답의
본문은 생략합니다. 본문 파서가 미들웨어 실행 전에 거부한 요청(잘못된 JSON 등)은
이 HTTP 로그에 포함되지 않습니다.

구성은 [nestjs-pino](https://github.com/iamolegga/nestjs-pino)와
[pino-http](https://github.com/pinojs/pino-http)의 요청 컨텍스트 및 직렬화 설정을
사용합니다.

## 환경 변수

NestJS 공식 `@nestjs/config` 패키지의 `ConfigModule`과 `ConfigService`를 사용합니다.
현재 NestJS 11 및 CommonJS 기반 Jest 설정과 호환되는 4.0.4를 설치했습니다.
`ConfigModule`은 AppModule에서 전역으로 등록되어 다른 모듈에서 `ConfigService`를 주입받을 수 있습니다.

환경별 설정 파일은 다음과 같이 선택합니다. `NODE_ENV`는 실행 명령에서 설정하므로 `.env` 파일 안에 넣지 않습니다.

| 명령어 (`apps/be` 기준)          | NODE_ENV         | 설정 파일                              |
| -------------------------------- | ---------------- | -------------------------------------- |
| `pnpm dev`, `pnpm start:dev`     | development      | `.env.dev`                             |
| `pnpm start`, `pnpm start:debug` | development      | `.env.dev`                             |
| `pnpm build`                     | production       | 빌드 프로세스에 `.env.production` 로드 |
| `pnpm start:prod`                | production       | `.env.production`                      |
| `pnpm test`, `pnpm test:e2e`     | test (Jest 설정) | `.env.test`가 있으면 사용              |

루트의 `pnpm dev:be`와 `pnpm build:be`도 위 BE 명령어를 실행합니다.
환경별 파일이 없다면 루트에서 복사합니다. 기존 파일이 있다면 덮어쓰지 마세요.

```bash
cp apps/be/.env.dev.example apps/be/.env.dev
cp apps/be/.env.production.example apps/be/.env.production
```

각 파일에서 환경에 맞는 값을 설정합니다.

```dotenv
PORT=3000
```

- 실행 시 우선순위는 **프로세스 환경 변수 → 해당 환경의 파일 → 기본값**입니다.
- 실행 경로는 BE 소스·빌드 디렉터리를 기준으로 하므로 현재 작업 디렉터리에 의존하지 않습니다.
- 기존 `.env`는 보존했지만 더 이상 자동으로 읽지 않습니다. 프로덕션에서 `.env.dev`로 fallback하지 않습니다.
- 환경 파일이 없어도 프로세스 환경 변수 또는 기본값으로 실행할 수 있습니다.
- `NODE_ENV`를 생략한 직접 실행은 development를 사용합니다. 프로덕션 직접 실행은 `NODE_ENV=production node apps/be/dist/main.js`로 실행하세요.
- 지원하는 `NODE_ENV`는 development, production, test입니다. 다른 값은 시작 시 오류로 처리됩니다.
- `PORT`는 기본 3000이며, 서버 시작 시 1~65535 범위의 정수인지 검증하고 숫자로 변환합니다.
- 실제 환경 파일은 Git에서 제외하고 `*.example`만 공유합니다.

프로덕션 빌드와 실행은 다음과 같습니다.

```bash
# 프로젝트 루트에서
pnpm build:be
pnpm --filter @member-platform/be start:prod
```

빌드는 Node의 `--env-file-if-exists`로 `.env.production`을 빌드 프로세스에 로드한 뒤 Nest CLI로 컴파일합니다.
NestJS 빌드는 환경 변수를 JavaScript에 포함하지 않습니다. `start:prod`가 실행 시점의 `.env.production`을 다시 읽고 검증합니다.
배포할 때는 `dist`와 함께 `apps/be/.env.production` 위치에 파일을 제공하거나 프로세스 환경 변수를 주입하세요.
개발 서버는 환경 파일 변경을 자동 반영하지 않을 수 있으므로 수정 후 재시작하세요.
스크립트의 `NODE_ENV=...` 문법은 현재 macOS/Linux 셸 기준입니다.

`main.ts`는 `ConfigService`를 통해 포트를 읽습니다.
다른 Provider에서도 같은 방식으로 주입받을 수 있습니다.

```ts
constructor(private readonly config: ConfigService) {}
```

환경 변수를 추가할 때 환경별 `.env.*.example`과 `src/config/environment.ts`의 타입·검증을 함께 갱신하세요.
DB 관련 환경 변수는 아래 설정을 사용합니다. 사용자 인증 설정은 아래 사용자 API 절을 참고하세요.

참고: [NestJS Configuration](https://docs.nestjs.com/v11/techniques/configuration)

## Supabase PostgreSQL / TypeORM

`DatabaseModule`에서 `TypeOrmModule.forRootAsync()`와 `ConfigService`로 연결합니다.
NestJS 11과 호환되는 `@nestjs/typeorm` 11.0.3, TypeORM 0.3.31, `pg` 8.23.1을 사용합니다.
Supabase REST API 또는 Auth SDK를 거치지 않고 PostgreSQL에 직접 접속합니다.

```dotenv
PORT=3000
DB_CONNECTION_STRING=postgresql://USER:PASSWORD@HOST:5432/postgres
DB_SSL=true
DB_SSL_CA_PATH=certs/supabase-root.crt
DB_POOL_SIZE=5
```

- Supabase 대시보드의 Connect 메뉴에서 환경에 맞는 접속 문자열을 사용하세요.
- URL 비밀번호에 특수문자가 있으면 **비밀번호 부분만** percent-encode 해야 합니다. 전체 URL을 인코딩하지 마세요.
- `DB_CONNECTION_STRING`이 유일한 접속 정보 원본입니다. 기존 `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER_NAME`, `DB_PASSWORD` 개별 값은 보존하지만 연결 설정에는 사용하지 않습니다.
- 환경 파일 또는 프로세스 환경 변수에 `DB_CONNECTION_STRING`이 없거나 잘못된 URL이면 서버 시작이 실패합니다.
- 프로덕션은 `.env.production`에 별도 접속 문자열을 설정하거나 환경 변수로 주입해야 합니다. 개발 접속 정보를 자동 복사하지 않습니다.
- 직접 연결은 IPv6가 필요할 수 있습니다. IPv4 환경에서는 대시보드의 Session pooler 접속 문자열을 확인하세요.
- 기본 연결 풀은 프로세스당 최대 5개이고 `DB_POOL_SIZE`로 1~100 범위에서 조정합니다. Pod 개수와 Supabase 연결 한도를 함께 고려하세요.
- 초기 연결 제한 시간은 5초이며 자동 재시도 없이 시작 오류를 표시합니다.
- 기본값은 TLS 및 서버 인증서 검증 활성화입니다. 인증서가 필요한 경우 `DB_SSL_CA_PATH`로 지정합니다. 상대 경로는 `apps/be` 기준입니다.
- TLS 설정은 `DB_SSL`, `DB_SSL_CA_PATH`에서 관리합니다. URL의 `sslmode`, `sslcert`, `sslkey`, `sslrootcert`는 제거하여 인증서 검증 설정을 덮어쓰지 못하게 합니다.
- `DB_SSL=false`는 TLS를 사용하지 않는 로컬 Postgres에만 사용하세요.

공개 CA 인증서는 `certs/supabase-root.crt`에 포함했습니다. 비밀키나 접속 정보는 포함하지 않습니다.
출처: [Supabase CA 다운로드](https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt).
SHA-256 fingerprint: `80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA`.
인증서가 갱신되면 Supabase 대시보드 Database Settings의 인증서를 확인해 교체하세요.

`synchronize`, `dropSchema`, `migrationsRun`, `installExtensions`는 모두 false입니다.
`User` 및 `UserRefreshSession` 엔티티와 초기 마이그레이션을 명시적으로 등록합니다.
스키마는 서버 시작 시 변경하지 않으며 아래 마이그레이션 명령으로 적용합니다.
기본 SQL 로깅은 비활성화했습니다. 애플리케이션 종료 시 TypeORM 연결 풀이 종료됩니다.

현재 Readiness는 애플리케이션 생명주기만 확인합니다. 시작 시 DB 연결 실패는 서버 기동을 막지만,
기동 후 DB 장애를 매 probe마다 검사하지는 않습니다.
일반 E2E 테스트는 DataSource를 대체하므로 실제 Supabase에 접속하지 않습니다.
테스트 성공과 실제 DB 접속 성공은 별도로 확인해야 합니다.

2026-12-15 개발 환경에서 인증서 검증을 유지한 TypeORM 연결과 `SELECT 1`을 확인했습니다.
NestJS 기동 후 Liveness·Readiness 모두 200을 반환했고, 종료 후 DataSource가 닫히는 것도 확인했습니다.
프로덕션 접속 정보는 검증하지 않았습니다.

참고: [Supabase 연결 안내](https://supabase.com/docs/guides/database/connecting-to-postgres),
[SSL 검증](https://supabase.com/docs/guides/platform/ssl-enforcement),
[NestJS TypeORM](https://docs.nestjs.com/techniques/database)

## Health endpoints 및 종료 처리

| 경로                | 목적                                                                      | 응답                                       |
| ------------------- | ------------------------------------------------------------------------- | ------------------------------------------ |
| `GET /health/live`  | HTTP 요청을 처리할 수 있는지 확인합니다. 외부 서비스는 검사하지 않습니다. | `200 { "status": "ok" }`                   |
| `GET /health/ready` | 시작 완료 후 트래픽을 받을 수 있는지 확인합니다.                          | 준비 완료 시 200, 준비 전·종료 처리 중 503 |

두 응답 모두 `Cache-Control: no-store`를 사용합니다.
Readiness는 현재 애플리케이션 생명주기만 확인하며 DB 등 외부 의존성을 검사하지 않습니다.
HTTP 서버가 아직 열리지 않았거나 이미 닫혔다면 probe는 HTTP 응답 대신 연결 실패로 실패합니다.

`main.ts`에서 SIGINT·SIGTERM에 대한 NestJS 종료 훅을 활성화했습니다.
종료는 다음 순서로 진행합니다.

1. Readiness를 실패 상태로 바꿉니다.
2. HTTP 서버가 새 연결 수신을 중단하고 진행 중인 요청의 완료를 기다립니다.
3. TypeORM 종료 훅이 `await DataSource.destroy()`로 연결 풀 정리를 기다립니다.
4. 종료 훅이 모두 완료된 뒤 프로세스를 종료합니다.

`forceCloseConnections: false`로 진행 중인 HTTP 연결을 강제로 끊지 않습니다.
DB를 `onModuleDestroy`에서 미리 닫거나 별도의 `process.exit()`로 종료하지 않습니다.
`@nestjs/typeorm`의 `onApplicationShutdown`이 DB 정리를 담당하므로 중복 종료 훅은 만들지 않았습니다.
직접 생성하는 QueryRunner는 사용하는 코드에서 `try/finally`로 `release()`해야 하며,
향후 백그라운드 작업을 추가할 때는 그 작업을 먼저 중단·완료시키는 절차가 별도로 필요합니다.
별도의 트래픽 전파 대기 시간이나 종료 제한 시간은 아직 설정하지 않았습니다.
향후 자원 정리 코드는 종료 순서와 진행 중인 요청의 자원 사용을 고려해 추가해야 합니다.

DB 종료 순서를 확인하는 일반 E2E 테스트는 `pnpm test:e2e --runInBand`에 포함되어 있습니다.
실제 개발 DB에 연결해 SIGINT·SIGTERM을 검사하려면 프로젝트 루트에서 다음 명령을 실행합니다.

```bash
pnpm --filter @member-platform/be test:shutdown
```

이 명령은 먼저 빌드한 뒤 `.env.dev`로 두 개의 독립된 검증 프로세스를 순서대로 실행합니다.
검증 프로세스에만 임시 HTTP 경로를 추가하고, 읽기 전용 `SELECT pg_sleep(0.5)` 및 `SELECT 1`을 실행합니다.
실제 서비스에 테스트 경로를 추가하지 않습니다.
각 신호에 대해 진행 중인 DB 요청의 HTTP 200 응답, QueryRunner 반환, 풀 종료 및 연결 수 0,
이후 프로세스 종료를 확인합니다. 검증 중 접속 정보는 출력하지 않습니다.
2026-12-15 macOS의 실제 Supabase 연결에서 두 신호 모두 검증을 통과했습니다.
Kubernetes의 SIGKILL 또는 종료 유예 시간 초과에 의한 강제 종료는 이 절차의 완료를 보장하지 않습니다.

Kubernetes Deployment를 작성할 때 사용할 `containers[]` 항목의 probe 예시입니다.
아래 시간 값은 초기 예시이며 실제 시작 시간과 운영 조건에 맞춰 조정해야 합니다.

```yaml
ports:
  - name: http
    containerPort: 3000
livenessProbe:
  httpGet:
    path: /health/live
    port: http
  periodSeconds: 10
  timeoutSeconds: 1
  failureThreshold: 3
readinessProbe:
  httpGet:
    path: /health/ready
    port: http
  periodSeconds: 5
  timeoutSeconds: 1
  failureThreshold: 1
```

Liveness 실패는 컨테이너 재시작 판단에, Readiness 실패는 Service 트래픽 제외 판단에 사용됩니다.
시작 시간이 길어지면 별도의 Startup Probe도 고려해야 합니다.
컨테이너에서는 Node 프로세스가 SIGTERM을 직접 전달받도록 실행하고,
Pod의 `terminationGracePeriodSeconds`를 요청 처리·자원 정리·필요한 전파 대기 시간보다 충분히 길게 설정해야 합니다.
Probe 설정만으로 로드밸런서의 트래픽 전파 지연까지 해결되지는 않습니다.
Deployment와 Docker 설정은 아직 생성하지 않았습니다.

2026-12-15 macOS에서 Health E2E 테스트와 실제 Node 프로세스의 SIGINT·SIGTERM 종료를 검증했습니다.
두 신호 모두 Readiness 상태가 해제되고, 테스트 프로세스에만 추가한 진행 중인 지연 요청이 HTTP 200으로 완료된 뒤 종료되었습니다.
Kubernetes 클러스터에서의 Pod 종료·트래픽 제외는 검증하지 않았습니다.

참고: [Kubernetes Probes](https://kubernetes.io/docs/concepts/workloads/pods/probes/),
[NestJS Lifecycle events](https://docs.nestjs.com/v11/fundamentals/lifecycle-events)

## 인증 및 사용자 API

`AuthModule`은 `src/auth/`의 회원가입·로그인·로그아웃·세션 조회를 담당합니다.
`UserModule`은 `src/user/`의 사용자 목록·단건 조회·수정·삭제를 담당합니다.
공통 인증 검증은 `IdentityModule`, 영속성은 `UserDataModule`로 공유하여 순환 의존성을 만들지 않습니다.
기존 `/api/user/*` 경로는 제공하지 않습니다.

| 메서드 | 경로                         | 인증               | 설명                                               |
| ------ | ---------------------------- | ------------------ | -------------------------------------------------- |
| POST   | `/api/auth/register`         | 없음               | MEMBER 회원가입, 토큰과 세션 쿠키 발급             |
| POST   | `/api/auth/login`            | 없음               | 로그인, accessToken 및 세션 쿠키 교체              |
| PUT    | `/api/auth/logout`           | Bearer accessToken | 비밀번호 검증 후 토큰·세션 폐기 및 쿠키 삭제       |
| GET    | `/api/auth/me`               | member.sid 쿠키    | 서버 세션의 refreshToken 검증 후 본인 정보 반환    |
| GET    | `/api/users?page=1&limit=20` | Bearer accessToken | 로그인한 모든 사용자가 목록 조회 가능              |
| GET    | `/api/users/:userId`         | Bearer accessToken | 로그인한 모든 사용자가 단건 조회 가능              |
| PUT    | `/api/users/:userId`         | Bearer accessToken | MEMBER 본인 수정, ADMIN 다른 사용자·role 수정 가능 |
| DELETE | `/api/users/:userId`         | Bearer accessToken | MEMBER 본인 삭제, ADMIN 다른 사용자 삭제 가능      |

정상 응답은 `{ status: 200, data: ..., error: null }`, 오류 응답은
`{ status: HTTP상태, data: null, error: { code, message } }`입니다.
비밀번호는 모든 응답에서 제외합니다. 회원 목록·단건·수정 응답은 동일한 공개 프로필을 사용합니다.
공개 회원가입은 `role: "MEMBER"`만 허용합니다. 최초 ADMIN은 신뢰할 수 있는 DB 관리 절차로 지정합니다.

### 비밀번호 입력과 저장

회원가입·로그인·로그아웃·비밀번호 변경 요청의 `password`에는 사용자가 입력한 원문을 넣습니다.
로컬 루프백 테스트 외에는 HTTPS를 사용합니다. JSON 본문으로만 보내고 URL이나 로그에는 넣지 마세요.
클라이언트가 미리 해시한 값도 그대로 비밀번호로 처리되므로 기존 SHA-256 전처리를 제거하세요.

| 요청                    | JSON 본문 예시                                                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| POST /api/auth/register | `{"loginId":"demo@example.com","password":"  Example 한글 pass  ","name":"테스트","phone":"01012345678","role":"MEMBER"}` |
| POST /api/auth/login    | `{"loginId":"demo@example.com","password":"  Example 한글 pass  "}`                                                       |
| PUT /api/auth/logout    | 로그인과 같은 본문과 현재 Bearer 토큰                                                                                     |
| PUT /api/users/1        | `{"password":"새로운 비밀번호 example 2026"}`과 현재 Bearer 토큰                                                          |

가입과 변경은 유니코드 코드 포인트 15~128자입니다. 로그인과 현재 로그아웃의 검증 입력은 1~128자입니다.
공백과 유니코드를 허용합니다. 앞뒤 공백 제거, 대소문자 변환, 정규화, 잘라내기, 문자 조합 강제를 하지 않습니다.
빈 값, 잘못된 유니코드, 허용 길이 초과는 400입니다. 날짜는 ISO 8601 UTC 문자열입니다.

서버는 `argon2`의 비동기 Argon2id와 자동 무작위 Salt를 사용합니다.
memoryCost 19456 KiB, timeCost 2, parallelism 1, hashLength 32바이트로 생성한 PHC 문자열을 기존 `users.password`에 저장하고 `verify`로 대조합니다.
추가 DB 마이그레이션은 없습니다. 네이티브 모듈이므로 대상 환경에서 루트 `pnpm install --frozen-lockfile`을 실행하세요.

### 회원 응답과 오류 처리

`GET /api/users`의 각 항목, `GET /api/users/:userId`와 `PUT /api/users/:userId`의 `data`는 아래 8개 필드만 반환합니다.
관리자가 다른 회원을 수정할 때도 동일합니다. 비밀번호 변경일·마지막 로그인 시각·토큰·세션 정보는 포함하지 않습니다.

```http
PUT /api/users/1
Authorization: Bearer <accessToken>
Content-Type: application/json

{"name":"김회원","phone":"01012345678"}
```

```json
{
  "status": 200,
  "data": {
    "userId": 1,
    "loginId": "demo@example.com",
    "name": "김회원",
    "phone": "01012345678",
    "role": "MEMBER",
    "createdAt": "2026-12-15T00:00:00.000Z",
    "updatedAt": "2026-12-16T00:00:00.000Z",
    "deletedAt": null
  },
  "error": null
}
```

이름·전화번호를 수정하거나 ADMIN이 기존과 같은 role을 보내면 **프로필만 갱신하고 기존 Access Token을 유지**하세요.
수정 응답으로 인증 상태 전체를 덮어쓰면 토큰을 잃게 됩니다. 다른 회원의 수정 결과는 대상 회원 캐시에만 반영하세요.

로그인 시 미가입 계정, 삭제 계정, 비밀번호 불일치에는 모두 아래와 같은 응답을 반환합니다.

```json
{
  "status": 401,
  "data": null,
  "error": {
    "code": "UNAUTHORIZED",
    "message": "로그인 정보가 잘못되었습니다."
  }
}
```

| HTTP | error.code            | 클라이언트 처리                                                                                                            |
| ---- | --------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| 400  | BAD_REQUEST           | 요청 본문, 필드 형식, ID, 페이지 값을 확인합니다.                                                                          |
| 401  | UNAUTHORIZED          | 로그인 실패 시 입력을 다시 확인합니다. 보호된 회원 API에서는 세션 복구를 한 번 시도하고 실패하면 로그인 화면을 표시합니다. |
| 403  | FORBIDDEN             | 로그인 상태를 유지하고 권한 부족을 안내합니다. 토큰을 갱신하며 재시도하지 않습니다.                                        |
| 404  | NOT_FOUND             | 접근 가능한 대상이 없거나 삭제되었습니다. 목록을 갱신합니다.                                                               |
| 409  | CONFLICT              | 이미 가입했거나 삭제 이력으로 예약된 loginId입니다.                                                                        |
| 429  | TOO_MANY_REQUESTS     | 재시도를 늦춥니다. 현재는 응답 형식만 지원하며 제한 적용은 후속 작업입니다.                                                |
| 500  | INTERNAL_SERVER_ERROR | 예상하지 못한 서버 오류입니다. 처리 결과를 확인합니다.                                                                     |
| 503  | SERVICE_UNAVAILABLE   | Redis 장애나 DB 연결 오류입니다. 로그아웃으로 단정하지 말고 잠시 뒤 다시 시도합니다.                                       |

MEMBER가 타인의 정보를 수정·삭제하거나 본인 요청에 role을 포함하면 403입니다. 현재 로그아웃에서도 Bearer 사용자의 loginId와 요청 loginId가 다르면 대상의 존재 여부와 무관하게 403입니다.
로그아웃에서 본인의 비밀번호 불일치는 401입니다.

### 회원 조회와 토큰

사용자 목록의 `data`는 `{ items: [...], total, page, limit }`입니다.
기본 page=1, limit=20이며 limit은 최대 100입니다. userId 오름차순으로 조회하고 soft delete된 사용자는 제외합니다.
잘못된 ID·페이지·limit·알 수 없는 query는 400, 인증 실패는 401, 단건 대상이 없거나 삭제되었으면 404입니다.
허용하지 않은 본문 필드, 빈 값, 잘못된 이메일·전화번호·role도 400으로 거부합니다.

JWT는 HS256 서명, issuer/audience, 종류, 만료를 검증하고 DB의 현재 accessToken과 대조합니다.
권한은 DB의 현재 role을 사용합니다. accessToken은 1일, refreshToken은 30일입니다.
로그인은 유효한 기존 refreshToken을 유지하고 누락·만료·검증 실패 시 교체합니다.
비밀번호를 바꾸거나 실제 role이 달라지면 기존 refreshToken이 있는 회원의 두 토큰을 서버에서 교체합니다. 로그아웃한 회원에게 새 토큰을 만들지 않습니다.
비밀번호 변경 시 `passwordChangedAt`도 갱신합니다. 본인의 이전 Access Token은 무효가 되므로 유효한 쿠키로 `GET /api/auth/me`를 호출해 토큰을 받거나 다시 로그인하세요.
현재 단계에서는 비밀번호·권한 변경 후에도 연결된 쿠키 세션이 유지됩니다.
마지막 발급 accessToken만 유효하며 로그아웃·삭제·토큰 교체는 즉시 반영됩니다.
refreshToken으로 accessToken을 재발급하는 별도 API는 제공하지 않습니다.

### Brevo 메일 발송

`MailModule`은 Brevo HTTP API를 호출하는 `MailService`를 export합니다. 사용하는 모듈의
`imports`에 `MailModule`을 추가하고 `MailService`를 주입합니다. 별도 SMTP 서버나 SDK는 필요하지 않습니다.
발신 이메일은 Brevo에서 사전 인증해야 하며 트랜잭션 메일 발송이 활성화되어 있어야 합니다.

Git에서 제외된 `.env.dev` 또는 배포 환경에 다음 세 변수를 모두 설정하세요.

```dotenv
BREVO_API_KEY=YOUR_API_KEY
MAIL_FROM_EMAIL=verified-sender@example.com
MAIL_FROM_NAME=회원 서비스
```

HTTP API 키를 사용하며 SMTP 키와 구분합니다. 키는 FE에 전달하거나 저장소·로그에 기록하지 않습니다.
세 변수가 모두 없으면 메일 없이 앱을 시작할 수 있습니다. 일부만 설정하거나 발신 주소가 잘못되면
환경 검증에 실패합니다. 미설정 상태에서 발송을 호출하면 503입니다.

```typescript
await this.mail.send({
  to: recipientEmail,
  subject: '이메일 인증',
  text: `인증번호는 ${code}입니다. 5분 이내에 입력해 주세요.`,
});
```

`html`을 선택적으로 함께 전달할 수 있으며 HTML에 사용자 입력을 넣을 때는 호출자가 escape해야 합니다.
성공 시 `{ messageId }`를 반환합니다. 이는 Brevo의 접수 결과이며 수신함 도착을 보장하지 않습니다.
발송 시간 제한은 10초이며 제공자 오류·잘못된 응답·통신 실패는 제공자 상세 내용을 노출하지 않고 503으로 처리합니다.
중복 발송을 막기 위해 자동 재시도하지 않습니다. 공개 메일 발송 API는 제공하지 않습니다.
회원가입·비밀번호 변경 인증번호의 생성, Redis 만료·시도 제한, 검증 및 기존 API 연결은 별도 인증 흐름에서 구현해야 합니다.
단위 테스트에서는 HTTP 호출을 mock하므로 실제 이메일은 발송하지 않습니다.

### `/api/auth/me`와 Redis 세션

`SessionModule`의 express-session + RedisStore를 인증 흐름에서 직접 사용합니다.
회원가입·로그인 시 세션 ID를 재생성하고 Redis 세션 `auth`에 `userId`, `refreshToken`, `expiresAt`을 저장합니다.
서명된 `member.sid` 쿠키는 `HttpOnly`, `SameSite=Lax`, `Path=/`이며 production에서는 `Secure`입니다.
쿠키/Redis TTL은 refreshToken 만료와 `SESSION_REMEMBER_TTL_SECONDS` 중 더 짧은 범위로 제한합니다.
브라우저 API 호출에는 `credentials: 'include'`, Postman에서는 Cookie Jar를 사용하세요.
서로 다른 origin의 FE 연결에는 별도 CORS 허용 설정이 필요합니다. 현재 CORS 허용은 추가하지 않았습니다.

`GET /api/auth/me`는 **Authorization 헤더를 읽지 않습니다**.
서명된 쿠키로 Redis에서 로드한 `request.session.auth.refreshToken`의 JWT 서명·종류·만료·userId와
Redis 세션 만료를 검사한 후 해당 활성 사용자 및 현재 DB 토큰·세션 연결을 확인합니다.
유효한 Redis 세션이면 accessToken 없이, 또는 만료·위조된 Authorization 헤더를 보내도 세션 사용자를 반환합니다.
Redis 세션이 없거나 refreshToken이 누락·위조·만료되면 유효한 accessToken을 보내도 401입니다.
Redis 읽기·저장 장애는 503으로 거부하며 DB-only 또는 메모리 인증으로 우회하지 않습니다.
`/me`는 인증 성공 시 호출 시점부터 1일간 유효한 accessToken을 새로 발급하여 DB에 저장하고 응답에 반환합니다.
이전 accessToken은 즉시 사용할 수 없으며 클라이언트는 응답의 새 accessToken으로 교체해야 합니다.
refreshToken, 세션 쿠키 및 Redis 세션 만료 시점은 유지합니다.
사용자 목록·단건·수정·삭제는 계속 Bearer accessToken을 사용합니다.

DB `user_refresh_sessions`는 현재 refreshToken 및 Redis 세션 연결을 보관하여 재로그인·로그아웃·삭제 시
이전 Redis 키를 제거하고 토큰 교체 시 Redis refreshToken을 갱신합니다.
`redis_session_id`는 서버 내부에서 Redis 키를 갱신·폐기하는 용도이며 API로 반환하지 않습니다.
쿠키 서명은 `SESSION_SECRET`으로 검증합니다. 이전의 별도 `member_session` 쿠키 인증은 제거했습니다.
`LinkRedisSessions1797330000000` 마이그레이션을 적용한 뒤 다시 로그인해야 합니다.
DB 트랜잭션과 Redis는 분산 트랜잭션이 아니며, 실패로 두 저장소의 토큰이 불일치하면 인증을 거부합니다.

개발 Redis 실행 및 실제 Redis 기반 검증:

```bash
# 저장소 루트에서 Docker Desktop을 실행한 다음
# AOF와 named volume을 사용하는 로컬 Redis를 시작합니다.
docker compose -f infra/compose.redis.yaml up -d
docker compose -f infra/compose.redis.yaml exec -T redis redis-cli ping

# MemoryStore 대체 없이 실제 Redis에서 인증·세션 테스트를 실행합니다.
AUTH_TEST_REDIS_URL=redis://127.0.0.1:6379/14 SESSION_TEST_REDIS_URL=redis://127.0.0.1:6379/15 pnpm --filter @member-platform/be test:e2e --runInBand

# apps/be에서: 실제 개발 PostgreSQL + Redis + HTTP 및 Redis 컨테이너 재시작 검증
pnpm test:live --verify-redis-restart
```

실제 Redis 테스트는 별도 DB 번호의 테스트 세션만 정리하며 flushall/flushdb를 실행하지 않습니다.
`--verify-redis-restart`는 해당 Compose의 Redis를 실제로 재시작하므로 개발 검증에 사용합니다.

### 환경 설정 및 마이그레이션

JWT_SECRET과 SESSION_SECRET은 각각 별도로 생성한 32바이트 이상의 비밀값을 사용합니다.
예제 파일의 빈 값을 그대로 두면 앱을 시작할 수 없습니다. 테스트는 전용 값을 주입합니다.
기존 ENCRYPTION_KEY는 사용하지 않습니다. JWT 비밀값을 바꾸면 기존 토큰은 무효화됩니다.

다음 명령은 `apps/be`에서 실행합니다. 기본값은 development의 `.env.dev`입니다.

```bash
pnpm migration:show
pnpm migration:run
# production은 명시적으로 환경을 선택합니다.
NODE_ENV=production pnpm migration:run
# 가장 최근 마이그레이션을 되돌립니다. 사용자 테이블 및 데이터가 삭제됩니다.
pnpm migration:revert
```

운영 빌드 산출물만 배포한 경우, 환경 변수를 주입하고
`NODE_ENV=production pnpm exec typeorm migration:run -d dist/database/data-source.js`를 사용합니다.
DB 접속 설정과 TLS 정책은 앱과 CLI가 동일한 함수를 사용합니다.
마이그레이션은 users의 고유 loginId, role enum, 전화번호 제약, timestamptz 및 세션 FK를 생성합니다.
두 테이블에 RLS를 활성화하고 공개 접근 정책을 만들지 않아 Supabase Data API의 일반 역할에서
직접 조회할 수 없습니다. BE의 DB 연결 역할은 테이블 소유자 또는 BYPASSRLS 권한이 있는 전용 서버 역할이어야 합니다.
2026-12-15 개발 DB에 `CreateUsers1797292800000` 마이그레이션을 적용했습니다. 운영 DB에는 적용하지 않았습니다.

### 개발용 회원과 세션 초기화

기존 AES 암호문은 변환하지 않습니다. 이전 계정의 비밀번호 검증은 실패하며 기존 토큰과 세션은 코드 교체만으로 폐기되지 않습니다.
새 개발 환경은 빈 전용 PostgreSQL DB에 위 마이그레이션을 적용하고 빈 Redis DB를 연결하면 됩니다.
기존 로컬 테스트 환경을 비우려면 BE를 중지하고 다음 두 저장소를 함께 정리합니다. **아래 명령은 모든 회원과 삭제 계정까지 제거하므로 공유·운영 환경에서는 실행하지 마세요.**

1. 전용 개발 DB에 접속한 SQL 클라이언트에서 대상 확인 후 실행합니다. 현재 두 테이블만 초기화하며 스키마와 마이그레이션 이력은 유지합니다.

   ```sql
   SELECT current_database(), current_user, inet_server_addr(), inet_server_port();
   TRUNCATE TABLE public.user_refresh_sessions, public.users RESTART IDENTITY;
   ```

2. 로컬 개발 Redis의 호스트·포트·DB 번호가 앱과 같은지 확인합니다. 아래는 로컬 기본값이며 개발 세션 접두어만 대상으로 합니다.

   ```bash
   redis-cli -h 127.0.0.1 -p 6379 -n 0 --scan --pattern 'member-platform:development:session:*' |
     while IFS= read -r key; do
       redis-cli -h 127.0.0.1 -p 6379 -n 0 UNLINK "$key" >/dev/null
     done
   ```

3. 브라우저와 Postman의 `member.sid` 및 저장 토큰을 지우고 BE를 재시작한 뒤 새 비밀번호로 가입합니다.
   DB와 Redis의 변경은 함께 롤백되지 않습니다. 한쪽만 정리되면 이전 인증 정보가 남을 수 있으므로 두 저장소 모두 확인한 뒤 재개합니다.

### 동작 테스트

```bash
pnpm test --runInBand
pnpm test:e2e --runInBand
```

`test/user.e2e-spec.ts`는 PGlite의 PostgreSQL 엔진과 TypeORM Repository를 사용합니다.
테스트용 pg 전송 어댑터만 교체하며 실제 마이그레이션과 트랜잭션 SQL을 실행합니다.
Jest에서 PGlite를 로드하기 위해 E2E 스크립트에 `--experimental-vm-modules`를 지정했습니다.
회원가입, 입력 검증, 중복, 로그인 실패, 토큰 수명·만료·위조·폐기, 권한,
비밀번호 변경, refresh 세션, DB 제약과 RLS, 실패 시 rollback 및 migration up/down을 검사합니다.
실제 Supabase 연결과 네트워크·연결 풀의 동시성 검증을 대체하지는 않습니다.

참고: [NestJS 11 JWT 인증](https://docs.nestjs.com/v11/techniques/authentication),
[TypeORM 마이그레이션](https://typeorm.io/docs/migrations/setup/),
[Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).

### 실제 개발 DB 및 HTTP 검증

```bash
# apps/be에서 실행합니다. 먼저 build 및 migration:run을 완료해야 합니다.
pnpm test:live
# 검증 완료 후 같은 Nest 서버를 127.0.0.1:3001에서 유지하려면
pnpm test:live --keep-running
# 포트를 변경하려면
LIVE_TEST_PORT=3002 pnpm test:live
```

`test/verify-user-live.cjs`는 개발 환경의 실제 `AppModule`·PostgreSQL을 사용해
서버를 올리고 HTTP 요청으로 정상 응답과 명세의 모든 오류 상태를 검증합니다.
실행 시 생성되는 보고서는 `test/reports/user-live.latest.json`이며, 비밀번호와 토큰은 마스킹합니다.
실행별 고유 이메일의 테스트 사용자만 생성·변경·삭제하며 기존 사용자는 수정하지 않습니다.
ADMIN 시나리오는 해당 실행에서 만든 사용자 한 명만 DB에서 승격해 검사합니다.
중복 가입 동시 요청은 하나의 성공과 하나의 409, DB에 하나의 사용자만 존재하는지 검사합니다.
500은 네 API 각각에서 테스트 프로세스의 Repository 저장 메서드에 일회성 실패를
주입하여 실제 HTTP 공통 오류 응답과 DB 트랜잭션 rollback을 확인하고 메서드를 복구합니다.
DB 연결을 중단하거나 다른 서버 프로세스에 실패를 주입하지 않습니다.
종료 시 테스트 사용자와 연결된 refresh 세션이 모두 삭제되었는지도 조회합니다.

### Postman 컬렉션

[User API 컬렉션](postman/user-api.postman_collection.json)을 Postman의 **Import**로 가져오세요.
별도 Environment 파일은 필요하지 않습니다. 컬렉션의 **Variables**에서 `baseUrl`을 확인하세요.
기본 주소는 `http://127.0.0.1:3001`입니다.

1. `01 정상 흐름` → `02 오류 응답 검증` → `03 로그아웃·폐기 토큰 검증` → `05 인증 세션·사용자 조회` → `06 Soft delete` 순서로 실행하거나 컬렉션 전체를 Run 하세요.
2. `passwordPlain` / `newPasswordPlain`에 입력한 원문을 JSON 문자열로 이스케이프하여 전송합니다.
3. 회원가입·로그인 성공 시 `userId`, `accessToken`, `refreshToken`을 자동 저장합니다.
   비밀번호 변경 후 로그인·로그아웃은 변경한 비밀번호를 자동 사용합니다.
4. 첫 회원가입을 다시 실행하면 기본값에서 새 이메일을 생성합니다. 고정 이메일은
   `autoGenerateLoginId=false`와 `loginId`를 설정하세요.
5. `04 선택 - 기존 ADMIN 계정 필요`는 `adminLoginId` / `adminPasswordPlain`을 설정한 경우에만 실행합니다.
   해당 ADMIN 로그인은 그 계정의 이전 accessToken을 교체합니다.

컬렉션에는 정상·오류 요청 73개가 있고 각 요청의 **Test Results**에서 예상 상태와 공통 응답 형식을 확인할 수 있습니다.
ADMIN 4개는 기본값에서 건너뜁니다. 500 및 서명된 만료 토큰은 `pnpm test:live`에서 별도로 검증합니다.
컬렉션은 테스트 사용자 2명을 생성합니다. `06 Soft delete` 폴더는 본인 계정을 논리 삭제하며 두 번째 계정은 그대로 남습니다. 논리 삭제된 행과 이메일은 DB에 보존됩니다.
실제 비밀번호나 실행 후 저장된 토큰이 포함된 컬렉션은 외부에 공유하지 마세요.

### 공통 날짜 컬럼 및 soft delete

모든 엔티티는 `src/common/entities/base.entity.ts`의 `BaseEntity`를 상속합니다.
향후 작업 규칙은 저장소 루트 [AGENTS.md](../../AGENTS.md)에 기록했습니다.
`User`, `UserRefreshSession`에도 공통 컬럼을 적용했습니다. 세션 엔티티는 `src/auth/auth-session.entity.ts`에 있습니다.

| API 필드  | DB 컬럼    | 의미                                                                           |
| --------- | ---------- | ------------------------------------------------------------------------------ |
| createdAt | created_at | 생성일. timestamptz, NOT NULL, 생성 시 자동 기록                               |
| updatedAt | updated_at | 최종 수정일. timestamptz, NOT NULL, TypeORM 저장·수정·soft delete 시 자동 갱신 |
| deletedAt | deleted_at | 삭제일. timestamptz, 활성 상태에서는 NULL                                      |

직접 SQL로 수정하는 경우 `updated_at = CURRENT_TIMESTAMP`를 함께 지정해야 합니다.
`AddEntityLifecycleColumns1797318000000` 마이그레이션은 기존 테이블을 보존하고 컬럼을 추가합니다.
기존 행의 정확한 생성·수정 이력은 알 수 없으므로 두 시각을 마이그레이션 적용 시각으로 초기화합니다.
이미 적용한 초기 마이그레이션은 수정하지 않았습니다.

`DELETE /api/users/:userId`는 본문 없이 `Authorization: Bearer <accessToken>`으로 호출합니다.
MEMBER는 본인만, ADMIN은 본인과 다른 사용자를 삭제할 수 있습니다.
성공 응답은 `{ status: 200, data: {}, error: null }`입니다.
잘못된 userId는 400, 토큰 실패는 401, 권한 부족은 403, ADMIN의 삭제 대상 부재·기삭제는 404,
예상하지 못한 서버 오류는 500으로 공통 오류 응답을 반환합니다.

삭제는 같은 트랜잭션에서 토큰 두 개를 NULL로 만들고 refresh 세션을 폐기한 뒤 `deletedAt`을 기록합니다.
사용자 행은 남고 일반 TypeORM 조회에서는 자동 제외됩니다.
삭제된 사용자는 로그인과 기존 토큰 인증 모두 401이며 ADMIN 수정·삭제 대상에서도 404입니다.
삭제된 이메일도 UNIQUE 제약을 유지하므로 재가입은 409입니다. 복구 API는 제공하지 않습니다.
세션은 임시 자격 증명 기록이므로 로그아웃·회원 삭제 시 물리 삭제합니다.
사용자 도메인 행의 soft delete와 세션의 자격 증명 폐기 정책은 구분합니다.

## Redis 세션 / 자동 로그인 연동 기반

`SessionModule`이 `express-session`과 `connect-redis`를 사용해 세션을 Redis에 저장합니다.
쿠키에는 서명된 세션 ID만 담으며 회원 ID·만료 시각은 서버에 보관합니다.
Redis SessionModule의 `member.sid`는 인증에 사용하는 서명 세션 쿠키입니다.
AuthModule은 `SessionService.establishRefresh()`를 호출하여 이 Redis 세션에 refreshToken을 저장합니다.
`/api/auth/me`는 해당 세션으로만 인증합니다. 앱 시작 시 Redis 연결이 필요합니다.

프로젝트 루트에서 로컬 Redis를 실행할 수 있습니다(Docker 필요).

```bash
docker compose -f infra/compose.redis.yaml up -d
```

Redis는 로컬 6379 포트에 바인딩하고 AOF와 named volume을 사용합니다.
`docker compose -f infra/compose.redis.yaml down`은 볼륨을 보존합니다.
세션이 일반 캐시 제거 정책에 의해 사라지지 않도록 `noeviction`을 사용합니다.
운영에서는 용량을 모니터링하고 세션 전용 Redis, 인증 및 TLS(`rediss://`)를 구성하세요.
AOF `everysec`은 장애 시 최근 약 1초의 쓰기가 유실될 수 있습니다.

환경별 `.env`에 다음 값을 추가하세요. 기존 파일은 자동 변경하지 않습니다.

```dotenv
REDIS_URL=redis://127.0.0.1:6379
SESSION_SECRET=<openssl rand -hex 32로 생성한 비밀값>
SESSION_TTL_SECONDS=86400
SESSION_REMEMBER_TTL_SECONDS=2592000
TRUST_PROXY_HOPS=0
```

- `SESSION_SECRET`은 최소 32바이트이며 모든 BE 인스턴스·재시작에서 동일한 값을 사용해야 기존 쿠키를 검증할 수 있습니다. 예제에는 실제 비밀값이 없습니다.
- `SessionService.establish()`의 일반 세션은 브라우저 세션 쿠키와 기본 1일의 Redis TTL을 사용합니다. 브라우저의 세션 복원 기능은 세션 쿠키를 복구할 수도 있습니다.
- `SessionService.establish()`에 rememberMe=true를 전달하면 기본 30일의 영속 쿠키와 Redis TTL을 사용합니다. 브라우저를 다시 열어도 유효한 쿠키가 전송되면 세션을 복구할 수 있습니다.
- 두 만료 시간은 로그인 시점 기준으로 고정되며 조회나 사용만으로 연장하지 않습니다. TTL은 1~31536000초 범위입니다.
- 쿠키 이름은 `member.sid`이며 `HttpOnly`, `SameSite=Lax`, `Path=/`를 사용합니다. 프로덕션에서는 `Secure`를 강제하므로 HTTPS가 필요합니다.
- HTTPS를 종료하는 신뢰할 수 있는 프록시 뒤에서는 실제 구성에 맞춰 `TRUST_PROXY_HOPS`를 지정하세요(기본 0). 외부에서 프록시를 우회해 BE에 접근하지 못하도록 구성해야 합니다.
- Redis 키는 `member-platform:<NODE_ENV>:session:<sessionId>`입니다. 같은 환경의 여러 배포가 Redis를 공유한다면 별도 Redis DB/인스턴스로 분리하세요.
- 익명 요청은 세션을 생성하지 않습니다. 세션 저장·조회·삭제 장애는 503으로 처리하며 메모리 저장소로 대체하지 않습니다.
- Redis 초기 접속은 5초 제한이며 실패하면 서버 기동이 실패합니다. 실행 중 연결이 끊기면 재연결을 시도하고, 오프라인 명령 대기는 비활성화했습니다. 명령 제한 시간은 5초입니다.
- HTTP 요청이 종료된 후 Redis 연결을 닫습니다. `/health/*`는 세션 조회를 거치지 않으며 Readiness가 Redis 상태를 검사하지는 않습니다.

범용 Redis SessionService를 별도 흐름에 연결할 때는 `SessionModule`을 import하고, **비밀번호 등 자격 증명 검증을 마친 후** 다음 서비스를 호출하세요.

```ts
// 로그인 성공: verifiedUser.id는 서버가 검증한 회원 ID입니다.
await sessions.establish(req, verifiedUser.id, rememberMe);

// 이후 요청: 유효한 세션의 회원 ID 또는 undefined를 반환합니다.
const userId = sessions.getUserId(req);

// 로그아웃: Redis 세션 삭제와 쿠키 제거를 기다립니다.
await sessions.destroy(req, res);
```

`sessions`는 주입받은 `SessionService`이며 `req`·`res`는 Express Request/Response입니다.
`establish()`는 기존 세션 ID를 교체하고 Redis 저장 완료를 기다립니다.
보호할 API에는 `@UseGuards(SessionAuthGuard)`를 적용하면 미인증·만료 세션을 401로 거부합니다.
회원 탈퇴·정지 상태는 향후 회원 조회 시 함께 검증해야 합니다.
로그인·로그아웃 등 상태를 바꾸는 API를 구현할 때 CSRF 방어도 함께 연결해야 합니다.
FE는 쿠키가 전달되도록 같은 출처의 API 프록시 또는 명시적인 credentials/CORS 구성이 필요합니다.
현재 FE와 Electron 화면은 변경하지 않았습니다.

검증 명령:

```bash
# Redis 없이 실행하는 서비스/HTTP 테스트 (저장소를 명시적으로 대체)
pnpm --filter @member-platform/be test --runInBand
pnpm --filter @member-platform/be test:e2e --runInBand

# 전용 테스트 Redis에서 실제 저장·TTL·재시작 복구·삭제·연결 종료 확인
SESSION_TEST_REDIS_URL=redis://127.0.0.1:6379/15 pnpm --filter @member-platform/be test:e2e --runInBand session.e2e-spec.ts
```

실제 Redis 테스트는 테스트 회원 세션을 생성·삭제하므로 전용 테스트 Redis를 사용하세요.
환경 변수가 없으면 해당 통합 테스트 1건만 건너뛰고 HTTP 테스트는 모두 실행합니다.
`test:shutdown`도 이제 개발 DB 외에 위 Redis 설정과 유효한 `SESSION_SECRET`이 필요합니다.

참고: [NestJS 세션](https://docs.nestjs.com/techniques/session),
[Express session](https://expressjs.com/en/resources/middleware/session/),
[connect-redis](https://github.com/tj/connect-redis).
CommonJS Jest 및 기존 TypeORM의 Redis peer 범위와 호환되도록 `connect-redis` 9.0.0, `redis` 5.12.5를 사용합니다.
