# Member Platform

회원가입·로그인·회원관리 애플리케이션을 개발하기 위한 pnpm Workspace 초기 환경입니다.
NestJS 백엔드는 회원가입 이메일 인증, 로그인, 세션 갱신과 회원 관리를 제공합니다. FE와 Electron은 별도로 개발합니다.

개발 서버에서 [Swagger UI](http://127.0.0.1:3000/api/docs)와 [OpenAPI JSON](http://127.0.0.1:3000/api/docs-json)을 제공합니다. 인증 요청 전 [Backend Swagger 설정](apps/be/README.md#swagger--openapi)을 확인하세요.

## 개발 환경

- Node.js 24.14.0 이상, 24.x 계열
- pnpm 12.23.0 (`packageManager`에 고정)
- Electron 실행에는 데스크톱 GUI 환경이 필요합니다.

TypeScript는 NestJS CLI·Jest·ESLint 도구와 함께 사용할 수 있는 5.9.3으로 통일했습니다.
NestJS는 현재 Node 환경에서 CLI와 schematics까지 호환되는 11 계열을 사용합니다.
패키지별 직접 의존성의 설치 버전은 아래 표에 기록했고, 전체 의존성은 `pnpm-lock.yaml`에 고정됩니다.

## 설치

프로젝트 루트에서 실행합니다.

```bash
pnpm install
```

잠금 파일을 그대로 사용하는 설치는 `pnpm install --frozen-lockfile`로 실행합니다.
pnpm의 설치 스크립트 허용 목록은 `pnpm-workspace.yaml`의 `allowBuilds`에 있습니다.
Electron 바이너리는 최초 실행 시 다운로드될 수 있으므로 네트워크 연결이 필요합니다.

## 루트 명령어

| 명령어              | 동작                                                                           |
| ------------------- | ------------------------------------------------------------------------------ |
| `pnpm dev`          | FE와 BE 개발 서버를 함께 실행합니다.                                           |
| `pnpm dev:fe`       | FE를 `http://127.0.0.1:5173`에서 실행합니다.                                   |
| `pnpm dev:be`       | BE를 기본 포트 3000에서 실행합니다.                                            |
| `pnpm dev:electron` | FE를 실행하고 HTTP 준비 확인 후 Electron을 실행합니다. BE는 실행하지 않습니다. |
| `pnpm build`        | FE와 BE를 순서대로 빌드합니다.                                                 |
| `pnpm build:fe`     | FE를 `apps/fe/dist`에 빌드합니다.                                              |
| `pnpm build:be`     | BE를 `apps/be/dist`에 빌드합니다.                                              |
| `pnpm lint`         | 전체 앱 및 루트 ESLint 설정을 검사합니다. 파일을 수정하지 않습니다.            |
| `pnpm typecheck`    | FE·BE·Electron의 TypeScript를 검사합니다.                                      |
| `pnpm format`       | Prettier로 파일을 정렬합니다.                                                  |
| `pnpm format:check` | 파일을 수정하지 않고 Prettier 형식을 검사합니다.                               |

FE 포트는 `--strictPort`로 고정하므로 이미 사용 중이면 다른 포트로 이동하지 않고 실패합니다.
Electron은 개발·패키징 기본 주소로 `http://localhost:5173/`을 사용합니다. Docker의 기본 허용 Origin과 동일합니다. 로컬 BE를 직접 실행한다면 `APP_ORIGIN=http://localhost:5173`을 지정하세요. `localhost`와 `127.0.0.1`은 서로 다른 Origin입니다.
`pnpm dev`와 `pnpm dev:electron`은 각각 FE를 시작하므로 동시에 실행하지 마세요.
개발 서버는 실행한 터미널에서 `Ctrl+C`로 종료합니다.

BE 정상 실행 확인:

```bash
curl http://127.0.0.1:3000/
# Hello World!
```

## Docker로 FE·BE·Redis 함께 실행하기

Docker Desktop 또는 Docker Engine과 Docker Compose 플러그인이 필요합니다.
호스트에 Node.js와 pnpm을 설치하지 않아도 컨테이너 안에서 의존성을 설치하고 실행합니다.

1. `apps/be/.env.dev`를 준비합니다. 기존 파일이 있으면 그대로 사용하고, 없을 때만 아래 명령으로 복사한 뒤 개발 DB 접속 정보와 비밀값을 입력하세요.

   ```bash
   cp -n apps/be/.env.dev.example apps/be/.env.dev
   ```

   `DB_CONNECTION_STRING`, DB TLS 설정, 서로 다른 `JWT_SECRET`·`SESSION_SECRET`·`VERIFICATION_SECRET`이 필요합니다. 인증 메일을 보낼 때는 Brevo 설정도 입력하세요. [BE 환경 설정](apps/be/README.md#환경-변수)을 참고하세요.
   PostgreSQL은 기존 Supabase 또는 별도로 준비한 개발 DB를 사용합니다. Compose는 DB를 생성하거나 마이그레이션·Seed를 자동 실행하지 않습니다. 해당 DB에는 현재 소스에 필요한 마이그레이션이 적용되어 있어야 합니다.
   CA 인증서 경로는 컨테이너에서도 사용할 수 있도록 `certs/supabase-root.crt`처럼 `apps/be` 기준 상대 경로를 사용하세요. 호스트 DB를 사용할 경우 컨테이너의 `localhost`는 호스트가 아니라 해당 컨테이너를 가리킵니다.

2. 프로젝트 루트에서 세 서비스를 함께 시작합니다.

   ```bash
   docker compose up --build -d --wait
   ```

   Redis가 준비되면 BE를, BE가 준비되면 FE를 시작합니다. 첫 실행에는 이미지와 패키지 다운로드로 시간이 걸릴 수 있습니다.

3. 브라우저에서 **[http://localhost:5173](http://localhost:5173)** 으로 접속합니다.

   | 주소                                 | 용도                               |
   | ------------------------------------ | ---------------------------------- |
   | `http://localhost:5173`              | FE 사이트                          |
   | `http://localhost:5173/health/ready` | FE 프록시를 통한 BE 준비 상태 확인 |
   | `http://localhost:3000/api/docs`     | Swagger UI                         |
   | `http://localhost:3000/health/ready` | BE 준비 상태 확인                  |

   화면의 `/api`·`/health` 요청은 FE 컨테이너가 `http://be:3000`으로 전달합니다. Compose에서는 `APP_ORIGIN`을 `http://localhost:5173`, Swagger용 추가 허용 Origin을 `http://localhost:3000`, `REDIS_URL`을 `redis://redis:6379`로 덮어씁니다. `.env.dev` 파일 자체는 변경하지 않습니다. 인증 요청 시 주소를 `127.0.0.1`과 섞지 말고 위의 `localhost` 주소를 사용하세요.
   Redis는 컨테이너 내부에서만 접근하며 호스트의 6379 포트를 사용하지 않습니다. 기존 `infra/compose.redis.yaml`의 Redis와 데이터 볼륨도 분리됩니다.

상태·로그 확인과 종료는 다음 명령을 사용합니다.

```bash
docker compose ps
docker compose logs -f fe be redis
docker compose down
```

`down`은 Redis 데이터를 담은 볼륨을 보존합니다. 데이터를 유지하려면 `down -v`를 사용하지 마세요.
FE·BE의 `src`는 읽기 전용으로 연결해 호스트에서 수정한 코드를 개발 서버에 반영합니다. 패키지나 다른 설정 파일을 변경했다면 `docker compose up --build -d --wait`로 다시 빌드하세요. 환경 파일 변경 후에는 BE를 재시작하세요.
실제 환경 파일은 이미지에 복사하지 않고 BE 실행 시 읽기 전용으로 연결하며, 호스트의 `node_modules`도 이미지에 복사하지 않습니다.

기존 개발 서버가 5173·3000 포트를 사용 중이라면 종료하거나 다른 포트로 실행할 수 있습니다(macOS/Linux 예시).

```bash
FE_PORT=5174 BE_PORT=3001 docker compose up --build -d --wait
```

이 경우 FE는 `http://localhost:5174`, Swagger는 `http://localhost:3001/api/docs`에서 접속합니다. 허용 Origin도 지정한 포트에 맞춰 자동 설정됩니다.
이 구성은 로컬 개발용이며 인터넷 공개 배포용 설정은 아닙니다.

## 앱 개별 실행 및 빌드

루트에서 `pnpm install`을 한 뒤 각 앱 디렉터리에서 실행할 수 있습니다.

```bash
# apps/fe 에서
pnpm dev
pnpm build

# apps/be 에서
pnpm dev
pnpm build

# apps/electron 에서 — 다른 터미널에서 FE가 실행 중이어야 합니다.
pnpm dev
pnpm build
```

각 앱에 `lint`, `typecheck` 명령어도 있습니다.
Electron의 `build`는 Main/Preload TypeScript 컴파일만 수행합니다.
배포 FE 주소 설정과 Windows·macOS ARM/Intel 설치 파일 생성은 [Electron 앱 안내](apps/electron/README.md)를 참고하세요.
루트에서 `pnpm dist:electron:win`, `pnpm dist:electron:mac:arm64`, `pnpm dist:electron:mac:x64`를 실행합니다.
Electron `dev`는 먼저 컴파일하고 FE가 준비될 때까지 최대 30초 기다립니다.
FE 변경 사항은 Vite HMR로 반영되며, Main/Preload를 수정하면 Electron을 다시 실행해야 합니다.
macOS에서는 창을 닫아도 앱이 남을 수 있으므로 개발 세션 종료에는 터미널의 `Ctrl+C`를 사용하세요.

NestJS 기본 테스트는 다음과 같이 실행합니다.

```bash
pnpm --filter @member-platform/be test --runInBand
pnpm --filter @member-platform/be test:e2e --runInBand
```

## 파일 구조

```text
.
├── apps/
│   ├── fe/
│   │   ├── src/
│   │   │   ├── utils/cn.ts
│   │   │   ├── App.tsx
│   │   │   ├── index.css
│   │   │   └── main.tsx
│   │   ├── components.json
│   │   ├── index.html
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   ├── tsconfig.app.json
│   │   ├── tsconfig.node.json
│   │   └── vite.config.ts
│   ├── be/
│   │   ├── certs/supabase-root.crt
│   │   ├── .env.example
│   │   ├── .env.dev.example
│   │   ├── .env.production.example
│   │   ├── src/
│   │   │   ├── auth/
│   │   │   ├── common/
│   │   │   ├── dashboard/
│   │   │   ├── database/
│   │   │   │   └── migrations/
│   │   │   ├── mail/
│   │   │   ├── session/
│   │   │   ├── user/
│   │   │   ├── verification/
│   │   │   ├── config/
│   │   │   │   ├── environment.ts
│   │   │   │   └── environment.spec.ts
│   │   │   ├── health/
│   │   │   │   ├── health.controller.ts
│   │   │   │   ├── health.module.ts
│   │   │   │   └── health.service.ts
│   │   │   ├── logger/
│   │   │   │   ├── logger.config.ts
│   │   │   │   ├── logger.module.ts
│   │   │   │   └── response-body.middleware.ts
│   │   │   ├── app.controller.spec.ts
│   │   │   ├── app.controller.ts
│   │   │   ├── app.module.ts
│   │   │   ├── app.service.ts
│   │   │   └── main.ts
│   │   ├── docs/frontend-integration.md
│   │   ├── postman/user-api.postman_collection.json
│   │   ├── test/
│   │   │   ├── verification.e2e-spec.ts
│   │   │   ├── app.e2e-spec.ts
│   │   │   ├── database-shutdown.e2e-spec.ts
│   │   │   ├── health.e2e-spec.ts
│   │   │   ├── logger-config.e2e-spec.ts
│   │   │   ├── logger.e2e-spec.ts
│   │   │   ├── jest-e2e.json
│   │   │   ├── setup-env.ts
│   │   │   └── verify-db-shutdown.cjs
│   │   ├── README.md
│   │   ├── nest-cli.json
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── tsconfig.build.json
│   └── electron/
│       ├── src/
│       │   ├── main.ts
│       │   └── preload.ts
│       ├── package.json
│       └── tsconfig.json
├── packages/.gitkeep
├── infra/compose.redis.yaml
├── infra/Dockerfile.dev
├── docker-compose.yaml
├── .dockerignore
├── .gitignore
├── .prettierignore
├── .prettierrc
├── eslint.config.mjs
├── package.json
├── pnpm-lock.yaml
├── pnpm-workspace.yaml
└── README.md
```

`packages`에는 디렉터리 보존용 `.gitkeep`이 있으며, `infra/compose.redis.yaml`은 로컬 세션용 Redis 실행 설정입니다.
FE는 `api`, `types`, `utils`와 공통 UI 컴포넌트를 역할별로 분리합니다.
`@/*` 별칭은 `apps/fe/src/*`를 가리킵니다.

Tailwind CSS는 Vite 플러그인으로 연결했습니다.
shadcn/ui의 `radix-nova` 테마를 사용하며 54종의 공통 UI를 제공합니다.
화면에서는 `@/components/camo` 또는 `@/components/camo/button`에서 `CamoButton`처럼 가져옵니다.
원본은 `src/components/ui`, Camo 공개 API는 `src/components/camo`에 있습니다.
입력·선택, Card, Dialog, Alert, 메뉴, 표, Calendar, Chart 등의 목록과 조합 예제는
[공통 UI 사용 가이드](apps/fe/src/components/camo/README.md)를 참고하세요.
`App.tsx`에서 BrowserRouter·QueryClientProvider·SessionProvider를 연결합니다. 세션 복구는 SessionProvider에서 수행하고, MainLayout 하위의 AnonymousGuard·AuthenticatedGuard가 화면 접근을 제어합니다. 로그인 후 복귀 경로는 `redirect` 쿼리로 전달합니다. [인증과 라우팅 구조](apps/fe/src/router/README.md)를 참고하세요. 세션이 없으면 ACTIVE 계정으로 로그인하세요.
`/users`는 이메일·이름·전화번호를 `keyword`로 검색하고 10명씩 표시합니다. MEMBER는 ACTIVE만, ADMIN은 모든 상태를 조회합니다.
행을 선택하면 `/users/:userId`에서 공개 프로필을 확인할 수 있습니다. 목록 수정은 ADMIN만 가능하며 상세에서는 MEMBER도 본인 이름·전화번호를 변경할 수 있습니다. 권한 변경은 ADMIN 전용입니다.
본인 상세의 **비밀번호 변경**에서 `/users/me/password`로 이동합니다. ADMIN도 본인의 이메일 인증을 마친 후 자기 비밀번호만 변경할 수 있습니다. 회원 수정 API에 `password`를 포함하면 400입니다.
내 계정과 본인 상세의 **회원탈퇴**에서 `/users/me/withdraw`로 이동합니다. 직접 입력한 필수 탈퇴 사유(앞뒤 공백 제거 후 1~1,000자), 안내사항 동의와 `회원탈퇴` 문구 입력 후 본인의 `DELETE /api/users/:userId`를 호출합니다. 성공하면 FE 인증·조회 캐시를 정리하고 로그인 화면으로 이동합니다. 네트워크·서버 오류에는 탈퇴가 반영됐을 가능성을 안내하고 자동 재시도하지 않습니다. 탈퇴 사유 저장에는 `AddWithdrawalReason1798070400000` 마이그레이션 적용과 새 Backend 실행이 먼저 필요합니다. 비밀번호 재확인은 아직 지원하지 않습니다.
Zustand는 설치되어 있으며 공유할 클라이언트 상태가 생길 때 스토어를 추가합니다.

Electron은 기존 FE를 Renderer로 사용하고 별도 React 프로젝트를 두지 않습니다.
`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`이며, Preload에서 노출하는 API는 없습니다.
외부 창 열기와 다른 주소로의 탐색은 차단했습니다.
현재 Electron은 개발 서버 전용이며 정적 FE 로딩, 배포 빌드, 패키징 및 설치 프로그램은 구성하지 않았습니다.

ACTIVE MEMBER와 ADMIN은 [Dashboard API 5개](apps/be/docs/frontend-integration.md#회원-dashboard)로 회원 요약·상태 분포·가입 추이·최근 가입·최근 로그인을 각각 조회할 수 있습니다. 날짜는 서울 기준이며 탈퇴 회원은 제외합니다.
FE의 `/dashboard`에서 ACTIVE MEMBER와 ADMIN 모두 대시보드를 이용할 수 있습니다. 로그인 후 회원 화면과 내 계정 화면의 **대시보드** 메뉴로 이동할 수 있으며, 메뉴는 MEMBER와 ADMIN 모두에게 표시합니다. 홈(`/`)은 ADMIN이면 대시보드, MEMBER이면 사용자 목록으로 이동합니다. 회원 요약은 권한별 도넛과 수치, 상태 분포는 가로 막대, 가입 추이는 영역 차트로 표시합니다. 최근 가입·로그인은 조회된 5·10·20명의 날짜별 막대와 회원 상세 링크를 함께 제공합니다. 이 두 차트는 조회된 목록의 분포이며 전체 기간 통계나 현재 접속 수가 아닙니다.
가입 추이는 오늘 포함 7·14·30·90일을 선택하고 날짜별 수치도 펼쳐볼 수 있습니다. 각 영역은 독립적인 로딩·빈 결과·오류·새로고침을 제공하며, 서울 시간 기준으로 표시합니다. 모바일은 한 열, 태블릿·데스크톱은 두 열로 배치됩니다. 로그인하지 않았거나 비활성 상태인 계정은 통계를 조회할 수 없습니다.
Dashboard는 회원 조회 후 최초 요청의 Redis 세션을 다시 확인합니다. 조회 중 폐기·교체된 인증은 401이며 새 세션은 보존합니다.
BE를 `DEMO_MODE_ENABLED=true`로 시작하면 MEMBER와 ADMIN이 Dashboard 요청별로 [오류와 지연을 시뮬레이션](apps/be/docs/frontend-integration.md#dashboard-오류와-지연-시뮬레이션)할 수 있습니다. 기본값은 `false`입니다.

BE에 `/api/auth` 인증·세션 조회와 `/api/users` 목록·단건 조회·수정·soft delete API, 엔티티, Repository 및 마이그레이션을 구현했습니다.
TypeORM으로 Supabase PostgreSQL에 연결하며 스키마 자동 동기화는 비활성화했습니다.
회원 목록·단건·수정은 공개 프로필만 반환합니다. 이름·전화번호 수정 후에는 기존 토큰을 계속 사용합니다.
로그인 요청은 IP당 60초에 100회까지 허용하며 초과 시 429입니다. 비밀번호 불일치는 회원별로 집계합니다. 기본 1~4회는 401, 5회째부터 403 `PASSWORD_LOCKED`이며 비밀번호 변경·재설정으로 해제합니다.
잠금은 Redis에만 저장하며 자동 만료되지 않습니다. 기존 세션과 회원 상태는 유지합니다. 관리자가 정지한 회원은 올바른 비밀번호 확인 후 403 `ACCOUNT_PAUSED`를 받습니다. [회원 응답과 오류 처리](apps/be/README.md#회원-응답과-오류-처리)를 참고하세요.
비밀번호는 HTTPS로 원문을 전송하고 BE에서 Argon2id로 해시합니다. 가입·변경 시 공백을 포함한 15~128자를 허용합니다.
기존 암호문으로는 로그인할 수 없습니다. [개발 데이터 초기화 안내](apps/be/README.md#개발용-회원과-세션-초기화)를 확인하세요.
가입과 미인증 로그인은 200 EMAIL_VERIFICATION_REQUIRED를 반환합니다. 이메일의 6자리 번호를 1시간 안에 `POST /api/auth/activate`로 제출하면 ACTIVE가 되고 로그인됩니다. `POST /api/verification/resend`는 60초 후부터 가능합니다.
비밀번호 찾기는 `/api/auth/password` 아래에서 `forgot` → `verify` → `reset` 순서로 POST합니다. 인증번호 확인 후 10분 안에 일회용 권한으로 재설정하세요. 기존 세션이 폐기되며 새 비밀번호로 다시 로그인해야 합니다. CREATED 회원은 이메일 활성화가 계속 필요합니다.
탈퇴한 이메일로 재가입할 수 있습니다. 새 MEMBER·CREATED 계정으로 이메일 인증을 다시 진행하며 기존 탈퇴 기록과 사유를 보존합니다. 미탈퇴 계정의 이메일 중복은 계속 409입니다.
MEMBER는 ACTIVE 회원만, ADMIN은 CREATED·ACTIVE·PAUSED 회원을 조회합니다. 탈퇴 회원은 항상 제외됩니다.
실행 전 JWT_SECRET·SESSION_SECRET·VERIFICATION_SECRET을 각각 설정하고 이메일 수신 테스트에는 Brevo 설정이 필요합니다. production에서는 메일 설정이 필수입니다.
5차 마이그레이션은 기존 회원도 CREATED로 설정합니다. 이메일 전체를 trim 후 소문자로 변환하며 탈퇴 계정을 포함한 중복이 있으면 중단합니다. [사용자 API 안내](apps/be/README.md#인증-및-사용자-api)를 참고하세요.
로컬 FE·BE·Redis 동시 실행은 루트 `docker-compose.yaml`로 지원합니다. 인터넷 공개용 Docker·Kubernetes 배포 설정은 구현하지 않았습니다.

[운영자 관리자 계정 관리](apps/be/README.md#운영자-관리자-계정-관리)는 기본 비활성입니다. 서버에 독립적인 `OPS_API_KEY`와 `OPS_API_ENABLED=true`를 설정하고 재시작하면 Postman 09에서 `POST /api/ops/admins`로 생성하거나 `PUT /api/ops/admins/:userId`로 승급할 수 있습니다. 실제 권한 변경은 행 잠금 중 대상 세션을 먼저 폐기한 뒤 커밋하며 대상은 다시 로그인해야 합니다. 폐기 실패는 503 SERVICE_UNAVAILABLE이며 MEMBER를 유지하므로 저장소 복구 후 같은 승급 요청을 재시도하세요. 키를 FE나 `VITE_*`에 넣지 마세요.

[Frontend 연동 가이드](apps/be/docs/frontend-integration.md)에서 14개 API의 요청·응답, 인증 복구 및 프록시 예시를 확인하세요.
화면은 `/api` 상대경로를 사용합니다. Vite 개발 서버는 경로와 Origin을 유지해 `http://127.0.0.1:3000`으로 전달합니다. 배포 환경의 프록시는 별도로 설정합니다.
BE의 `APP_ORIGIN`은 개발 기본 `http://127.0.0.1:5173`, production 필수입니다. `CORS_ALLOWED_ORIGINS`는 기본 비활성입니다.
가입·로그인·활성화·재발송·비밀번호 찾기 세 단계·갱신·로그아웃에는 신뢰된 Origin이 필요합니다. 본문을 보낼 때는 Content-Type: application/json을 사용합니다. [Redis 요청 제한](apps/be/README.md#브라우저-보호와-요청-제한) 초과 시 429와 Retry-After(초)를 받습니다.

인증은 사용자당 하나의 Redis 세션(30일 고정)과 메모리에 보관하는 JWT Access Token(최대 15분)을 사용합니다.
브라우저 새로고침 후에는 HttpOnly 쿠키로 `POST /api/auth/refresh`를 호출하고 받은 Bearer 토큰으로 `GET /api/auth/me`를 조회합니다.
`PUT /api/auth/logout`은 쿠키로 인증합니다. 비밀번호·실제 권한 또는 상태 변경 및 탈퇴 시 대상 세션을 폐기합니다.
기존 DB 토큰과 세션 테이블을 제거하므로 [마이그레이션 안내](apps/be/README.md#환경-설정-및-마이그레이션)와 [인증 흐름](apps/be/README.md#브라우저-인증-흐름)을 먼저 확인하세요.

접속 문자열, TLS 인증서와 연결 풀 설정은 [BE README](apps/be/README.md)의 DB 설정을 참고하세요.

BE에는 `/health/live`, `/health/ready` 및 SIGINT·SIGTERM 종료 훅을 추가했습니다.
현재 Readiness는 애플리케이션의 시작·종료 상태만 확인합니다.
동작과 Kubernetes probe 설정 예시는 [BE README](apps/be/README.md)를 참고하세요.
BE 환경 변수는 전역 `ConfigModule`과 `ConfigService`로 관리합니다.
개발 명령은 `apps/be/.env.dev`, 프로덕션 빌드·실행 명령은 `apps/be/.env.production`을 사용합니다.
환경별 `.env.*.example`을 복사해 설정하며 실제 환경 파일은 Git에서 제외됩니다.
프로세스 환경 변수가 환경 파일보다 우선하고 `PORT`의 기본값은 3000입니다.
빌드 결과에 환경 변수를 포함하지 않으므로 프로덕션 실행 시에도 환경 파일이나 프로세스 환경 변수가 필요합니다.

## 초기 환경 실행 검증

2026-12-14, macOS arm64 / Node.js 24.14.0 / pnpm 12.23.0 환경에서 검증했습니다.

| 항목                                               | 결과                                                         |
| -------------------------------------------------- | ------------------------------------------------------------ |
| `pnpm install` 및 `pnpm install --frozen-lockfile` | 성공                                                         |
| `pnpm dev`                                         | FE 5173 / BE 3000 동시 실행 성공                             |
| FE 브라우저 표시                                   | `Member Platform` 제목과 실행 확인 문구 표시, 콘솔 오류 없음 |
| BE `GET /`                                         | HTTP 200 및 `Hello World!` 응답                              |
| `pnpm dev:electron`                                | FE 준비 대기 후 Electron 실제 창에서 같은 화면 표시 확인     |
| `pnpm build`                                       | FE·BE 빌드 성공                                              |
| Electron 개별 `build`                              | Main/Preload 컴파일 성공                                     |
| `pnpm lint`                                        | 전체 앱 검사 성공, 경고 없음                                 |
| `pnpm typecheck`                                   | 전체 앱 검사 성공                                            |
| `pnpm format:check`                                | 성공                                                         |
| NestJS 기본 단위 테스트 / E2E                      | 각 1건 통과                                                  |

다른 운영체제의 Electron 실행 및 패키징은 검증하지 않았습니다.

## 설치된 직접 의존성 버전

초기 설치 시점의 실제 버전입니다. 이후 설치 상태는 `pnpm list -r --depth 0`으로 확인할 수 있습니다.

| 패키지 위치     | 라이브러리                  | 설치 버전 |
| --------------- | --------------------------- | --------- |
| member-platform | @eslint/js                  | 10.0.1    |
| member-platform | concurrently                | 9.2.5     |
| member-platform | eslint                      | 10.17.0   |
| member-platform | eslint-config-prettier      | 10.2.0    |
| member-platform | eslint-plugin-react-hooks   | 7.1.1     |
| member-platform | eslint-plugin-react-refresh | 0.5.8     |
| member-platform | globals                     | 17.15.0   |
| member-platform | prettier                    | 3.10.2    |
| member-platform | typescript                  | 5.9.3     |
| member-platform | typescript-eslint           | 8.75.0    |
| be              | @nestjs/common              | 11.2.12   |
| be              | @nestjs/config              | 4.0.4     |
| be              | @nestjs/core                | 11.2.12   |
| be              | @nestjs/jwt                 | 11.0.2    |
| be              | argon2                      | 0.45.3    |
| be              | cookie-parser               | 1.4.7     |
| be              | redis                       | 5.12.5    |
| be              | @types/cookie-parser        | 1.4.10    |
| be              | @nestjs/platform-express    | 11.2.12   |
| be              | @nestjs/swagger             | 11.4.8    |
| be              | @nestjs/typeorm             | 11.0.3    |
| be              | typeorm                     | 0.3.31    |
| be              | pg                          | 8.23.1    |
| be              | nestjs-pino                 | 5.3.2     |
| be              | pino                        | 10.4.0    |
| be              | pino-http                   | 11.0.0    |
| be              | reflect-metadata            | 0.2.2     |
| be              | rxjs                        | 7.8.2     |
| be              | @nestjs/cli                 | 11.0.24   |
| be              | @nestjs/schematics          | 11.1.0    |
| be              | @nestjs/testing             | 11.2.12   |
| be              | @types/express              | 5.0.6     |
| be              | @types/jest                 | 30.0.0    |
| be              | @types/node                 | 24.19.5   |
| be              | @types/supertest            | 7.2.1     |
| be              | jest                        | 30.5.2    |
| be              | source-map-support          | 0.5.21    |
| be              | supertest                   | 7.3.2     |
| be              | ts-jest                     | 29.4.15   |
| be              | ts-loader                   | 9.6.2     |
| be              | ts-node                     | 10.9.2    |
| be              | tsconfig-paths              | 4.2.0     |
| be              | typescript                  | 5.9.3     |
| electron        | @types/node                 | 24.19.5   |
| electron        | electron                    | 45.7.0    |
| electron        | typescript                  | 5.9.3     |
| electron        | wait-on                     | 9.5.1     |
| fe              | @tanstack/react-query       | 5.108.7   |
| fe              | class-variance-authority    | 0.7.1     |
| fe              | cn                          | 0.5.2     |
| fe              | lucide-react                | 1.91.0    |
| fe              | react                       | 19.3.1    |
| fe              | react-dom                   | 19.3.1    |
| fe              | react-router                | 8.5.4     |
| fe              | shadcn                      | 4.24.1    |
| fe              | tailwindcss                 | 4.3.5     |
| fe              | tw-animate-css              | 1.4.0     |
| fe              | zustand                     | 5.1.0     |
| fe              | @tailwindcss/vite           | 4.3.5     |
| fe              | @types/node                 | 24.19.5   |
| fe              | @types/react                | 19.3.3    |
| fe              | @types/react-dom            | 19.3.0    |
| fe              | @vitejs/plugin-react        | 6.3.1     |
| fe              | typescript                  | 5.9.3     |
| fe              | vite                        | 8.4.2     |

## 설정 참고 문서

- [shadcn/ui Vite 설정](https://ui.shadcn.com/docs/installation/vite)
- [Electron Context Isolation](https://www.electronjs.org/docs/latest/tutorial/context-isolation/)
- [NestJS First steps](https://docs.nestjs.com/first-steps)
