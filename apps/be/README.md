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
DB 관련 환경 변수는 아래 설정을 사용합니다. 인증 기능은 구현하지 않았습니다.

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
엔티티·Repository·마이그레이션·테이블·DB 스키마는 생성하지 않았습니다.
향후 엔티티는 해당 기능 모듈의 `TypeOrmModule.forFeature()`로 등록할 수 있습니다.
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

## Redis 세션 / 자동 로그인 연동 기반

`SessionModule`이 `express-session`과 `connect-redis`를 사용해 세션을 Redis에 저장합니다.
쿠키에는 서명된 세션 ID만 담으며 회원 ID·만료 시각은 서버에 보관합니다.
로그인 API와 회원 검증은 아직 구현하지 않았으며, 인증 없이 세션을 발급하는 공개 API도 없습니다.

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
- 일반 로그인은 브라우저 세션 쿠키와 기본 1일의 Redis TTL을 사용합니다. 브라우저의 세션 복원 기능은 세션 쿠키를 복구할 수도 있습니다.
- 자동 로그인을 선택하면 기본 30일의 영속 쿠키와 Redis TTL을 사용합니다. 브라우저를 다시 열어도 유효한 쿠키가 전송되면 세션을 복구할 수 있습니다.
- 두 만료 시간은 로그인 시점 기준으로 고정되며 조회나 사용만으로 연장하지 않습니다. TTL은 1~31536000초 범위입니다.
- 쿠키 이름은 `member.sid`이며 `HttpOnly`, `SameSite=Lax`, `Path=/`를 사용합니다. 프로덕션에서는 `Secure`를 강제하므로 HTTPS가 필요합니다.
- HTTPS를 종료하는 신뢰할 수 있는 프록시 뒤에서는 실제 구성에 맞춰 `TRUST_PROXY_HOPS`를 지정하세요(기본 0). 외부에서 프록시를 우회해 BE에 접근하지 못하도록 구성해야 합니다.
- Redis 키는 `member-platform:<NODE_ENV>:session:<sessionId>`입니다. 같은 환경의 여러 배포가 Redis를 공유한다면 별도 Redis DB/인스턴스로 분리하세요.
- 익명 요청은 세션을 생성하지 않습니다. 세션 저장·조회·삭제 장애는 503으로 처리하며 메모리 저장소로 대체하지 않습니다.
- Redis 초기 접속은 5초 제한이며 실패하면 서버 기동이 실패합니다. 실행 중 연결이 끊기면 재연결을 시도하고, 오프라인 명령 대기는 비활성화했습니다. 명령 제한 시간은 5초입니다.
- HTTP 요청이 종료된 후 Redis 연결을 닫습니다. `/health/*`는 세션 조회를 거치지 않으며 Readiness가 Redis 상태를 검사하지는 않습니다.

추후 인증 모듈에서 `SessionModule`을 import하고, **비밀번호 등 자격 증명 검증을 마친 후** 다음 서비스를 호출하세요.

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
