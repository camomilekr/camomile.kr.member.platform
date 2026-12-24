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
Express가 기본으로 보내는 `X-Powered-By` 응답 헤더는 앱 시작 시 비활성화합니다.
전체 프로젝트 구조, 설치 버전과 검증 결과는 [루트 README](../../README.md)를 참고하세요.
FE·BE·Redis를 Docker로 함께 실행하고 `http://localhost:5173`에서 화면에 접속하는 방법은 [루트 실행 안내](../../README.md#docker로-feberedis-함께-실행하기)를 참고하세요.

## Swagger / OpenAPI

- [Swagger UI](http://127.0.0.1:3000/api/docs)에서 그룹을 열고 **Try it out → Execute**로 실제 서버에 요청합니다. 변경 요청은 DB·세션·메일 발송에 영향을 주므로 격리된 개발 환경과 테스트 계정을 사용하세요.
- [OpenAPI JSON](http://127.0.0.1:3000/api/docs-json)은 같은 서버의 명세입니다. 포트를 변경한 경우 두 주소에도 반영하세요.
- `SWAGGER_ENABLED`를 생략하면 development에서만 켜지고 test와 production에서는 꺼집니다. 소문자 `true` 또는 `false`로 재정의하고 재시작하세요. 꺼져 있으면 UI·정적 파일·JSON 경로를 등록하지 않습니다.
- production에서 직접 활성화하면 인증 없이 명세가 공개됩니다. 외부에 노출하지 않도록 프록시에서 문서와 관련 자산에 대한 접근을 제한하세요.

### 로컬 인증 요청

기본 FE Origin은 `http://127.0.0.1:5173`입니다. BE의 3000 포트에서 UI를 열면 브라우저가 보내는 Origin도 3000 포트입니다. 기본 설정에서는 인증 요청이 403이므로 다음처럼 루트에서 실행하세요. 기존 허용 목록이 있다면 해당 목록에 쉼표로 추가하세요. 허용한 출처는 쿠키 인증 요청도 할 수 있습니다.

```bash
CORS_ALLOWED_ORIGINS=http://127.0.0.1:3000 pnpm dev:be
```

1. UI와 API를 같은 출처에서 사용합니다. `localhost`와 `127.0.0.1`은 다릅니다. Origin은 브라우저가 설정하며, 인증·인증번호 요청에 본문을 보내면 Content-Type: application/json을 사용합니다.
2. `POST /api/auth/login`에 실제 개발 계정 정보를 입력합니다. `EMAIL_VERIFICATION_REQUIRED`이면 응답의 verificationId와 메일의 6자리 코드를 `POST /api/auth/activate`에 제출합니다.
3. `AUTHENTICATED` 응답의 `data.accessToken` 값만 **Authorize → bearer**에 붙여 넣고 Authorize를 누릅니다. `Bearer ` 접두사는 자동으로 붙습니다. me·회원 API와 ACTIVE MEMBER·ADMIN용 Dashboard를 호출할 수 있습니다.
4. 로그인 시 설정된 HttpOnly `member.sid` 쿠키는 브라우저가 자동 전송합니다. `POST /api/auth/refresh`와 `PUT /api/auth/logout`은 본문 없이 실행하세요. 갱신 후 새 토큰을 다시 등록하세요. 새로고침하면 UI의 인증 입력은 사라지지만 서버 세션과 쿠키는 유지됩니다. 세션 종료에는 logout API를 사용하세요.

### 선택 기능

- `DEMO_MODE_ENABLED=true`로 시작하면 Dashboard GET 5개에만 선택 헤더가 나타납니다. `X-Demo-Mode`에서 `error`(즉시 500), `delay`(지연 조회), `delay-error`(지연 후 500)를 선택합니다. `X-Demo-Delay`는 100~10000ms, 기본 2000ms입니다. 모드를 비우면 정상 조회합니다.
- [운영자 설정](#운영자-관리자-계정-관리)에서 `OPS_API_ENABLED=true`와 별도 키를 설정한 경우에만 Operations와 operator 인증이 나타납니다. **Authorize → operator**에 `ApiKey`와 공백 한 칸, 키를 순서대로 입력합니다. 관리자 생성·승급이 실제로 실행됩니다. 키나 요청 기록을 공유하거나 FE에 저장하지 마세요.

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
`passwordConfirmation`, `token`, `accessToken`, `refreshToken`, `sessionHash`, `secret`,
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
로컬 FE·BE·Redis 실행용 Docker Compose는 루트에 구성되어 있습니다. 운영 Deployment와 인터넷 공개 배포용 Docker 설정은 아직 생성하지 않았습니다.

2026-12-15 macOS에서 Health E2E 테스트와 실제 Node 프로세스의 SIGINT·SIGTERM 종료를 검증했습니다.
두 신호 모두 Readiness 상태가 해제되고, 테스트 프로세스에만 추가한 진행 중인 지연 요청이 HTTP 200으로 완료된 뒤 종료되었습니다.
Kubernetes 클러스터에서의 Pod 종료·트래픽 제외는 검증하지 않았습니다.

참고: [Kubernetes Probes](https://kubernetes.io/docs/concepts/workloads/pods/probes/),
[NestJS Lifecycle events](https://docs.nestjs.com/v11/fundamentals/lifecycle-events)

## 운영자 관리자 계정 관리

Postman에서 필요할 때마다 ADMIN을 생성하거나 기존 회원을 승급합니다. 관리자 수나 기존 관리자 유무에 제한이 없습니다. 공개 가입은 계속 MEMBER·CREATED 전용입니다.

### 서버 설정과 접근 제한

- 기본값은 `OPS_API_ENABLED=false`, `OPS_API_KEY=`입니다. 개발은 서버의 `.env.dev`, 배포는 서버 비밀값 관리 기능이나 `.env.production`에 설정합니다. 환경별로 `openssl rand -hex 32`를 실행해 생성한 독립적인 64자리 16진수 키를 사용하세요. 키를 설정하고 `OPS_API_ENABLED=true`로 바꾼 뒤 BE를 재시작합니다. 잘못된 플래그나 활성화 시 키 누락·형식 오류·다른 인증 비밀값과의 중복은 기동 실패입니다.
- 운영 환경에서는 HTTPS를 사용하세요. 공개 프록시에서 대소문자 변형을 포함한 `/api/ops/*`를 차단하고 VPN 또는 운영자 IP 허용 목록을 적용한 내부 경로에서만 전달하세요. BE 포트로 직접 우회할 수 없도록 방화벽을 설정하고 `TRUST_PROXY_HOPS`를 실제 프록시 수에 맞춥니다.
- 키는 두 요청의 `Authorization: ApiKey {{opsApiKey}}` 헤더에서만 사용합니다. 회원 JWT·세션으로 대체할 수 없으며 회원 API에서도 키를 사용할 수 없습니다. URL·쿼리·본문·Git·FE 번들·`VITE_*`에 넣지 마세요. 프록시에서도 인증 헤더와 본문을 기록하지 마세요. 서버는 운영자 요청·응답 본문을 가리고 생성·실제 승급 커밋 시 Pino에 시각, 작업, userId, 결과를 남깁니다.
- 사용 후 `OPS_API_ENABLED=false`로 바꾸고 키를 제거한 뒤 모든 BE 인스턴스를 재시작하세요. 이미 생성된 계정과 부여한 권한은 유지됩니다. 키가 노출되면 즉시 비활성화하고 새 키로 교체하세요.

| 요청                          | 입력과 동작                                                                                                                                                                    |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /api/ops/admins`        | JSON으로 `loginId`, `password`, `name`, `phone`만 보냅니다. 가입과 동일한 이메일 정규화, 15~128자 비밀번호, Argon2id를 적용합니다. 이메일 인증 없이 ADMIN·ACTIVE로 생성합니다. |
| `PUT /api/ops/admins/:userId` | 본문 없이 숫자 ID로 호출합니다. ACTIVE MEMBER의 role만 ADMIN으로 변경합니다. 기존 ADMIN은 상태와 세션을 그대로 유지하고 200을 반환합니다.                                      |

두 요청은 성공 시 200과 `{ status: 200, data: 공개 프로필, error: null }`을 반환합니다. 자동 로그인이나 JWT·쿠키 발급은 없습니다. 실제 승급 시 회원 행 잠금을 유지한 채 대상의 기존 세션을 해시 비교로 먼저 폐기하고 ADMIN 변경을 커밋하며 로그인 실패 횟수는 유지합니다. 이전 토큰으로 인증할 수 없으므로 재로그인하세요.

입력 오류는 400 BAD_REQUEST, 키 누락·불일치는 401 UNAUTHORIZED, 비활성 기능·없는 회원·탈퇴 회원은 404 NOT_FOUND입니다. 미탈퇴 계정의 이메일 중복은 409 CONFLICT, CREATED·PAUSED MEMBER는 409 INVALID_ADMIN_TARGET입니다. 각각 이메일 활성화 또는 정지 해제 후 다시 시도하세요.

활성화 시 두 요청은 인증 실패를 포함해 IP별로 `RATE_OPS=30`, `RATE_OPS_SECONDS=60` 한도를 공유합니다. 로그인과 별도이며 초과 시 429 TOO_MANY_REQUESTS와 Retry-After(초)를 반환합니다. 인증 저장소 장애는 503 SERVICE_UNAVAILABLE입니다. 세션 조회·폐기에 실패하면 DB 변경을 롤백해 MEMBER를 유지합니다. 저장소 복구 후 같은 승급 요청을 재시도하세요. 이미 ADMIN인 대상의 세션은 재호출해도 유지됩니다. 세션 폐기 후 DB 저장·커밋이 실패하면 권한은 유지되지만 세션은 복원하지 않으므로 재로그인이 필요할 수 있습니다.

### Postman 09 폴더

1. [컬렉션](postman/user-api.postman_collection.json)을 가져와 신뢰하는 `baseUrl`과 서버의 `appOrigin`을 확인합니다. `opsApiKey`, `adminPassword`, `targetPassword`는 Postman Environment의 로컬 비밀값으로만 설정하세요. 공유하거나 내보내지 마세요. 04 폴더의 `adminPasswordPlain`과 구분합니다.
2. `adminLoginId`, `adminName`, `adminPhone`을 입력하고 01 생성 → 02 로그인 → 03 본인 확인을 실행합니다. 성공 시 `adminUserId`, `adminAccessToken`이 저장됩니다.
3. 별도 ACTIVE MEMBER의 숫자 `targetUserId`를 확인한 뒤 04 승급 → 05 해당 회원 비밀번호로 재로그인 → 06 권한 확인을 실행합니다. 04에서 저장한 `targetLoginId`와 05의 `targetAccessToken`을 사용합니다. 오류 시 기존 변수가 유지되므로 실패하면 중단하고 대상을 다시 확인하세요.
4. 권한을 해제하려면 07을 실행합니다. 기존 ADMIN의 Bearer 토큰으로 `PUT /api/users/:userId`에 `{"role":"MEMBER"}`를 보냅니다. 대상은 다시 로그인해야 합니다. 실습 후 저장된 토큰·비밀번호·키·쿠키를 정리하세요.

## 인증 및 사용자 API

`AuthModule`은 `src/auth/`의 회원가입·로그인·이메일 활성화·비밀번호 찾기·로그아웃·토큰 갱신·본인 조회를 담당합니다.
`UserModule`은 `src/user/`의 사용자 목록·단건 조회·수정·삭제를 담당합니다.
공통 인증 검증은 `IdentityModule`, 영속성은 `UserDataModule`로 공유하여 순환 의존성을 만들지 않습니다.
기존 `/api/user/*` 경로는 제공하지 않습니다.

| 메서드 | 경로                         | 인증                      | 설명                                          |
| ------ | ---------------------------- | ------------------------- | --------------------------------------------- |
| POST   | `/api/auth/register`         | 없음                      | MEMBER 회원가입, 이메일 인증 대기             |
| POST   | `/api/auth/login`            | 없음                      | 인증 재개, 로그인, 잠금 또는 정지 안내        |
| POST   | `/api/auth/activate`         | 인증 요청 ID와 6자리 번호 | ACTIVE 전환 후 잠금이 없을 때만 자동 로그인   |
| POST   | `/api/verification/resend`   | 인증 요청 ID              | 유효한 요청 교체 및 재발송                    |
| POST   | `/api/auth/password/forgot`  | 없음                      | 이메일로 재설정 번호 요청                     |
| POST   | `/api/auth/password/verify`  | 인증 요청 ID와 6자리 번호 | 일회용 resetToken 발급                        |
| POST   | `/api/auth/password/reset`   | resetToken                | 비밀번호 저장 및 세션 폐기                    |
| PUT    | `/api/auth/logout`           | member.sid 쿠키           | 세션 폐기 및 쿠키 삭제                        |
| GET    | `/api/auth/me`               | Bearer accessToken        | 현재 사용자 공개 프로필 조회                  |
| POST   | `/api/auth/refresh`          | member.sid 쿠키           | 기존 세션으로 Access Token 발급               |
| GET    | `/api/users?page=1&limit=20` | Bearer accessToken        | MEMBER는 ACTIVE만, ADMIN은 전체 상태          |
| GET    | `/api/users/:userId`         | Bearer accessToken        | 목록과 같은 조건, 숨긴 회원은 404             |
| PUT    | `/api/users/:userId`         | Bearer accessToken        | MEMBER 본인 수정, ADMIN은 role·상태 변경 가능 |
| DELETE | `/api/users/:userId`         | Bearer accessToken        | MEMBER 본인 삭제, ADMIN 다른 사용자 삭제 가능 |

회원탈퇴는 JSON 본문 `{ "reason": "직접 입력한 탈퇴 사유" }`가 필수입니다. 앞뒤 공백 제거 후 유니코드 코드 포인트 1~1000자이며 공백만 입력할 수 없습니다. 관리자에 의한 탈퇴도 사유를 입력합니다. 사유 저장과 soft delete는 같은 트랜잭션에서 처리하고 기존 인증 폐기 정책을 유지합니다. 사유는 공개 프로필과 로그에 노출하지 않습니다.

`AddWithdrawalReason1798070400000`은 `users.withdrawal_reason` nullable text 컬럼과 1~1000자 제약을 추가합니다. 기존 회원·탈퇴 행은 NULL로 유지하며 up에서 기존 데이터를 갱신하지 않습니다. down은 해당 컬럼과 저장된 사유를 제거하므로 복구 시 별도 백업을 검토하세요. 자동 동기화·자동 마이그레이션은 사용하지 않습니다. 대상 DB와 적용 이력을 확인하고 승인된 환경에서 마이그레이션을 적용한 후 새 Backend와 FE를 함께 실행하세요. 별도 환경변수는 없습니다.

정상 응답은 `{ status: 200, data: ..., error: null }`, 오류 응답은
`{ status: HTTP상태, data: null, error: { code, message } }`입니다.
비밀번호는 모든 응답에서 제외합니다. 회원 목록·단건·수정 응답은 동일한 공개 프로필을 사용합니다.
공개 회원가입은 `role: "MEMBER"`만 허용합니다. 관리자 생성과 승급은 [운영자 API](#운영자-관리자-계정-관리)를 사용합니다.

### 회원 Dashboard

`/api/dashboard` 아래에 독립적인 GET 경로 5개를 제공합니다. `summary`는 조건부 집계, `user-status`는 상태별 집계, `registrations?days=7`은 서울 날짜별 집계와 빈 날짜 보정, `recent-users?limit=5`와 `recent-logins?limit=5`는 최신순 회원 목록입니다. [조회 조건과 응답 예시](docs/frontend-integration.md#회원-dashboard)를 참고하세요.

DashboardGuard가 IdentityService로 Bearer와 Redis 세션을 검증하고 DB에서 현재 권한·상태만 조회합니다. ACTIVE MEMBER 또는 ADMIN이면 영역별로 SQL 한 번을 더 실행합니다. 탈퇴 회원을 제외하고 두 역할과 세 상태를 포함합니다. 별도 캐시·환경변수·마이그레이션은 필요 없습니다.

#### Dashboard 오류와 지연 시뮬레이션

기본값은 `DEMO_MODE_ENABLED=false`입니다. 로컬에서는 루트에서 `DEMO_MODE_ENABLED=true pnpm dev:be`로 실행합니다. 배포 환경에서도 명시적으로 `true`를 지정하면 동작합니다. 설정값은 소문자 `true`와 `false`만 허용하며 비활성 상태에서는 잘못된 시뮬레이션 헤더까지 무시합니다.

위 GET 5개에서만 DashboardGuard 통과 후 인터셉터가 [요청 헤더](docs/frontend-integration.md#dashboard-오류와-지연-시뮬레이션)를 검사합니다. `X-Demo-Mode`의 `error`는 즉시 500, `delay`는 비동기 대기 후 기존 조회, `delay-error`는 대기 후 500입니다. 오류 모드에서는 통계 조회를 생략하고 공통 필터의 `INTERNAL_SERVER_ERROR`를 반환합니다. `X-Demo-Delay`는 100~10000ms 정수이며 기본 2000ms입니다. 잘못된 헤더는 400입니다. 서버에 요청별 실패 횟수나 복구 상태를 저장하지 않습니다.

### 브라우저 보호와 요청 제한

[Frontend 연동 가이드](docs/frontend-integration.md)에 API별 요청·응답과 Vite, Nginx 설정 예시가 있습니다. 브라우저는 `/api` 상대경로를 사용합니다. 프록시에서 경로와 Origin을 보존합니다.

- `APP_ORIGIN`은 브라우저가 보는 외부 Origin입니다. 개발·테스트 기본값은 `http://127.0.0.1:5173`이고 production은 명시해야 합니다(예시 `https://example.com`). 요청의 Host 또는 전달된 Host로 신뢰 대상을 결정하지 않습니다.
- `CORS_ALLOWED_ORIGINS`는 미설정·빈 값이면 꺼집니다. 그 외에는 쉼표로 구분한 정확한 Origin만 허용합니다. 예시 `http://127.0.0.1:5173,http://127.0.0.1:4173`. 두 설정 모두 브라우저가 직렬화한 HTTP(S) Origin을 사용하세요. 앞뒤 공백은 제거하며 끝 슬래시, 경로, 기본 포트 명시, 자격 증명, wildcard, 빈 목록 항목 등은 시작 시 거부합니다.
- CORS를 켜면 credentials와 OPTIONS 사전 요청을 지원합니다. GET·POST·PUT·DELETE·OPTIONS 및 Content-Type, Authorization, X-Demo-Mode, X-Demo-Delay를 허용하고 Retry-After를 노출합니다. CORS 미허용 출처에는 읽기 권한을 부여하지 않습니다.
- 가입·로그인·활성화·재발송·비밀번호 찾기 세 단계·갱신·로그아웃은 CORS와 무관하게 APP_ORIGIN 또는 CORS 목록에 있는 Origin이 필수입니다. 추가 출처에도 같은 CSRF 신뢰를 부여하므로 관리하는 화면만 등록하세요. Origin 누락·null·불일치 또는 본문이 있는 요청의 잘못된 Content-Type은 403입니다. JSON 파싱 실패는 가드 실행 전에 400이 될 수 있습니다. 로그인·가입·활성화·재발송·비밀번호 찾기는 JSON으로 보내고 갱신·로그아웃은 본문 없이 호출하세요.
- `TRUST_PROXY_HOPS`는 0~10입니다. 기본 0에서는 소켓 IP와 실제 연결 프로토콜을 사용합니다. 단일 Nginx TLS 종료 시 BE 직접 접근을 막고 1을 지정합니다. 외부 경계에서 X-Forwarded-For를 실제 접속 IP로, X-Forwarded-Proto를 외부 프로토콜로, Host와 X-Forwarded-Host를 검증된 호스트로 덮어씁니다. Ingress/Gateway 뒤에서도 홉 수를 고정하고 우회 경로를 차단하세요. Express의 req.ip는 가까운 프록시부터 신뢰한 뒤 첫 비신뢰 IP를 선택합니다. 홉 수만으로 프록시의 신원은 확인되지 않습니다. production 쿠키에는 전달 헤더와 무관하게 Secure가 붙습니다.

| 한도 변수                 | 대상                           | 기본 횟수 | 기간(초) |
| ------------------------- | ------------------------------ | --------: | -------: |
| RATE_REGISTER             | 가입 IP                        |         5 |      600 |
| RATE_LOGIN                | 로그인 IP                      |       100 |       60 |
| RATE_REFRESH              | 활성 세션                      |        30 |       60 |
| RATE_INVALID_REFRESH      | 쿠키 없음·위조·세션 만료 등 IP |        30 |       60 |
| RATE_PASSWORD             | 재설정 권한에 연결된 userId    |         5 |      600 |
| RATE_PASSWORD_FORGOT      | 비밀번호 찾기 요청 IP          |        10 |      600 |
| RATE_PASSWORD_RESET       | 비밀번호 재설정 IP             |        10 |      600 |
| RATE_VERIFICATION_SEND    | 정규화한 이메일 및 목적        |         5 |      600 |
| RATE_VERIFICATION_RESEND  | 재발송 IP                      |        10 |      600 |
| RATE_VERIFICATION_VERIFY  | 인증번호 검증 IP               |        30 |      600 |
| RATE_VERIFICATION_FAILURE | 대상 및 목적별 누적 오답       |        10 |      600 |

각 변수에 `_SECONDS`를 붙여 기간을 조정합니다(예시 `RATE_LOGIN_SECONDS=60`). 횟수와 기간은 1~86400의 정수입니다. 모든 인스턴스에 같은 설정을 적용합니다.
Redis 키는 `member-platform:<NODE_ENV>:rate:<종류>:<HMAC-SHA256>`이며 SESSION_SECRET을 사용하고 식별자 원문은 넣지 않습니다. 기존 Redis 연결에서 Lua로 첫 요청부터 고정 TTL을 부여합니다. 초과 시 429와 남은 초를 올림한 Retry-After를 반환하고 만료를 연장하지 않습니다. 제한 저장소 장애는 503입니다.

가입·로그인·비밀번호 찾기 IP는 CSRF 검사 후 입력 검증 전부터 집계합니다. 비밀번호 재설정은 IP 한도 외에도 일회용 권한 확인 후 소비 전에 회원별 한도를 적용합니다. 429이면 권한은 소비되지 않습니다. 이메일 인증번호는 검증 전에 실패 횟수를 예약하고 실제 오답만 누적합니다. 로그인 비밀번호에는 이 예약 방식을 적용하지 않습니다. 잘못된 갱신은 IP별로 따로 제한하므로 유효한 세션의 한도를 사용하지 않습니다. 일반 조회·프로필 변경에는 적용하지 않습니다.

### 로그인 요청 제한과 비밀번호 잠금

| 정책      | 로그인 IP 요청 제한                              | 비밀번호 연속 실패                        |
| --------- | ------------------------------------------------ | ----------------------------------------- |
| 담당      | `RateLimitService`                               | `LoginFailureService`                     |
| 집계      | IP별 모든 로그인 요청                            | userId별 실제 비밀번호 불일치             |
| 기본 설정 | `RATE_LOGIN=100`, `RATE_LOGIN_SECONDS=60`        | `LOGIN_MAX_FAILED_ATTEMPTS=5` (양의 정수) |
| 거절      | 101번째부터 429 TOO_MANY_REQUESTS 및 Retry-After | 5번째 오답부터 403 PASSWORD_LOCKED        |
| 해제      | 첫 요청부터 60초 후                              | 잠금 후 비밀번호 변경·재설정 성공 시      |

IP 집계는 로그인 성공, 비밀번호 변경·재설정으로 초기화하지 않습니다. IP 한도를 넘으면 계정 검증 전에 429를 반환합니다. 등록된 계정도 IP가 바뀌면 IP 한도만 달라지고 연속 실패 횟수는 모든 서버에서 공유합니다.

- Redis `member-platform:<NODE_ENV>:login-failure:<userId>`에 정수만 저장합니다. 키가 없으면 0회입니다. 미가입·탈퇴, 요청 오류, CSRF 거절, DB·Redis·해싱 오류는 오답에 포함하지 않습니다. 별도 잠금 필드나 PostgreSQL 컬럼은 없습니다.
- 잠금 전 1~4회는 401 UNAUTHORIZED입니다. Lua에서 한도 미만일 때만 INCR하고 마지막 오답부터 잠급니다. 잠긴 계정은 올바른 비밀번호로도 로그인할 수 없습니다. 기존 세션·JWT와 UserStatus는 그대로 유지합니다.
- 잠금 전 비밀번호가 맞으면 CREATED는 인증 재개 시, ACTIVE는 세션 교체 시 잠금을 원자적으로 재확인하고 키를 삭제합니다. 마지막 오답이 먼저 처리되면 동시 로그인으로 새 세션이 발급되지 않습니다. 이메일 활성화 자체는 실패 횟수를 지우지 않습니다.
- PAUSED는 비밀번호가 맞으면 잠금 여부와 관계없이 403 ACCOUNT_PAUSED를 우선하고 재설정을 차단합니다. 비밀번호가 틀리면 동일한 오답 정책을 적용합니다. 정지·해제, role·프로필 변경, 갱신·로그아웃은 실패 횟수를 유지합니다.
- 회원이 비밀번호를 재설정하거나 탈퇴하면 DB 커밋 후 대상 회원 키만 삭제합니다. 저장 실패 시 유지됩니다. 커밋 후 Redis 장애로 503이 발생하면 비밀번호는 변경됐어도 잠금이 남을 수 있습니다.
- 실패 횟수와 잠금은 Redis 단독 관리이며 TTL이 없어 시간이 지나도 해제되지 않습니다. Redis 데이터 유실 시 초기화될 수 있고, PASSWORD_LOCKED 응답으로 계정의 잠금 상태를 외부에서 구분할 수 있습니다. 이 두 특성은 프로젝트에서 수용한 제약입니다.

### 비밀번호 입력과 저장

회원가입·로그인은 `password`, 재설정은 `newPassword`로 입력 원문을 보냅니다. `PUT /api/users/:userId`에 `password`를 포함하면 ADMIN도 400이며 다른 필드도 변경되지 않습니다.
로컬 루프백 테스트 외에는 HTTPS를 사용합니다. JSON 본문으로만 보내고 URL이나 로그에는 넣지 마세요.
클라이언트가 미리 해시한 값도 그대로 비밀번호로 처리되므로 기존 SHA-256 전처리를 제거하세요.

| 요청                          | JSON 본문 예시                                                                                                            |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| POST /api/auth/register       | `{"loginId":"demo@example.com","password":"  Example 한글 pass  ","name":"테스트","phone":"01012345678","role":"MEMBER"}` |
| POST /api/auth/login          | `{"loginId":"demo@example.com","password":"  Example 한글 pass  "}`                                                       |
| POST /api/auth/password/reset | `{"resetToken":"인증 후 받은 일회용 권한","newPassword":"새로운 비밀번호 example 2026"}`                                  |

가입과 변경은 유니코드 코드 포인트 15~128자입니다. 로그인 입력은 1~128자입니다.
공백과 유니코드를 허용합니다. 앞뒤 공백 제거, 대소문자 변환, 정규화, 잘라내기, 문자 조합 강제를 하지 않습니다.
빈 값, 잘못된 유니코드, 허용 길이 초과는 400입니다. 날짜는 ISO 8601 UTC 문자열입니다.

서버는 `argon2`의 비동기 Argon2id와 자동 무작위 Salt를 사용합니다.
memoryCost 19456 KiB, timeCost 2, parallelism 1, hashLength 32바이트로 생성한 PHC 문자열을 기존 `users.password`에 저장하고 `verify`로 대조합니다.
비밀번호 컬럼은 그대로 사용합니다. 네이티브 모듈이므로 대상 환경에서 루트 `pnpm install --frozen-lockfile`을 실행하세요.

### 회원 응답과 오류 처리

`GET /api/users`의 각 항목, `GET /api/users/:userId`와 `PUT /api/users/:userId`의 `data`는 아래 9개 필드만 반환합니다.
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
    "status": "ACTIVE",
    "createdAt": "2026-12-15T00:00:00.000Z",
    "updatedAt": "2026-12-16T00:00:00.000Z",
    "deletedAt": null
  },
  "error": null
}
```

이름·전화번호를 수정하거나 ADMIN이 기존과 같은 role을 보내면 **프로필만 갱신하고 기존 Access Token을 유지**하세요.
수정 응답으로 인증 상태 전체를 덮어쓰면 토큰을 잃게 됩니다. 다른 회원의 수정 결과는 대상 회원 캐시에만 반영하세요.

로그인 시 미가입 계정, 삭제 계정, 잠금에 도달하기 전의 비밀번호 불일치에는 모두 아래와 같은 응답을 반환합니다.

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
| 403  | PASSWORD_LOCKED       | 로그인을 중단하고 비밀번호 재설정을 안내합니다.                                                                            |
| 403  | ACCOUNT_PAUSED        | 이용 정지를 안내합니다. 정지 중에는 재설정할 수 없습니다.                                                                  |
| 403  | FORBIDDEN             | 인증 요청은 Origin·Content-Type를 확인하고 회원 요청은 권한을 확인합니다.                                                  |
| 404  | NOT_FOUND             | 접근 가능한 대상이 없거나 삭제되었습니다. 목록을 갱신합니다.                                                               |
| 409  | CONFLICT              | 이미 미탈퇴 계정이 사용하는 loginId입니다.                                                                                 |
| 429  | TOO_MANY_REQUESTS     | Retry-After에 지정된 초 동안 해당 요청을 중지합니다.                                                                       |
| 500  | INTERNAL_SERVER_ERROR | 예상하지 못한 서버 오류입니다. 처리 결과를 확인합니다.                                                                     |
| 503  | SERVICE_UNAVAILABLE   | Redis 장애나 DB 연결 오류입니다. 로그아웃으로 단정하지 말고 잠시 뒤 다시 시도합니다.                                       |

MEMBER가 타인의 정보를 수정·삭제하거나 본인 요청에 role을 포함하면 403입니다.

### 회원 조회와 토큰

사용자 목록의 `data`는 `{ items: [...], total, page, limit }`입니다.
기본 page=1, limit=20이며 limit은 최대 100입니다. userId 오름차순으로 조회하고 soft delete된 사용자는 제외합니다.
`GET /api/users?page=1&limit=10&keyword=kim`처럼 선택 항목 `keyword`를 한 번 보낼 수 있습니다. 이메일(loginId)·이름·전화번호 중 하나에 검색어가 포함되면 일치합니다. 대소문자를 구분하지 않고 앞뒤 공백을 제거하며 빈 값은 전체 조회입니다. `%`, `_`, `\`도 문자 그대로 검색합니다. 500자 초과 또는 NUL 문자는 400입니다. 권한과 검색 조건을 적용한 결과를 기준으로 total과 페이지를 계산합니다.
잘못된 ID·페이지·limit·알 수 없는 query는 400, 인증 실패는 401, 단건 대상이 없거나 삭제되었으면 404입니다.
허용하지 않은 본문 필드, 빈 값, 잘못된 이메일·전화번호·role도 400으로 거부합니다.

Bearer 인증은 JWT의 HS256 서명, issuer·audience(`member-platform`), type(`access`), 만료를 검증합니다.
이어 Redis의 활성 레코드와 JWT의 `userId`·`sessionHash` 및 세션 기한을 확인하고 PostgreSQL에서 삭제 여부와 ACTIVE 상태, 최신 role을 조회합니다.
프로필 수정은 세션에 영향을 주지 않습니다. 비밀번호를 변경하면 `passwordChangedAt`을 갱신합니다.
비밀번호 변경·실제 role 또는 상태 변경·탈퇴 시 대상 회원의 기존 쿠키와 JWT를 모두 무효화합니다. 다른 회원을 수정한 ADMIN의 세션은 유지됩니다.

### 이메일 인증 및 회원 상태

`VerificationModule`은 회원 활성화(ACCOUNT_ACTIVATION)와 비밀번호 재설정(PASSWORD_RESET)을 분리해 처리합니다. 요청과 응답 예시는 [FE 계약](docs/frontend-integration.md)을 참고하세요.
이메일은 `trim().toLowerCase()` 후 저장·조회·중복 검사·발송·요청 제한에 사용합니다. 점이나 +alias는 보존합니다.
공개 가입은 status를 받지 않으며 CREATED 회원을 생성합니다. 중복은 상태와 무관하게 409입니다. 잠금 전 비밀번호가 맞는 CREATED 로그인은 유효한 요청을 재사용합니다.
인증 대기 중에는 lastLoginAt을 갱신하지 않고 쿠키와 JWT도 발급하지 않습니다. PAUSED는 올바른 비밀번호 확인 후 403 ACCOUNT_PAUSED입니다.
ADMIN은 `PUT /api/users/:userId`로 ACTIVE ↔ PAUSED만 전환합니다. 본인 정지·MEMBER의 status 지정은 403, CREATED 전환은 409 INVALID_STATUS_TRANSITION입니다.
회원 상태 변경·비밀번호 변경·탈퇴 시 해당 회원의 세션과 남은 인증 요청을 폐기합니다. passwordChangedAt은 변경 이력 전용입니다.

| 설정                        | 기본값 | 의미                                                  |
| --------------------------- | ------ | ----------------------------------------------------- |
| VERIFICATION_SECRET         | 필수   | JWT 및 세션과 별도로 생성한 32바이트 이상 HMAC 비밀값 |
| VERIFICATION_TTL_SECONDS    | 3600   | 인증번호와 요청의 유효기간                            |
| VERIFICATION_RESEND_SECONDS | 60     | 발송 대기시간. 유효기간보다 짧아야 합니다.            |
| PASSWORD_RESET_TTL_SECONDS  | 600    | 재설정 전용 일회용 권한의 유효기간                    |
| VERIFICATION_MAX_ATTEMPTS   | 5      | 요청별 최대 실패 횟수                                 |

기존 Redis 연결에서 `member-platform:<NODE_ENV>:verification:` 아래 `current:ACCOUNT_ACTIVATION:<userId>`와 `request:<verificationId>`에 같은 절대 만료를 설정합니다.
숫자 6자리 원문은 메일에만 사용합니다. 사용자·목적·요청별 HMAC과 발급 당시 자격 증명에 대한 별도 HMAC을 기록합니다. 메일에는 요청 ID를 넣지 않습니다.
Lua로 재발송 시 요청과 번호를 교체하고, 검증 시 오답 횟수 갱신 또는 일회성 소비를 처리합니다. 번호를 바꿔도 누적 제한은 유지됩니다.
번호를 검증하고 소비한 뒤 회원 행을 잠그고 CREATED 및 발급 당시 자격 증명을 다시 확인합니다. ACTIVE 전환을 먼저 커밋한 후 Redis Lua에서 비밀번호 잠금 확인과 조건부 세션 교체를 함께 처리합니다. 이메일 인증은 비밀번호 연속 실패 횟수를 초기화하지 않습니다.

- 비밀번호 실패 횟수가 잠금 기준 미만이면 자동 로그인하고 `lastLoginAt`을 갱신합니다. 200 AUTHENTICATED와 Access Token, 세션 쿠키를 반환합니다.
- `LOGIN_MAX_FAILED_ATTEMPTS`에 도달했다면 403 PASSWORD_LOCKED를 반환합니다. 이메일 인증과 ACTIVE 전환은 완료됐습니다. 기존 세션과 `lastLoginAt`은 유지하고 새 세션·토큰·쿠키를 발급하지 않습니다. 비밀번호를 재설정한 뒤 다시 로그인하세요.

실패 1~4회는 400 INVALID_VERIFICATION_CODE, 5회째·만료·교체·소비된 요청은 400 VERIFICATION_EXPIRED입니다. 대기시간이나 누적 한도 초과 시 429 및 Retry-After를 따르세요.
활성화 메일 발송 실패 시 해당 요청만 폐기하고 503을 반환합니다. 가입을 반복하지 말고 로그인으로 복구하세요. 인증번호 소비 후 DB 저장 실패 시에도 로그인으로 다시 발급받습니다. 활성화 커밋 후 저장소 장애로 세션 발급이 실패했다면 복구 후 로그인하세요.
활성화·재발송 본문과 verificationId, codeHash, credentialBinding 및 VERIFICATION_SECRET은 로그에서 가립니다.

### 비밀번호 찾기와 변경 알림

1. `forgot`은 정규화한 loginId로 요청합니다. Redis의 `current:PASSWORD_RESET:<이메일 HMAC>`과 `request:<verificationId>`가 같은 시각에 만료됩니다. 미가입·탈퇴·정지 주소에도 같은 기한과 제한을 가진 요청을 만들지만 검증에 성공할 수 없습니다. CREATED와 ACTIVE에만 비동기로 발송합니다. 메일이 오지 않으면 60초 뒤 유효한 ID로 재발송하고, 만료 시 forgot으로 돌아가세요.
2. `verify`는 활성화와 IP 검증 한도를 공유합니다. 발송·누적 실패는 목적별로 나눕니다. Lua에서 번호 소비와 회원별 재설정 권한 교체를 함께 수행합니다. 32바이트 난수를 base64url로 인코딩한 resetToken은 응답으로 한 번 전달합니다. Redis에는 `reset:current:<userId>`와 `reset:token:<SHA-256>`에 해시와 권한 정보만 저장합니다. 두 키의 기본 TTL은 10분입니다.
3. `reset`은 입력 형식과 회원을 확인하고 Redis에서 현재 권한을 비교해 한 번만 소비합니다. newPassword는 가입과 동일한 15~128자 정책을 적용합니다. Argon2id 해싱 후 회원 행을 잠그고 상태와 발급 당시 자격 증명의 HMAC을 다시 확인합니다. password와 passwordChangedAt만 변경하고 CREATED는 유지합니다. 커밋 후 기존 세션과 두 목적의 요청 및 남은 재설정 권한을 폐기합니다. 자동 로그인하지 않습니다.
4. 권한 만료·교체·재사용은 400 INVALID_RESET_TOKEN입니다. 권한 소비 후 DB 저장에 실패하면 비밀번호는 유지되며 forgot부터 다시 진행해야 합니다. 커밋 후 Redis 폐기가 실패하면 503이어도 비밀번호는 바뀌었고 기존 세션이 남을 수 있습니다. 자동 재시도하지 말고 새 비밀번호로 로그인하세요. 정지·탈퇴 시에도 해당 사용자의 요청과 권한을 폐기합니다.

ADMIN도 타인의 비밀번호를 지정할 수 없습니다. 본인 이메일 인증 후 재설정을 완료하면 커밋 후 본인에게 변경 시각을 알립니다. 찾기와 변경 알림은 기존 MailService로 비동기 발송합니다. 실패는 민감정보 없이 기록하며 API 응답을 바꾸지 않습니다. 정상 종료 시 진행 중인 발송을 기다립니다. 강제 종료 시 발송 유실이 가능하며 별도 자동 재시도는 없습니다. [화면 흐름과 JSON 예시](docs/frontend-integration.md#비밀번호-찾기)를 참고하세요.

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
production에서는 세 변수 모두 필수입니다. 개발·테스트에서는 세 변수가 모두 없으면 메일 없이 앱을 시작할 수 있습니다. 일부만 설정하거나 발신 주소가 잘못되면
환경 검증에 실패합니다. 미설정 상태에서 활성화 메일 발송은 503이며 비동기 발송 실패는 내부에만 기록합니다.

```typescript
await this.mail.send({
  to: recipientEmail,
  subject: '이메일 인증',
  text: `인증번호는 ${code}입니다. 1시간 이내에 입력해 주세요.`,
});
```

`html`을 선택적으로 함께 전달할 수 있으며 HTML에 사용자 입력을 넣을 때는 호출자가 escape해야 합니다.
성공 시 `{ messageId }`를 반환합니다. 이는 Brevo의 접수 결과이며 수신함 도착을 보장하지 않습니다.
발송 시간 제한은 10초이며 제공자 오류·잘못된 응답·통신 실패는 제공자 상세 내용을 노출하지 않고 503으로 처리합니다.
중복 발송을 막기 위해 자동 재시도하지 않습니다. 공개 메일 발송 API는 제공하지 않습니다.
회원가입·비밀번호 찾기 인증번호와 변경 알림은 VerificationService에서 발송합니다.
단위 테스트에서는 HTTP 호출을 mock하므로 실제 이메일은 발송하지 않습니다.

### 브라우저 인증 흐름

회원가입과 로그인은 위 JSON 예시를 `Content-Type: application/json`으로 전송합니다.
가입과 CREATED 로그인은 이메일 인증이 필요합니다. 활성화 후 자동 로그인 또는 ACTIVE 회원의 일반 로그인이 성공하면 공개 프로필 9개 필드에 result, Access Token과 UTC 만료 시각을 더해 반환합니다.

```json
{
  "status": 200,
  "data": {
    "userId": 1,
    "loginId": "demo@example.com",
    "name": "테스트",
    "phone": "01012345678",
    "role": "MEMBER",
    "status": "ACTIVE",
    "createdAt": "2026-12-16T00:00:00.000Z",
    "updatedAt": "2026-12-16T00:00:00.000Z",
    "deletedAt": null,
    "result": "AUTHENTICATED",
    "accessToken": "<JWT>",
    "accessTokenExpiresAt": "2026-12-16T00:15:00.000Z"
  },
  "error": null
}
```

- Access Token은 메모리에만 저장합니다. 유효기간은 최대 15분이며 세션 만료가 더 빠르면 그 시각에 만료됩니다.
- 브라우저가 서명된 `member.sid` 쿠키를 보관합니다. HttpOnly, SameSite=Lax, Path=/, production에서는 Secure입니다. 로그인부터 30일 후 Redis와 동시에 만료됩니다. 별도 Refresh Token은 발급하지 않습니다.
- 가입·로그인·활성화·재발송·비밀번호 찾기 세 단계·갱신·로그아웃에 `credentials: 'include'`를 사용합니다. 쿠키를 JS에서 읽거나 수동 설정하지 않습니다. 해당 요청의 브라우저 Origin을 서버에서 허용하세요. 본문이 있으면 Content-Type: application/json을 사용합니다.
- `GET /api/auth/me`와 회원 API는 `Authorization: Bearer <JWT>`를 보냅니다. me는 본문 없이 요청하고 위 회원 수정 예시와 같은 공개 프로필 응답을 받습니다. 쿠키만 있으면 401이며 조회는 세션·토큰을 바꾸지 않습니다.

**새로고침 후 복구**는 다음 순서입니다. 예시는 성공 경로이며 오류는 위 표에 따라 처리합니다.

```js
const refreshed = await fetch('/api/auth/refresh', {
  method: 'POST',
  credentials: 'include',
});
if (!refreshed.ok) throw new Error(String(refreshed.status));
const { accessToken, accessTokenExpiresAt } = (await refreshed.json()).data;
const me = await fetch('/api/auth/me', {
  headers: { Authorization: 'Bearer ' + accessToken },
});
if (!me.ok) throw new Error(String(me.status));
const profile = (await me.json()).data;
```

`POST /api/auth/refresh`는 본문과 Bearer 없이 호출합니다. 응답 예시는 다음과 같습니다.

```json
{
  "status": 200,
  "data": {
    "accessToken": "<새 JWT>",
    "accessTokenExpiresAt": "2026-12-16T00:25:00.000Z"
  },
  "error": null
}
```

- 만료 직전 또는 보호된 요청의 401에서 한 탭 내 갱신 Promise를 공유하세요. 이미 다른 요청이 갱신했다면 최신 토큰을 사용하고 원래 요청은 한 번만 재시도합니다. refresh 자체의 401에는 재귀 호출 없이 로그인 화면으로 전환합니다.
- 다른 탭이 동시에 갱신해도 기존 JWT와 새 JWT는 각자 만료까지 유효합니다. 갱신은 세션 ID·만료와 쿠키를 바꾸지 않습니다. 재로그인이나 세션 폐기는 모든 이전 토큰에 즉시 적용됩니다.
- `PUT /api/auth/logout`은 본문·비밀번호·Bearer 없이 쿠키와 허용된 Origin을 보냅니다. 이미 만료·폐기된 세션도 `{"status":200,"data":{},"error":null}`입니다. 다른 로그인으로 교체된 세션이면 새 쿠키를 지우지 않습니다. 로그아웃 중 재로그인을 직렬화하고 늦게 도착한 갱신 결과는 버리세요. 성공 시 메모리와 사용자 캐시를 비웁니다. 503이면 서버 폐기가 확인되지 않았으므로 다시 시도하세요.

#### 같은 브라우저에서 로그인 요청이 겹치는 경우

- **서버가 보장하는 범위** — 사용자당 활성 세션은 하나입니다. 세션 교체 조건이 맞지 않거나 토큰 서명 후 최종 확인 시 이미 폐기된 요청은 401로 끝나며 `Set-Cookie`를 보내지 않습니다. 두 번째 로그인이 첫 요청의 최종 확인 뒤에 세션을 교체하면 두 요청 모두 200일 수 있습니다.
- **응답 순서의 한계** — 최종 확인 이후에는 네트워크 지연과 브라우저의 쿠키 적용 순서를 서버가 제어할 수 없습니다. 먼저 발급한 쿠키가 나중에 도착하면 브라우저에 만료 전이라도 사용할 수 없는 쿠키가 남을 수 있습니다. JS에서 이전 응답을 무시해도 HttpOnly 쿠키의 적용은 막을 수 없습니다.
- **FE 처리** — 가입·활성화·로그인·로그아웃 요청을 하나의 대기열로 직렬화하세요. 진행 중에는 버튼을 비활성화하고 Enter·연속 클릭의 중복 제출을 막습니다. 로그아웃 응답을 받은 뒤 다음 로그인을 시작하고, 여러 탭도 같은 쿠키를 사용하므로 탭 간 진행 상태를 공유하세요. 중복 로그인 401을 자동 재시도하거나 뒤늦은 실패로 최신 로그인 상태를 지우지 마세요. 모든 요청이 끝난 뒤 쿠키 복구가 필요하면 refresh → me 순으로 확인하고 refresh가 401이면 다시 로그인하세요.

### 환경 설정 및 마이그레이션

JWT_SECRET, SESSION_SECRET, VERIFICATION_SECRET은 각각 별도로 생성한 32바이트 이상의 비밀값을 사용합니다.
예제 파일의 빈 값을 그대로 두면 앱을 시작할 수 없습니다. 테스트는 전용 값을 주입합니다.
기존 ENCRYPTION_KEY는 사용하지 않습니다. JWT 비밀값을 바꾸면 기존 토큰은 무효화됩니다.

다음 명령은 `apps/be`에서 실행합니다. 기본값은 development의 `.env.dev`입니다.

```bash
pnpm migration:show
pnpm migration:run
# production은 명시적으로 환경을 선택합니다.
NODE_ENV=production pnpm migration:run
# 필요할 때만 최근 마이그레이션 한 건을 되돌립니다.
pnpm migration:revert
```

운영 빌드 산출물만 배포한 경우, 환경 변수를 주입하고
`NODE_ENV=production pnpm exec typeorm migration:run -d dist/database/data-source.js`를 사용합니다.
DB 접속 설정과 TLS 정책은 앱과 CLI가 동일한 함수를 사용합니다.
기존 마이그레이션 `RedisAuth1797408000000`은 `users.access_token`, `users.refresh_token`과 `user_refresh_sessions`를 삭제합니다.
사용자 행, loginId 고유 제약, role enum, 전화번호 제약, 날짜 컬럼과 users RLS는 유지합니다. BE는 소유자 또는 BYPASSRLS 전용 역할을 사용합니다.
기존 앱과 새 스키마는 호환되지 않습니다. 적용할 DB를 확인하고 백업한 뒤 이전 앱을 모두 중지하고 마이그레이션과 새 버전 배포를 진행하세요.
이 마이그레이션을 revert하면 비어 있는 세션 테이블과 nullable 토큰 컬럼만 복원됩니다. 삭제한 자격 증명은 복구되지 않으며 새 Redis 키도 자동 삭제되지 않습니다.
기존 쿠키와 JWT로는 인증할 수 없으므로 재로그인하세요.

**5차 이전 데이터 적용** — `AddUserStatus1797494400000`은 users 쓰기를 잠그고 탈퇴 행까지 정규화 결과를 먼저 검사합니다. 충돌 시 트랜잭션이 중단됩니다. 담당자와 해결 정책을 정한 뒤 재실행하세요. 자동 병합·삭제는 하지 않습니다.
기존 행도 NOT NULL 기본값 CREATED를 받습니다. 기존 ADMIN도 이메일 인증을 거쳐야 하며 수신 가능한 테스트 주소가 필요합니다. 이전 세션만으로는 접근할 수 없습니다. down은 status 및 enum만 제거하며 이메일 대소문자는 복원할 수 없습니다.
공유 DB와 Redis는 임의 초기화하지 마세요. 아래 초기화 절차는 이번 마이그레이션의 필수 단계가 아닙니다.

### 탈퇴 이메일 재사용 마이그레이션

`AllowEmailReuseAfterWithdrawal1798156800000`은 기존 전체 UNIQUE 제약을 `users_live_login_id_unique` 부분 UNIQUE 인덱스로 교체합니다. `deleted_at IS NULL`인 행만 이메일 중복을 금지하고 기존 회원 데이터는 수정하지 않습니다. 새 Backend와 함께 적용해야 재가입 사전 검사도 바뀝니다.

동일 이메일의 탈퇴 이력과 신규 계정이 공존하면 전체 UNIQUE로 되돌릴 수 없으므로 down은 데이터를 수정하지 않고 중단합니다. 롤백을 위해 회원을 자동 삭제하거나 이메일을 변경하지 않습니다.

### 개발용 회원과 세션 초기화

기존 AES 암호문은 변환하지 않습니다. 이전 암호문으로는 로그인할 수 없습니다.
새 개발 환경은 빈 전용 PostgreSQL DB에 위 마이그레이션을 적용하고 빈 Redis DB를 연결하면 됩니다.
기존 로컬 테스트 환경을 비우려면 BE를 중지하고 다음 두 저장소를 함께 정리합니다. **아래 명령은 모든 회원과 삭제 계정까지 제거하므로 공유·운영 환경에서는 실행하지 마세요.**

1. 전용 개발 DB에 접속한 SQL 클라이언트에서 대상 확인 후 실행합니다. 새 마이그레이션 적용 후 users만 초기화하며 스키마와 마이그레이션 이력은 유지합니다.

   ```sql
   SELECT current_database(), current_user, inet_server_addr(), inet_server_port();
   TRUNCATE TABLE public.users RESTART IDENTITY;
   ```

2. 로컬 개발 Redis의 호스트·포트·DB 번호가 앱과 같은지 확인합니다. 아래는 로컬 기본값이며 개발 세션 접두어만 대상으로 합니다.

   ```bash
   for prefix in active session verification; do
     redis-cli -h 127.0.0.1 -p 6379 -n 0 --scan --pattern "member-platform:development:$prefix:*" |
       while IFS= read -r key; do
         redis-cli -h 127.0.0.1 -p 6379 -n 0 UNLINK "$key"
       done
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
비밀번호 변경, Redis 세션, DB 제약과 RLS, 실패 시 rollback 및 migration up/down을 검사합니다.
실제 Supabase 연결과 네트워크·연결 풀의 동시성 검증을 대체하지는 않습니다.

참고: [NestJS 11 JWT 인증](https://docs.nestjs.com/v11/techniques/authentication),
[TypeORM 마이그레이션](https://typeorm.io/docs/migrations/setup/),
[Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).

### 실제 개발 DB 및 HTTP 검증

```bash
# apps/be에서 실행합니다. 먼저 build 및 migration:run을 완료해야 합니다.
pnpm test:live
# 격리 환경에서만 일시적으로 활성화해 동시 생성·승급 및 세션 폐기까지 검사합니다.
OPS_API_ENABLED=true OPS_API_KEY="$(openssl rand -hex 32)" pnpm test:live
# 검증 완료 후 같은 Nest 서버를 127.0.0.1:3001에서 유지하려면
pnpm test:live --keep-running
# 포트를 변경하려면
LIVE_TEST_PORT=3002 pnpm test:live
```

`test/verify-user-live.cjs`는 전용 개발 PostgreSQL·Redis와 실제 Nest HTTP 서버를 사용합니다. `DB_POOL_SIZE`는 2 이상이어야 합니다.
Dashboard 5개 경로의 ADMIN·MEMBER·미인증 응답과 잘못된 조회 조건도 검사합니다. 세 시뮬레이션 모드는 비활성 시 정상 조회를, 활성 시 500 및 100ms 지연 동작을 검사합니다.
제한 키는 실행별로 분리해 각 시나리오 전에 정리하고 종료 시 제거합니다.
MailService를 테스트 프로세스에서 대체하므로 --keep-running에서도 실제 메일은 발송되지 않습니다. 가입·인증 재개·동시 활성화·정지·해제, 가입 중복 경쟁, 동시 로그인·갱신, 지연 로그아웃, 실제 권한 변경, 탈퇴와 활성 세션 폐기를 확인합니다.
비밀번호 찾기 응답의 일관성, 동시 검증·재설정, 변경 알림, 이전 토큰·쿠키 거부와 새 비밀번호 로그인도 확인합니다.
별도 연결의 `FOR UPDATE NOWAIT`로 Argon2id 처리 시점에 회원 행이 잠겨 있지 않은지 확인합니다.
가입·로그인·수정 시 테스트 프로세스에서 저장 직후 예외를 주입해 500과 롤백을 검사하고 원래 메서드를 복구합니다.
실행마다 고유한 이메일을 사용하며 이번 실행에서 만든 회원만 ADMIN으로 승격하거나 물리 삭제하고, 연결된 세션과 행이 남지 않았는지 확인합니다.
`test/reports/user-live.latest.json`에는 검사 이름, 상태와 결과, 정리 내역을 기록합니다. 응답 본문과 오류 원문은 저장하지 않습니다.
`--verify-redis-restart` 옵션은 프로젝트의 로컬 Docker Compose Redis를 실제 재시작하므로 전용 환경에서만 사용합니다.

### Postman 컬렉션

[User API 컬렉션](postman/user-api.postman_collection.json)을 Postman의 **Import**로 가져오세요.
01~08은 별도 Environment 파일 없이 사용할 수 있습니다. 컬렉션의 **Variables**에서 `baseUrl`을 확인하세요.
기본 주소는 `http://127.0.0.1:3001`입니다. `appOrigin`을 BE의 APP_ORIGIN에 맞추세요.
현재 95개 요청입니다. 09 폴더는 [별도 설정](#postman-09-폴더) 후 선택적으로 실행합니다. 가입·활성화는 수동 진행하세요. 실제 메일은 승인된 테스트 환경에서만 발송하고 자동 회귀에는 메일 대체가 적용된 E2E 또는 test:live를 사용하세요.

1. Cookie Jar를 켜고 loginId와 otherLoginIdOverride에 서로 다른 테스트 수신 주소, passwordPlain과 newPasswordPlain에 전용 비밀번호를 입력하세요.
2. 01에서 가입 후 메일의 6자리를 verificationCode에 넣고 활성화하세요. 두 번째 가입에도 같은 절차가 필요합니다. 07은 활성화 전 재개·재발송 전용입니다. 자동 로그인 성공 시 userId·accessToken을 저장하고 두 번째 회원은 otherUserId를 저장합니다. 활성화가 403 PASSWORD_LOCKED이면 소비된 인증 정보만 지웁니다. 08에서 비밀번호를 재설정하세요.
3. 02~06을 순차 검증합니다. 04는 기존 ADMIN 설정 시에만 실행하며 해당 관리자의 이전 세션을 폐기합니다. 06은 첫 계정을 soft delete합니다. 두 번째 계정은 남습니다.
4. 08은 별도 테스트 계정의 비밀번호를 바꿉니다. recoveryLoginId를 설정하고 찾기 요청 후 메일 번호를 resetCode에 입력하세요. 재발송은 선택 사항입니다. 번호 확인 후 newPasswordPlain을 확인하고 재설정을 실행하세요. 새 찾기 성공 시 이전 토큰·만료 시각·번호를 지우고 resetAccount에 정규화한 주소를 보관합니다. 찾기·재발송 실패 시 기존 값은 유지합니다. 주소가 바뀌면 후속 요청을 건너뛰므로 찾기부터 다시 진행하세요. 재설정 성공 시 임시 변수는 모두 제거됩니다. 직접 입력한 주소와 비밀번호는 사용 후 지우세요.
5. 전용 서버에서 오류 폴더를 연속 실행하려면 RATE_REGISTER=30 등으로 조정하세요. 기본 설정에서는 429의 Retry-After를 따릅니다. 실행 후 비밀번호·인증번호·토큰·쿠키를 공유하지 마세요.
6. `10. Dashboard`는 독립 실행합니다. 01과 04에서 각각 ACTIVE MEMBER와 ADMIN으로 로그인해 유효한 accessToken과 adminAccessToken을 준비하세요. 03 요청은 dashboardDays(기본 7), 07·08은 dashboardLimit(기본 5)을 사용합니다. 폴더 단위로 실행하면 12개 요청에서 공개 필드, 집계 합계, 입력·권한 오류를 확인합니다.
7. `11. Dashboard Simulation`은 `DEMO_MODE_ENABLED=true` 서버와 유효한 `accessToken` 또는 `adminAccessToken`으로 실행합니다. 요약 요청의 즉시 오류, 지연 성공, 지연 오류, 범위 위반, 헤더 제거 후 복구를 순서대로 확인합니다.

### 공통 날짜 컬럼 및 soft delete

모든 엔티티는 `src/common/entities/base.entity.ts`의 `BaseEntity`를 상속합니다.
향후 작업 규칙은 저장소 루트 [AGENTS.md](../../AGENTS.md)에 기록했습니다.
`User`에 공통 컬럼을 적용합니다. 인증 세션은 Redis에서 관리합니다.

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

삭제는 `deletedAt`을 기록한 뒤 커밋 후 Redis 세션을 폐기합니다.
사용자 행은 남고 일반 TypeORM 조회에서는 자동 제외됩니다.
삭제된 사용자는 로그인과 기존 토큰 인증 모두 401이며 ADMIN 수정·삭제 대상에서도 404입니다.
미탈퇴 행의 이메일에만 부분 UNIQUE 인덱스를 적용합니다. 탈퇴한 이메일로는 새 userId의 MEMBER·CREATED 계정으로 재가입하고 이메일 인증을 다시 진행합니다. 이전 탈퇴 기록·사유는 보존하며 기존 권한과 인증 정보는 복원하지 않습니다. 복구 API는 제공하지 않습니다.
세션은 임시 자격 증명 기록이므로 로그아웃·회원 삭제 시 물리 삭제합니다.
사용자 도메인 행의 soft delete와 세션의 자격 증명 폐기 정책은 구분합니다.

## Redis 세션 관리

Dashboard와 공통 Bearer 인증은 DB 회원 조회 후 최초 요청의 userId·sessionHash를 Redis에서 재검증합니다. 그 사이 폐기·교체된 세션은 401, Redis 검사 장애는 503이며 새 로그인 세션을 삭제하지 않습니다. Dashboard 인증 확인용 회원 조회는 한 번입니다.

`test/dashboard-session.e2e-spec.ts`의 기본값은 PGlite와 세션 대역입니다. URL만 있거나 `PR15_USE_REAL_DATABASE=false`이면 외부 PostgreSQL에 접속하지 않습니다. 실제 DB는 `PR15_USE_REAL_DATABASE=true`와 `PR15_TEST_DATABASE_URL`을 함께 지정한 경우에만 허용합니다. 기존 `DB_CONNECTION_STRING`은 사용하거나 대체 연결하지 않습니다.

실제 DB 대상은 `127.0.0.1`, 포트 49152~65535, 사용자 `pr15_test`, DB 이름 `pr15_test_<소문자 hex 32자리>`로 제한합니다. 비밀번호는 실행 전용 임의 값이며 URL의 쿼리·fragment는 금지합니다. 기존 서버를 가져오는 옵션이 아닙니다. 테스트가 로컬 Docker daemon과 캐시된 `postgres:17` 이미지로 **새 일회성 컨테이너를 직접 생성**합니다. 포트가 이미 사용 중이면 실패하며 기존 DB에 접속하지 않습니다. 원격 Docker daemon·기존 컨테이너·호스트 데이터 마운트는 허용하지 않습니다.

실행별 무작위 소유 라벨과 생성 ID·루프백 포트 바인딩을 확인하고, 연결 후 READ ONLY 트랜잭션에서 실제 DB·사용자·DB 소유자·서버 주소/포트 및 사용자 객체·추가 스키마 부재를 확인합니다. 이 모든 확인 뒤에만 기존 마이그레이션을 실행합니다. Nest 초기화까지 성공해야 정리를 허용합니다. 매 테스트 전과 종료 시 같은 DB 연결의 트랜잭션에서 실행별 식별자, DB·소유자·사용자, 주소·포트와 추가 스키마 여부를 재검증한 뒤 users만 초기화합니다. 설정 거부·대상/소유권 확인 실패·초기화 실패에는 데이터 삭제 SQL을 실행하지 않고 열린 연결과 직접 소유한 일회성 자원만 닫습니다. 오류에는 URL·비밀값을 출력하지 않습니다.

루트에서 전용 값을 프로세스에만 주입하여 실행합니다. URL을 출력하거나 저장하지 마세요. PostgreSQL 컨테이너는 테스트가 생성·정리하며 기존 서버 URL은 사용할 수 없습니다. 실제 Redis를 사용할 경우에도 별도로 직접 생성한 전용 로컬 일회성 Redis만 `AUTH_TEST_REDIS_URL`에 지정합니다. Redis namespace는 실행별 무작위 값으로 유지합니다.

```bash
PR15_USE_REAL_DATABASE=true PR15_WITH_OPS=1 \
  PR15_TEST_DATABASE_URL="postgresql://pr15_test:$(openssl rand -hex 32)@127.0.0.1:55439/pr15_test_$(openssl rand -hex 16)" \
  AUTH_TEST_REDIS_URL="${AUTH_TEST_REDIS_URL:?전용 Redis URL을 설정하세요}" \
  pnpm --filter @member-platform/be test:e2e --runInBand dashboard-session
# 안전 거부 경로는 실제 잘못된 DB에 연결하지 않고 모의 객체로만 검증합니다.
pnpm --filter @member-platform/be test:e2e --runInBand dashboard-database
```

`PR15_WITH_OPS=1`로 운영자 API와 Dashboard의 통합 사례 8개를 추가합니다. G1~G7의 경합은 최초 인증 성공 후 DB 조회 전 신호로 제어합니다. Redis 장애 검증은 메서드 예외 주입입니다.

`SessionModule`은 `cookie-parser`로 서명 쿠키를 검증하고 `redis` 클라이언트로 직접 세션을 관리합니다.
사용자별 키 `member-platform:<NODE_ENV>:active:<userId>`에 `userId`, 무작위 세션 ID의 SHA-256 해시인 `sessionHash`, 절대 만료 시각 `expiresAt`(Unix 밀리초)을 저장합니다.
쿠키에만 사용자 번호와 32바이트 무작위 ID를 서명해 전달합니다. JWT나 JSON 응답에 쿠키용 ID를 넣지 않습니다.
로그인은 회원 행을 잠그고 비밀번호 해시를 재검증할 때 현재 세션 해시를 읽습니다. DB 커밋 후 Redis Lua에서 이 해시가 여전히 일치할 때만 `SET ... PXAT`으로 교체합니다. 기존 세션이 없었다면 키가 여전히 비어 있어야 합니다. 활성화도 회원 행 잠금 중 관찰한 이전 세션만 교체합니다.
교체 후 DB 사용자·비밀번호·권한을 재확인하고 JWT 서명 후 쿠키를 넣기 직전에 Redis 세션을 확인합니다. 폐기도 Lua에서 해시 비교와 삭제를 한 번에 처리합니다.
Bearer 인증은 회원 상태·권한 조회 후에도 최초 인증한 userId·sessionHash를 다시 확인합니다. 조회 중 승급·재로그인으로 세션이 교체되면 이전 요청은 401이며 새 세션을 폐기하지 않습니다.

**저장소 간 부분 실패**에 주의하세요. Argon2id는 행 잠금 밖에서 실행하고 로그인은 잠금 후 해시를 다시 대조합니다.
가입·활성화·로그인 DB 커밋 후 Redis 쓰기가 실패하면 503이지만 회원이나 로그인 시각은 반영됐을 수 있습니다. 회원가입을 반복하기 전에 로그인을 시도하세요.
실제 role 변경(운영자 승급과 회원 수정 API)은 행 잠금 중 대상 세션을 읽고 해시가 일치하는 세션만 먼저 폐기한 뒤 DB에 반영합니다. Redis 폐기 실패 시 권한은 유지되며 복구 후 재시도할 수 있습니다. 세션 폐기 뒤 DB 롤백 시 세션은 복원되지 않습니다. 동시 승급은 같은 행 잠금으로 직렬화하며 지연된 로그인은 세션 해시 비교와 잠금 후 최신 권한 재검증으로 거부합니다. 비밀번호·상태 변경과 탈퇴만 수행할 때에는 기존대로 DB 커밋 후 대상 세션을 폐기합니다.
커밋 후 삭제 오류는 503이며 프로세스 종료나 네트워크 단절로 두 저장소의 반영 결과가 달라질 수 있습니다.
Redis 장애 중 인증을 차단해도 복구 시 예전 세션이 살아 있을 수 있습니다. 실제 role 변경은 커밋 전에 기존 세션 폐기를 완료합니다.
서비스 재개 전에 DB 반영 여부를 확인하고 해당 사용자 세션을 확인·폐기하거나 재로그인으로 교체하세요. 삭제된 사용자는 DB 검사로도 차단됩니다.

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
TRUST_PROXY_HOPS=0
```

- 모든 인스턴스에서 Redis, DB, NODE_ENV와 JWT_SECRET·SESSION_SECRET을 공유합니다. 같은 환경의 독립 서비스는 Redis DB를 분리합니다.
- 기존 `SESSION_TTL_SECONDS`와 `SESSION_REMEMBER_TTL_SECONDS`는 읽지 않습니다. 만료는 고정입니다.
- 프록시를 사용할 때 실제 신뢰 구간 수만큼 `TRUST_PROXY_HOPS`를 지정하고 외부의 직접 접근을 차단합니다.
- Redis 초기 연결과 명령 제한은 5초입니다. 초기 접속 실패 시 기동하지 않으며 이후 연결 장애에는 재접속합니다. 인증에 메모리 대체 저장소를 쓰지 않습니다.
- HTTP 요청 종료 후 연결을 닫습니다. `/health/*`는 세션 조회를 하지 않으며 Readiness는 Redis를 검사하지 않습니다.

```bash
# apps/be에서 전용 테스트 Redis를 사용합니다.
AUTH_TEST_REDIS_URL=redis://127.0.0.1:6379/14 SESSION_TEST_REDIS_URL=redis://127.0.0.1:6379/15 pnpm test:e2e --runInBand
```

기본 E2E는 테스트 저장소를 주입합니다. 첫 변수는 인증 HTTP 테스트에 Redis를 연결하고 두 번째 변수는 인스턴스 간 공유·재접속·고정 만료·연결 종료 검증을 활성화합니다.
`pnpm test:shutdown`은 개발 DB와 Redis가 모두 필요합니다.

## 회원 관리·Dashboard Seed CLI

개발·시연용 MEMBER만 생성하는 Backend 전용 CLI입니다. API, Redis, 메일 모듈을 시작하지 않으므로 이메일·인증번호·세션을 생성하지 않습니다. 신규 테이블·컬럼·마이그레이션도 없습니다. 실제 로그인은 별도 가입한 회원과 기존 ADMIN으로 진행하세요.

### 설정과 실행

기존 환경 로딩과 DB/TLS 설정을 사용합니다. 기본 환경은 development(`apps/be/.env.dev`), `NODE_ENV=test`는 `.env.test`입니다. 프로세스 환경변수가 파일보다 우선합니다. production과 그 외 환경에서는 실행을 거부합니다.

사용할 **개발 전용 DB**의 기존 마이그레이션 적용 상태와 접속 대상을 먼저 확인하고 해당 환경 파일에 다음을 설정하세요.

```dotenv
SEED_ENABLED=true
# DB_CONNECTION_STRING 경로의 실제 DB 이름. Supabase 기본 이름은 postgres입니다.
SEED_DB_NAME=postgres
# Supabase 직접 연결 예시. 실제 개발 프로젝트의 값으로 지정하세요.
SEED_DB_HOST=db.YOUR_PROJECT_REF.supabase.co
SEED_DB_PORT=5432
SEED_DB_USER=postgres
SEED_DB_PROJECT_REF=YOUR_PROJECT_REF
```

기본값은 실행 비활성입니다. `SEED_ENABLED`는 정확히 `true`여야 합니다. `SEED_DB_NAME`과 접속 URL 및 실제 연결된 DB 이름을 비교합니다. 추가로 `SEED_DB_HOST`, `SEED_DB_PORT`(미지정 시 5432), `SEED_DB_USER`를 URL의 호스트·포트·전체 접속 사용자명과 대조합니다. Supabase는 `SEED_DB_PROJECT_REF`도 필수이며 직접 연결·Dedicated Pooler는 `db.<ref>.supabase.co`, Shared Pooler는 `<role>.<ref>` 사용자명의 ref와 일치해야 합니다. 로컬 PostgreSQL에서는 프로젝트 ref를 비워둡니다. 호스트를 우회할 수 있는 URL query는 거부하며 기존 TLS 관련 query만 허용합니다. 기존 `DB_CONNECTION_STRING`, `DB_SSL`, CA, 풀 설정 검증도 유지합니다. 이 값들은 DB URL에서 자동 복사하지 말고 개발 프로젝트를 직접 확인한 뒤 명시하세요. 연결 문자열과 비밀번호는 출력하지 않습니다.

루트에서 실행합니다. 빌드는 필요하지 않습니다.

```bash
pnpm --filter @member-platform/be seed
pnpm --filter @member-platform/be seed --count=500
pnpm --filter @member-platform/be seed:clear
pnpm --filter @member-platform/be seed:reset --count=1000
# 테스트 환경 설정 사용
NODE_ENV=test pnpm --filter @member-platform/be seed --count=20
```

`count`는 1~10,000의 정수이며 기본 1,000입니다. `seed`는 지정된 번호 범위의 없는 회원만 생성합니다. 같은 수로 반복하면 기존 Seed를 수정하지 않고 건너뜁니다. 작은 count로 다시 실행해도 기존 Seed를 삭제하지 않습니다. 수량·비율·기준일을 새롭게 맞추려면 `seed:reset --count=...`를 사용하세요. 날짜 분포는 생성 시점 기준이므로 오래된 Seed도 reset으로 갱신합니다. `clear`는 count를 받지 않으며 소유가 검증된 전체 Seed만 물리 삭제합니다.

개발용 Supabase에서도 실행할 수 있습니다. 개발 전용 프로젝트의 연결 문자열을 `.env.dev`에 직접 입력하고 `DB_SSL=true`, 기존 CA 검증을 유지한 채 위 설정을 적용하세요. 대상 DB의 스키마가 준비되어 있어야 하며 CLI는 마이그레이션을 자동 실행하지 않습니다. Shared Pooler는 호스트만으로 프로젝트를 구분할 수 없습니다. Connect 화면의 실제 Pooler 호스트를 `SEED_DB_HOST`에, `postgres.<ref>` 또는 `<role>.<ref>` 전체를 `SEED_DB_USER`에, 같은 프로젝트 ref를 `SEED_DB_PROJECT_REF`에 지정하세요. 세션 모드는 포트 5432, 트랜잭션 모드는 6543이므로 `SEED_DB_PORT`도 일치시킵니다. Dedicated Pooler는 직접 연결과 같은 호스트·사용자명에 포트 6543을 사용합니다. [Supabase 공식 연결 안내](https://supabase.com/docs/guides/database/connecting-to-postgres)를 참고하세요. 작업 후 `SEED_ENABLED=false`로 되돌리세요. 공유 DB에서 다른 개발자와 함께 사용할 경우 실행 및 소유 기록 관리를 사전에 조율하세요.

### 데이터 분포

- 기본 1,000명: ACTIVE 800 / CREATED 150 / PAUSED 50, 모두 MEMBER·`deletedAt=null`. 다른 수량은 최대 나머지 방식으로 80/15/5 비율에 가깝게 반올림합니다.
- 한국 성씨·이름 조합, 정규화된 `seed-user-00001@member.invalid` 형식 이메일, `000`으로 시작하는 합성 숫자 전화번호를 사용합니다. 실제 회원 정보는 사용하지 않습니다.
- 회원마다 폐기되는 별도 암호학적 임의 비밀번호를 만들고 기존 `AuthCryptoService.hash`의 Argon2id 정책으로 해시합니다. 동시에 최대 2개를 계산한 후 트랜잭션을 시작합니다. 원문을 저장하거나 출력하지 않습니다.
- 서울 기준 오늘 포함 90일 내 가입 시각: 최근 증가 추세, 주말 감소, 날짜별 흔들림, 집중·저조·0명 날짜의 간단한 가중치를 사용합니다. 2명 이상이면 오늘·어제 가입을 보장합니다. 소규모 생성에서는 모든 분포 특성을 담지 못할 수 있습니다.
- CREATED의 마지막 로그인은 null입니다. 나머지는 주로 최근 30일, 일부는 그보다 오래된 시각을 사용합니다. 첫 ACTIVE에는 오늘 로그인을 보장합니다. PAUSED도 과거 로그인 기록을 가집니다.
- 모든 시각은 현재 이하이며 수정·비밀번호 변경·로그인은 가입 이후입니다. 기존 timestamptz 저장 정책을 따릅니다. Dashboard는 기존 서울 기준 집계 SQL로 이 데이터를 그대로 조회합니다.

완료 출력은 요청·생성·기존 Seed·건너뜀·삭제 건수, 남은 Seed의 상태별 인원, 오늘·어제 가입과 오늘 로그인 수, 실행 시간(ms)입니다. 중복 충돌은 건수와 함께 실패로 보고하며 전체 작업을 취소합니다. 개별 비밀번호나 인증 정보는 출력하지 않습니다. `existingSeed`는 전체 소유 Seed 수이며 `skipped`는 이번 요청 번호 범위에서 건너뛴 수입니다. 기존 1,000명에 `--count=500`으로 실행하면 requested=500, existingSeed=1000, skipped=500입니다.

### 기존 회원 보호와 소유 기록

소유 기록은 Git에서 제외한 `apps/be/.seed/<DB 식별값 SHA-256>.json`에 저장합니다(디렉터리 0700, 파일 0600). 식별값은 정규화된 호스트·포트·DB 이름·전체 접속 사용자명으로 구성하며 **DB 비밀번호와 TLS query를 제외**합니다. 따라서 비밀번호만 변경해도 같은 파일을 사용합니다. 연결 문자열·비밀번호 원문·비밀번호 해시 자체를 저장하지 않으며 정확한 이메일, 가입 시각, 해시의 SHA-256 지문을 기록합니다. 호스트·포트·사용자명 변경(직접 연결↔Pooler 전환 포함)은 다른 식별값이 되므로 아래의 명시적 이전 절차를 사용하세요. 작업 폴더를 옮길 때도 소유 파일을 보존하고 백업은 Git에 올리지 마세요.

이전 버전의 URL 전체 지문으로 만든 파일이 있다면 해당 파일을 백업하고 파일명에서 `.json`을 제외한 64자리 hex를 `SEED_LEGACY_TARGET_FINGERPRINT`에 한 번 지정하세요. 예: `SEED_LEGACY_TARGET_FINGERPRINT=<기존 파일명 64자리> pnpm --filter @member-platform/be seed`. 기존 DB 비밀번호는 필요하지 않습니다. 현재 대상 검증을 먼저 통과한 뒤 기존 파일의 target·형식과 DB 행의 MEMBER 권한·가입 시각·비밀번호 해시 지문을 기존과 동일하게 검증합니다. 두 파일을 잠그고 기존 기록을 보존한 채 새 식별값의 파일을 커밋 전에 기록합니다. 실패 시 기존 행과 기존 파일은 유지됩니다. 자동 파일 탐색이나 이메일만으로 소유권을 복구하지 않습니다. 새 소유 파일이 이미 있거나 지정 파일이 없거나 검증에 실패하면 중단합니다. 성공 후 해당 이전 환경변수를 제거하세요. 기존 파일은 백업으로 보관하며 이전 버전 CLI를 다시 실행하지 마세요.

삭제는 기록의 정확한 이메일 후보만 조회하고 MEMBER 권한·생성 시각·해시 지문을 모두 대조한 뒤 행 잠금 상태에서 검증된 PK로만 수행합니다. 이메일 부분 문자열이나 도메인 일치만으로 삭제하지 않습니다. 소유 기록이 없는 동일 이메일, 다른 비밀번호·가입 시각, ADMIN 승급이 확인되면 기존 행을 보존하고 전체 작업을 취소합니다. 변경된 Seed의 자동 강제 정리는 제공하지 않습니다. Seed 화면에서 이름·전화번호·상태를 수정하거나 탈퇴한 행은 소유 증명이 유지되면 정리할 수 있습니다.

삽입·삭제는 하나의 DB 트랜잭션으로 처리하며 전체 테이블 삭제·TRUNCATE·시퀀스 초기화·기존 행 덮어쓰기를 하지 않습니다. PostgreSQL advisory lock과 소유 파일의 배타적 lock으로 중복 CLI 실행을 막습니다. 별도 체크아웃이나 소유 기록을 잃은 실행은 이메일 충돌로 중단합니다.

소유 기록은 DB 커밋 **전** 임시 파일 쓰기·fsync·원자적 rename으로 보존합니다. reset은 이전·새 지문을 함께 기록하여 DB 롤백이나 커밋 직후 종료 시에도 소유 증명을 유지합니다. 미생성 행의 기록은 삭제 근거가 되지 않습니다. DB와 파일 사이에 분산 트랜잭션은 없으므로 소유 파일을 외부에서 수정·삭제하지 마세요. 비정상 종료로 `.lock`이 남으면 해당 Seed 프로세스가 완전히 종료되었는지 확인한 후 그 lock 파일만 수동 제거하여 재실행하세요. 정상 종료 시 DB 연결과 lock을 해제합니다.

검증은 격리 PGlite에서 실제 마이그레이션·TypeORM·Argon2id·Dashboard SQL을 사용합니다. 공유 Supabase/실제 개발 DB에는 실행하지 않습니다. PGlite는 연결을 직렬 처리하므로 실제 다중 PostgreSQL 연결의 경쟁 실행 검증은 별도입니다.
