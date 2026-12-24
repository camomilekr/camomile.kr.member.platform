# Frontend 인증·회원 API 연동

[운영자 API](../README.md#운영자-관리자-계정-관리)는 Postman 전용입니다. FE에서 호출하거나 `OPS_API_KEY`를 번들·`VITE_*`에 포함하지 마세요. 배포 시 아래 일반 프록시 예시에서 `/api/ops/*`를 별도로 차단하세요. 실제 승급·권한 해제는 대상의 기존 세션을 먼저 폐기한 뒤 커밋하므로 재로그인 후 `role`을 다시 확인합니다. 세션 폐기 실패의 503 SERVICE_UNAVAILABLE에서는 권한이 유지되며 저장소 복구 후 같은 요청을 재시도할 수 있습니다.

## 연결하기

브라우저의 API 기본 경로는 `/api`입니다. 개발 중에는 `http://127.0.0.1:5173`, 운영에서는 서비스의 HTTPS Origin에서 화면과 API를 함께 제공합니다. 프록시가 `/api/*`만 Nest로 전달합니다. 아래는 예시이며 저장소의 프록시 설정에는 적용되어 있지 않습니다.

```ts
// Vite server 설정 예시
export default {
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: { '/api': { target: 'http://127.0.0.1:3000', changeOrigin: true } },
  },
};
```

`rewrite`는 생략합니다. 이 로컬 예시는 전달 IP를 사용하지 않으므로 BE는 `TRUST_PROXY_HOPS=0`으로 두고 루프백 IP 한도를 공유합니다. Host가 바뀌어도 브라우저가 보낸 Origin은 보존하세요.

```nginx
# HTTPS를 직접 종료하는 단일 Nginx의 server 블록 안
location / {
    try_files $uri $uri/ /index.html;
}
location /api/ {
    proxy_pass http://backend:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

`proxy_pass`에 URI나 끝 슬래시를 붙이지 않아야 `/api`가 유지됩니다. 이 예시는 BE 직접 접근을 막고 `TRUST_PROXY_HOPS=1`을 사용합니다. 향후 Ingress/Gateway에서도 경로를 유지하고 외부에서 받은 전달 헤더를 신뢰 경계에서 덮어씁니다. 여러 프록시는 최초 클라이언트 IP와 외부 HTTPS 정보를 보존하고 실제 고정 홉 수를 확인하세요. [Express 프록시 안내](https://expressjs.com/en/guide/behind-proxies.html)를 참고하세요.

| BE 설정              | 개발 기본값           | 운영 예시                  |
| -------------------- | --------------------- | -------------------------- |
| APP_ORIGIN           | http://127.0.0.1:5173 | https://example.com (필수) |
| CORS_ALLOWED_ORIGINS | 비움                  | 비움                       |
| TRUST_PROXY_HOPS     | 0                     | 1 (위 구성)                |

- `APP_ORIGIN`은 브라우저 주소의 scheme, host, 비기본 port까지입니다. 경로·끝 슬래시·wildcard를 넣지 마세요. 기존 개발 설정에 `localhost`를 명시했다면 FE 주소에 맞춰 `APP_ORIGIN=http://127.0.0.1:5173`으로 변경하세요.
- 별도 출처가 꼭 필요할 때만 BE에 `CORS_ALLOWED_ORIGINS=http://127.0.0.1:5173,http://127.0.0.1:4173`처럼 지정합니다. 쉼표 양쪽 공백은 제거합니다. **목록에 넣은 모든 출처는 쿠키를 사용한 인증 작업까지 할 수 있습니다.** APP_ORIGIN만 지정하면 CORS는 꺼집니다. 브라우저의 실제 요청이 교차 출처라면 호출 출처를 CORS 목록에도 명시하세요.
- 브라우저가 보내는 OPTIONS 사전 요청에는 인증이 필요 없습니다. 프록시는 Origin, Authorization, Cookie, Content-Type과 응답의 Set-Cookie, Retry-After 및 CORS 헤더를 보존해야 합니다. CORS를 켜도 SameSite=Lax는 유지되므로 다른 사이트 간 쿠키가 보장되지 않습니다. localhost와 127.0.0.1을 섞지 마세요.

## 요청 규약

아래 표의 기호가 필수 헤더와 인증 방식을 나타냅니다. 목록 외에는 쿼리 파라미터가 없습니다.

- **C** — `credentials: 'include'`. 브라우저가 자동으로 보내는 `Origin`은 APP_ORIGIN 또는 CORS 목록에 있어야 합니다. Origin 누락·null·불일치 또는 본문이 있는 요청의 잘못된 Content-Type은 403입니다. Postman에서는 Origin도 직접 지정하세요. [OWASP CSRF 예방 지침](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)을 참고하세요.
- **J** — `Content-Type: application/json`과 JSON 본문. 예시 비밀번호는 가상 값입니다. 로컬 외에는 HTTPS로 입력 원문을 보내고 공백·대소문자·유니코드를 변경하지 않습니다.
- **B** — `Authorization: Bearer <accessToken>`. 쿠키만으로 인증할 수 없습니다. C 조건은 적용되지 않습니다.

| 요청                           | 인증 및 헤더                 | 본문                     | 성공 예시                               | 실패 예시                   |
| ------------------------------ | ---------------------------- | ------------------------ | --------------------------------------- | --------------------------- |
| POST /api/auth/register        | 비로그인 C J                 | 가입                     | 인증 대기                               | 409 중복                    |
| POST /api/auth/login           | 비로그인 C J                 | 로그인                   | 인증 대기 또는 로그인 결과 + Set-Cookie | 401 입력 오류·403 잠금/정지 |
| POST /api/auth/activate        | 비로그인 C J                 | 인증 요청 ID + 번호      | 자동 로그인 시 Set-Cookie               | 400 인증 실패·403 잠금      |
| POST /api/verification/resend  | 비로그인 C J                 | 인증 요청 ID             | 새 인증 요청                            | 429 대기                    |
| POST /api/auth/password/forgot | 비로그인 C J                 | loginId                  | 인증 요청 정보                          | 429 요청 제한               |
| POST /api/auth/password/verify | 비로그인 C J                 | 인증 요청 ID + 번호      | 일회용 재설정 권한                      | 400 인증 실패               |
| POST /api/auth/password/reset  | 비로그인 C J                 | resetToken + newPassword | 빈 결과                                 | 400 권한 만료               |
| GET /api/auth/me               | B                            | 없음                     | 프로필                                  | 401 인증 만료               |
| POST /api/auth/refresh         | C + member.sid               | 없음                     | 갱신                                    | 401 인증 만료               |
| PUT /api/auth/logout           | C + member.sid (없어도 성공) | 없음                     | 빈 결과 + 쿠키 만료                     | 403 출처 오류               |
| GET /api/users?page=1&limit=20 | B                            | 없음                     | 목록                                    | 400 입력 오류               |
| GET /api/users/:userId         | B                            | 없음                     | 프로필                                  | 404 회원 없음               |
| PUT /api/users/:userId         | B J                          | 수정                     | 프로필                                  | 403 권한 부족               |
| DELETE /api/users/:userId      | B                            | reason (필수)            | 빈 결과                                 | 403 권한 부족               |

### 요청 본문 예시

loginId는 앞뒤 공백을 제거하고 전체를 소문자로 저장·비교합니다. 점과 +alias는 유지됩니다. 가입은 아래 다섯 필드가 모두 필요합니다. loginId는 이메일 형식 최대 500자, name은 공백만으로 구성할 수 없으며 최대 200자, phone은 숫자 1~12자리 문자열입니다. 공개 가입은 MEMBER만 가능하고 status 지정은 400입니다. 가입·변경 비밀번호는 유니코드 코드 포인트 15~128자입니다.

```json
{
  "loginId": "demo@example.com",
  "password": "example password 123",
  "name": "테스트",
  "phone": "01012345678",
  "role": "MEMBER"
}
```

로그인에는 두 필드만 보냅니다. 비밀번호 입력은 1~128자입니다.

```json
{ "loginId": "demo@example.com", "password": "example password 123" }
```

회원탈퇴는 `DELETE /api/users/:userId`에 `Content-Type: application/json`과 `{ "reason": "직접 입력한 탈퇴 사유" }`를 보냅니다. 본인 탈퇴와 ADMIN의 타인 탈퇴 모두 사유가 필수입니다. 앞뒤 공백을 제거한 유니코드 코드 포인트 1~1000자이며 줄바꿈과 내부 공백을 보존합니다. 사유 누락·공백만·길이 초과·NUL·잘못된 유니코드·추가 필드는 400 BAD_REQUEST입니다. 사유 저장과 soft delete는 같은 트랜잭션이며 실패하면 함께 롤백합니다. DB 커밋 후 인증 저장소 정리 실패는 기존처럼 503으로, 사유와 탈퇴가 이미 반영됐을 수 있습니다. 사유는 공개 프로필·응답·로그에 포함하지 않습니다. 기존 기록은 NULL로 유지합니다. 신규 마이그레이션 적용 후 새 Backend와 FE를 함께 사용하세요. 비밀번호 재확인은 이 API에 포함하지 않습니다.

수정은 name, phone, role, status 중 변경할 필드만 하나 이상 보냅니다. loginId는 수정할 수 없습니다. password를 포함하면 ADMIN도 400이며 요청 전체를 거부합니다. 비밀번호 변경은 본인 상세에서만 제공하고 등록된 본인 이메일로 아래 비밀번호 찾기 세 단계를 진행합니다. MEMBER는 본인만 수정·삭제하며 role 또는 status를 포함하면 403입니다. ADMIN은 다른 회원도 수정·삭제하고 MEMBER 또는 ADMIN으로 권한을 지정할 수 있습니다.

```json
{ "name": "테스트", "phone": "01012345678" }
```

ADMIN은 `PUT /api/users/:userId`에 `{"status":"PAUSED"}` 또는 `{"status":"ACTIVE"}`를 보내 정지·해제합니다. 응답은 아래 프로필이며 변경 후 상태를 담습니다. 본인 정지는 403, CREATED를 지정하거나 CREATED 회원의 상태를 직접 바꾸면 409입니다.

MEMBER에게 목록·total·페이지는 ACTIVE 회원만 포함하고 그 외 상태 단건은 404입니다. ADMIN은 모든 상태를 조회합니다. `:userId`는 1~2147483647의 정수 PK입니다. 목록은 userId 오름차순이며 삭제된 회원은 제외합니다. page는 1~21474836(기본 1), limit은 1~100(기본 20)입니다. 중복 키, page·limit의 선행 0, 알 수 없는 쿼리는 400입니다.

`GET /api/users?page=1&limit=10&keyword=kim`처럼 선택 항목 `keyword`를 한 번 보낼 수 있습니다. 이메일(loginId)·이름·전화번호 중 하나에 검색어가 포함되면 일치합니다. 대소문자를 구분하지 않고 앞뒤 공백을 제거하며 빈 값은 전체 조회입니다. `%`, `_`, `\`도 문자 그대로 검색합니다. 500자 초과 또는 NUL 문자는 400입니다. 권한과 검색 조건을 적용한 결과를 기준으로 total과 페이지를 계산합니다.

### 성공 응답 예시

표의 같은 결과 이름은 동일한 JSON 구조입니다. 토큰은 예시로 대체했습니다.

**가입 및 미인증 로그인 결과** — `POST /api/auth/register`와 올바른 비밀번호를 입력한 CREATED 상태의 `POST /api/auth/login`입니다.

```json
{
  "status": 200,
  "data": {
    "result": "EMAIL_VERIFICATION_REQUIRED",
    "status": "CREATED",
    "verificationId": "4412ae58-e15b-492b-9060-36f3e999770c",
    "expiresAt": "2026-12-16T01:00:00.000Z",
    "resendAvailableAt": "2026-12-16T00:01:00.000Z"
  },
  "error": null
}
```

최상위 status는 HTTP 상태, data.status는 회원 상태, data.result는 인증 결과입니다. HTTP 200만 보고 로그인 완료로 처리하지 마세요.

1. EMAIL_VERIFICATION_REQUIRED이면 이메일 인증 화면을 표시합니다. 세션 쿠키·JWT는 발급되지 않습니다. 신규 가입 시 메일을 보내고 미인증 로그인은 기존 유효 요청을 재사용합니다. 기존 계정에 다시 가입하면 409이며 발송되지 않습니다.
2. 현재 탭의 sessionStorage에 목적 ACCOUNT_ACTIVATION, verificationId, expiresAt, resendAvailableAt만 보관하면 새로고침 시 입력 화면을 복구할 수 있습니다. 비밀번호와 번호는 저장하지 마세요. 이전 로그인 쿠키는 다른 회원의 것일 수 있으므로 refresh로 인증 대기 상태를 대체하지 마세요.
3. 6자리 문자열의 앞자리 0을 유지합니다. 인증은 같은 가입·로그인에서 받은 ID와 메일 번호가 모두 필요합니다. 아래 ID와 번호는 문서 예시입니다.
4. 성공·취소·만료 시 임시 정보를 지웁니다. 1시간 경과, 5회 오답, ID 유실 시 로그인으로 돌아갑니다. 재발송 대기 중이면 429의 Retry-After 이후 다시 시도하세요. 발송 장애 503도 로그인부터 복구합니다.

**재발송** — 대기시간 60초 후 유효한 요청에만 `POST /api/verification/resend`를 호출합니다. 수신 주소나 목적을 보내지 마세요.

```json
{ "verificationId": "4412ae58-e15b-492b-9060-36f3e999770c" }
```

```json
{
  "status": 200,
  "data": {
    "verificationId": "00574806-3536-44a1-9ae2-348af54946ac",
    "expiresAt": "2026-12-16T01:02:00.000Z",
    "resendAvailableAt": "2026-12-16T00:03:00.000Z"
  },
  "error": null
}
```

새 응답으로 ID와 두 시각을 교체하고 번호 입력을 비우세요. 기존 번호와 ID는 무효입니다.

**활성화** — `POST /api/auth/activate`에 최신 요청 정보와 번호를 보냅니다.

```json
{ "verificationId": "00574806-3536-44a1-9ae2-348af54946ac", "code": "012345" }
```

**활성화 응답에 따른 화면 전환**

- 200 `AUTHENTICATED`이면 이메일 인증과 자동 로그인이 모두 완료됐습니다. 아래 로그인 결과를 반영하고 로그인 완료 화면으로 이동하세요.
- **403 `PASSWORD_LOCKED`여도 이메일 인증은 완료됐고 계정은 ACTIVE입니다.** 인증번호와 활성화 요청 정보를 지우고 [비밀번호 재설정 화면](#비밀번호-찾기)으로 이동하세요. 번호 재제출·재발송이나 refresh를 시도하지 마세요. 새 Access Token이나 쿠키는 발급되지 않으며 기존 세션은 유지됩니다. 재설정 후 새 비밀번호로 로그인하면 됩니다.
- 403 `FORBIDDEN`은 출처·헤더 오류이므로 인증 완료로 처리하지 마세요.

이메일 인증은 비밀번호 연속 실패 횟수를 바꾸지 않습니다. 자동 로그인과 ACTIVE 일반 로그인의 200 응답 형식은 동일합니다.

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

**프로필** (me·단건·수정)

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
    "deletedAt": null
  },
  "error": null
}
```

**갱신** (refresh)

```json
{
  "status": 200,
  "data": {
    "accessToken": "<JWT>",
    "accessTokenExpiresAt": "2026-12-16T00:20:00.000Z"
  },
  "error": null
}
```

**목록** (items의 각 원소는 위 프로필의 data와 같습니다)

```json
{
  "status": 200,
  "data": {
    "items": [
      {
        "userId": 1,
        "loginId": "demo@example.com",
        "name": "테스트",
        "phone": "01012345678",
        "role": "MEMBER",
        "status": "ACTIVE",
        "createdAt": "2026-12-16T00:00:00.000Z",
        "updatedAt": "2026-12-16T00:00:00.000Z",
        "deletedAt": null
      }
    ],
    "total": 1,
    "page": 1,
    "limit": 20
  },
  "error": null
}
```

**빈 결과** (로그아웃·삭제)

```json
{ "status": 200, "data": {}, "error": null }
```

## 로그인 실패 시 화면 처리

`POST /api/auth/login`의 401·403에는 Access Token refresh를 시도하지 마세요. 응답의 `error.code`로 분기하고 메시지나 클라이언트가 센 실패 횟수로 잠금을 판단하지 마세요.

| HTTP | error.code          | 화면 처리                                                                       |
| ---- | ------------------- | ------------------------------------------------------------------------------- |
| 401  | UNAUTHORIZED        | 로그인 정보를 다시 입력받습니다. 미가입·탈퇴 여부를 추측하지 않습니다.          |
| 403  | PASSWORD_LOCKED     | 로그인 재시도를 멈추고 비밀번호 찾기로 안내합니다. 시간 경과로 풀리지 않습니다. |
| 403  | ACCOUNT_PAUSED      | 이용 정지를 안내합니다. 비밀번호 재설정으로 해제할 수 없습니다.                 |
| 429  | TOO_MANY_REQUESTS   | Retry-After(초) 동안 제출을 중지합니다.                                         |
| 503  | SERVICE_UNAVAILABLE | 일시 장애를 안내하고 기존 인증 상태를 유지합니다.                               |

기본값은 IP당 60초에 100회입니다. 성공·실패 모두 집계하며 101번째부터 429입니다. 로그인이나 비밀번호 변경·재설정 성공으로 IP 한도가 복구되지는 않습니다.

회원별 비밀번호 오답은 IP와 무관하게 기본 1~4회는 401, 5회째부터 403 PASSWORD_LOCKED입니다. 잠금 전 정상 로그인은 연속 횟수를 지웁니다. 잠금은 기존 세션에 영향을 주지 않습니다. CREATED·ACTIVE 회원은 비밀번호를 변경하거나 재설정해 잠금을 해제할 수 있습니다. PAUSED 회원은 올바른 비밀번호에 ACCOUNT_PAUSED가 우선하며, 오답에는 동일한 잠금 정책이 적용됩니다. 관리자가 정지를 해제해도 잠금은 남습니다.

실패 횟수는 Redis에만 보관하며 TTL이 없습니다. Redis 데이터 유실 시 잠금이 초기화될 수 있습니다. PASSWORD_LOCKED가 잠금 상태를 외부에 노출한다는 점은 이 프로젝트에서 수용한 정책입니다.

## 비밀번호 찾기

세 요청 모두 위의 C와 J 헤더 규약을 따릅니다. 이 과정에서는 세션 쿠키나 Access Token을 발급하지 않습니다. 아래 값은 예시입니다.

### 1. 이메일 입력 → 인증번호 화면

`POST /api/auth/password/forgot`에 이메일만 보냅니다.

```json
{ "loginId": "member@example.com" }
```

```json
{
  "status": 200,
  "data": {
    "verificationId": "bf29e343-30dd-4e30-b4d7-902322425dcb",
    "expiresAt": "2026-12-16T11:00:00.000Z",
    "resendAvailableAt": "2026-12-16T10:01:00.000Z"
  },
  "error": null
}
```

- 200이면 “비밀번호를 재설정할 수 있는 계정이면 이메일로 인증번호를 보내드립니다”라고 안내하세요. CREATED·ACTIVE에만 비동기로 발송하며 미가입·탈퇴·정지 및 발송 실패 여부는 응답에 표시하지 않습니다.
- 새로고침 복구용으로 현재 탭의 sessionStorage에 목적 `PASSWORD_RESET`과 위 세 필드만 보관하세요. 활성화 요청과 분리하고 이메일·비밀번호·번호는 저장하지 마세요.
- 60초 뒤 유효한 동안만 위의 `POST /api/verification/resend` 예시와 같은 형식으로 요청합니다. 성공했을 때만 세 필드를 교체하고 입력한 번호를 지우세요. 429이면 기존 정보를 유지하고 Retry-After만큼 기다립니다. 기한은 1시간입니다.

### 2. 번호 확인 → 새 비밀번호 화면

`POST /api/auth/password/verify`에 최신 ID와 앞자리 0을 유지한 여섯 자리 문자열을 보냅니다. 활성화 번호로 재설정하거나 재설정 번호로 활성화할 수 없습니다.

```json
{ "verificationId": "bf29e343-30dd-4e30-b4d7-902322425dcb", "code": "012345" }
```

```json
{
  "status": 200,
  "data": {
    "resetToken": "example_only_example_only_example_only_1234",
    "expiresAt": "2026-12-16T10:15:00.000Z"
  },
  "error": null
}
```

1~4회 오답은 같은 화면에서 다시 입력받습니다. 5회 오답·만료 시 ID를 지우고 이메일 입력으로 돌아갑니다. 성공하면 번호와 요청 정보를 지우고 resetToken과 만료 시각을 메모리에만 둡니다. 이 토큰은 10분간 한 번만 쓸 수 있습니다. Bearer, URL, 브라우저 저장소, 로그에 넣지 마세요. 새로고침으로 유실되거나 만료되면 forgot부터 다시 진행합니다.

### 3. 새 비밀번호 저장 → 로그인 화면

`POST /api/auth/password/reset`에 아래 두 필드만 보냅니다. 사용자 지정은 불가능합니다. 새 비밀번호는 공백과 대소문자를 유지한 유니코드 코드 포인트 15~128자입니다.

```json
{
  "resetToken": "example_only_example_only_example_only_1234",
  "newPassword": "  Example 새 비밀번호 123  "
}
```

```json
{ "status": 200, "data": {}, "error": null }
```

- 200이면 재설정 정보와 해당 회원의 인증 상태·캐시를 비우고 로그인 화면으로 이동합니다. 기존 Access Token과 쿠키로는 인증할 수 없습니다. 새 비밀번호로 로그인해도 CREATED이면 별도 이메일 활성화를 마쳐야 합니다. 이전 활성화 요청은 사용할 수 없습니다.
- 429이면 권한을 유지하고 Retry-After 이후 재시도합니다. 입력 형식 오류는 수정 후 다시 제출합니다. 400 INVALID_RESET_TOKEN이면 처음부터 다시 진행합니다. 500·503 또는 응답 유실 시 자동 반복하지 마세요. 토큰이 이미 소비됐거나 변경이 반영됐을 수 있습니다. 새 비밀번호로 로그인을 확인하고 필요하면 forgot부터 다시 진행하세요.
- ADMIN도 타인의 비밀번호를 직접 변경할 수 없습니다. 본인 이메일 인증과 재설정 후에는 본인에게 변경 시각을 이메일로 안내합니다. 안내 메일 실패는 저장 결과를 바꾸지 않습니다.

## 인증 상태 관리

1. 자동 로그인 또는 ACTIVE 로그인에서 AUTHENTICATED를 받으면 프로필을 반영하고 Access Token과 만료 시각은 메모리에만 둡니다. JWT는 최대 15분입니다. 사용자당 세션은 하나이며 재로그인은 이전 세션을 폐기합니다.
2. 브라우저 새로고침 시 **POST /api/auth/refresh → Access Token 획득 → GET /api/auth/me → 프로필로 인증 상태 복구** 순으로 진행합니다. 첫 방문의 refresh 401은 비로그인으로 처리합니다. me는 조회 전용입니다.
3. Bearer 요청의 만료 401이 겹치면 같은 탭에서 진행 중인 refresh 하나를 기다립니다. 이미 토큰이 바뀌었다면 새 토큰을 사용합니다. 같은 사용자와 로그인 상태임을 확인하고 원래 요청을 최대 한 번만 재시도합니다. 로그인·refresh 자체의 401에는 이 처리를 적용하지 않습니다.
4. 탭별 토큰은 독립적이고 쿠키는 공유됩니다. 동시 refresh는 이전 토큰이나 쿠키를 교체하지 않습니다. BroadcastChannel 등으로 로그인 변경·로그아웃만 알리고 다른 탭은 캐시를 지운 뒤 필요한 경우 다시 복구합니다. 토큰은 방송하지 않습니다.
5. 가입·활성화·로그인·로그아웃은 탭 간에도 Web Locks 등으로 직렬화합니다. 서버의 최종 확인 후에도 응답 도착 순서가 바뀔 수 있습니다. 인증 상태가 바뀌면 이전 요청의 늦은 응답을 버리고 사용자별 캐시와 대기 중인 재시도를 정리합니다.
6. 로그아웃은 이미 만료된 세션도 200입니다. 교체된 옛 세션의 로그아웃은 최신 쿠키를 지우지 않습니다. 503이면 서버 폐기가 확인되지 않았으므로 재시도 안내를 표시합니다.
7. 이름·전화번호 변경은 토큰을 유지합니다. 비밀번호 변경·실제 role 변경·이용 정지은 대상 사용자만 재로그인이 필요합니다. 탈퇴하면 대상 세션이 폐기됩니다. 같은 이메일로 재가입하면 새 userId의 MEMBER·CREATED 계정을 생성하고 이메일 인증을 다시 진행합니다. 이전 탈퇴 기록은 보존하며 기존 권한·세션·재설정 권한은 승계하지 않습니다.

서명 쿠키 `member.sid`는 HttpOnly, SameSite=Lax, Path=/, Domain 생략, 운영 Secure입니다. 자동 로그인 또는 ACTIVE 로그인 성공 시 Redis와 같은 30일 고정 만료 시각을 설정합니다. refresh는 쿠키 만료를 연장하지 않으며 JWT도 세션 만료를 넘지 않습니다. 별도 Refresh Token은 없습니다.

갱신을 시도해도 최종 401이거나 갱신 후 me가 401이면 Access Token, 회원 정보와 해당 회원의 캐시를 지우고 로그인 화면으로 이동하세요. 로그인 비밀번호 오류는 입력 화면에서 처리합니다. 429와 일시적 503에는 로그인 상태를 초기화하지 마세요. 비밀번호·권한·상태 변경이 503이면 DB에 반영됐을 수 있어 자동 반복을 피합니다.

기본 제한은 발송 대상·목적별 5회, 재발송 IP별 10회, 활성화·재설정 번호 확인 합산 IP별 30회, forgot과 reset IP별 각각 10회, 대상·목적별 누적 오답 10회로 각각 10분 기준입니다. 재발송은 누적 제한을 해제하지 않습니다. 실제 화면의 타이머는 응답 시각과 Retry-After(초)를 우선합니다.

## 실패 응답 예시와 처리

| 상황                         | JSON 응답 예시                                                                                                                                                     | 화면 처리                                                                                                |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| 재설정 권한 만료·교체·재사용 | `{"status":400,"data":null,"error":{"code":"INVALID_RESET_TOKEN","message":"비밀번호 재설정 권한이 유효하지 않습니다."}}`                                          | 재설정 토큰을 지우고 forgot으로 이동                                                                     |
| 인증번호 불일치              | `{"status":400,"data":null,"error":{"code":"INVALID_VERIFICATION_CODE","message":"인증번호가 올바르지 않습니다."}}`                                                | 번호 재입력                                                                                              |
| 만료·교체·이미 소비·5회 실패 | `{"status":400,"data":null,"error":{"code":"VERIFICATION_EXPIRED","message":"인증 절차를 다시 시작해 주세요."}}`                                                   | 최신 ID가 없다면 활성화는 로그인, 재설정은 forgot으로 재개                                               |
| 비밀번호 잠금                | `{"status":403,"data":null,"error":{"code":"PASSWORD_LOCKED","message":"비밀번호를 5회 연속 잘못 입력하여 로그인이 제한되었습니다. 비밀번호를 재설정해 주세요."}}` | 비밀번호 찾기로 안내합니다.                                                                              |
| 이용 정지                    | `{"status":403,"data":null,"error":{"code":"ACCOUNT_PAUSED","message":"이용이 정지된 계정입니다."}}`                                                               | 올바른 비밀번호 확인 후에만 표시합니다. 로그인 진행을 중단하세요.                                        |
| 허용하지 않는 상태 전이      | `{"status":409,"data":null,"error":{"code":"INVALID_STATUS_TRANSITION","message":"허용되지 않은 회원 상태 변경입니다."}}`                                          | 대상 회원 상태를 다시 확인합니다.                                                                        |
| 입력 오류                    | `{"status":400,"data":null,"error":{"code":"BAD_REQUEST","message":"입력한 정보가 잘못되었습니다."}}`                                                              | 필드·ID·페이지를 확인합니다. 로그인 입력 오류 메시지는 로그인 실패와 같습니다.                           |
| 로그인 실패                  | `{"status":401,"data":null,"error":{"code":"UNAUTHORIZED","message":"로그인 정보가 잘못되었습니다."}}`                                                             | 가입 여부를 추측하지 않고 재입력을 받습니다.                                                             |
| 인증 만료                    | `{"status":401,"data":null,"error":{"code":"UNAUTHORIZED","message":"권한이 없습니다."}}`                                                                          | Bearer 요청은 위 복구 절차를 따릅니다. refresh 실패 시 인증 상태를 지웁니다.                             |
| 출처 오류                    | `{"status":403,"data":null,"error":{"code":"FORBIDDEN","message":"요청 출처 또는 Content-Type이 올바르지 않습니다."}}`                                             | Origin·Content-Type·JSON 설정을 확인합니다. 차단된 교차 출처에서는 브라우저가 응답을 숨길 수도 있습니다. |
| 권한 부족                    | `{"status":403,"data":null,"error":{"code":"FORBIDDEN","message":"권한이 없습니다."}}`                                                                             | 로그인은 유지하고 수정·삭제 권한을 확인합니다.                                                           |
| 회원 없음                    | `{"status":404,"data":null,"error":{"code":"NOT_FOUND","message":"사용자가 존재하지 않습니다."}}`                                                                  | 목록을 갱신합니다.                                                                                       |
| 중복                         | `{"status":409,"data":null,"error":{"code":"CONFLICT","message":"이미 존재하는 회원입니다."}}`                                                                     | 이미 가입했다면 로그인을 안내합니다.                                                                     |
| 요청 제한                    | `{"status":429,"data":null,"error":{"code":"TOO_MANY_REQUESTS","message":"요청 횟수를 초과했습니다. 잠시 후 다시 시도해 주세요."}}`                                | Retry-After(초) 동안 해당 요청을 멈추고 남은 시간을 안내합니다. 세션을 지우지 않습니다.                  |
| 내부 오류                    | `{"status":500,"data":null,"error":{"code":"INTERNAL_SERVER_ERROR","message":"서버에서 오류가 발생했습니다."}}`                                                    | 처리 결과를 확인하고 쓰기 요청을 자동 반복하지 않습니다.                                                 |
| 저장소 장애                  | `{"status":503,"data":null,"error":{"code":"SERVICE_UNAVAILABLE","message":"인증 저장소에 연결할 수 없습니다."}}`                                                  | 로그아웃으로 단정하지 않습니다. 가입·변경·삭제가 DB에만 반영됐을 수 있으므로 복구 후 상태를 확인합니다.  |

메시지는 오류 원인에 따라 달라질 수 있습니다. 분기는 요청 목적과 HTTP 상태, error.code를 기준으로 합니다. [제한별 기본값과 운영 설정](../README.md#브라우저-보호와-요청-제한)을 참고하세요.

## 회원 Dashboard

DB 회원 조회 뒤에도 최초 요청의 세션이 유효해야 합니다. 조회 중 권한 변경으로 세션이 폐기되거나 재로그인으로 교체되면 401입니다. 새로 로그인한 세션은 유지됩니다. 두 Redis 검사 중 저장소 장애는 503입니다.

다섯 GET 요청은 본문 없이 각각 호출합니다. 각 요청에 `Authorization: Bearer <accessToken>`이 필수입니다. 쿠키만으로는 조회할 수 없습니다. JWT, Redis 활성 세션, DB의 현재 상태와 권한을 확인해 ACTIVE MEMBER와 ADMIN을 모두 허용합니다.

| 요청 예시                                  | 선택 쿼리 (필수 쿼리 없음)             | 화면           |
| ------------------------------------------ | -------------------------------------- | -------------- |
| `GET /api/dashboard/summary`               | 없음                                   | 요약 카드      |
| `GET /api/dashboard/user-status`           | 없음                                   | 상태 분포      |
| `GET /api/dashboard/registrations?days=7`  | `days: number` 기본 7, 허용 7·14·30·90 | 일별 가입 추이 |
| `GET /api/dashboard/recent-users?limit=1`  | `limit: number` 기본 5, 정수 1~20      | 최근 가입      |
| `GET /api/dashboard/recent-logins?limit=1` | `limit: number` 기본 5, 정수 1~20      | 최근 로그인    |

- 탈퇴 회원은 항상 제외합니다. MEMBER와 ADMIN, CREATED·ACTIVE·PAUSED가 모두 대상입니다. 통계 수치는 0 이상의 정수입니다. 데이터가 없어도 수치는 0, 최근 목록은 `items: []`입니다.
- 날짜는 Asia/Seoul 기준입니다. 시작일 00시를 포함하고 종료일 다음 날 00시를 제외합니다. 차트의 `YYYY-MM-DD`는 서울 날짜 그대로 표시하세요. 개인별 시각은 ISO 8601 UTC이므로 화면의 시간대에 맞춰 변환하세요.
- 각 영역은 독립적으로 로딩·실패·재시도할 수 있습니다. 예를 들어 `['dashboard', 'registrations', days]`, `['dashboard', 'recent-logins', limit]`처럼 실제 조회 조건을 키에 포함하세요. 최근 로그인만 주기적으로 다시 조회할 수 있습니다. 응답은 `Cache-Control: no-store`이며 서버 통계 캐시는 없습니다. 계정 변경·로그아웃·권한 상실 시 대시보드 조회 캐시를 비우세요.
- 각 호출 시점에 조회하므로 가입·탈퇴나 자정 전후에는 다른 영역의 합계와 차이가 날 수 있습니다. 비율·증감률은 화면에서 계산하고 분모가 0이면 별도로 표시하세요.

### Dashboard 오류와 지연 시뮬레이션

BE에서 `DEMO_MODE_ENABLED=true`를 설정하고 위 다섯 GET 중 시연할 영역에만 헤더를 추가하세요. 프록시에서도 두 헤더를 전달해야 합니다. 다음 요청은 ACTIVE MEMBER 또는 ADMIN 인증 후 3초를 기다렸다가 500을 반환합니다.

```http
GET /api/dashboard/summary HTTP/1.1
Authorization: Bearer {{adminAccessToken}}
X-Demo-Mode: delay-error
X-Demo-Delay: 3000
```

```json
{
  "status": 500,
  "data": null,
  "error": {
    "code": "INTERNAL_SERVER_ERROR",
    "message": "서버에서 오류가 발생했습니다."
  }
}
```

| X-Demo-Mode   | 동작                          |
| ------------- | ----------------------------- |
| 생략          | 기존 조회                     |
| `error`       | 즉시 500                      |
| `delay`       | 대기 후 기존 쿼리 검증과 조회 |
| `delay-error` | 대기 후 500                   |

- `X-Demo-Delay`는 100~10000 사이의 정수(ms)이며 생략하면 2000ms입니다. 모드를 생략하거나 `error`를 사용하면 유효한 지연 값이 있어도 기다리지 않습니다.
- 인증 실패 401과 권한 부족 403이 우선입니다. 활성 상태에서 모드 또는 지연 값이 잘못되면 400 `BAD_REQUEST`입니다. 기본 비활성 상태에서는 두 헤더를 무시합니다.
- 영역마다 Suspense의 Skeleton과 ErrorBoundary, QueryErrorResetBoundary를 분리하세요. `fetch`를 쓰면 `!response.ok`일 때 예외를 던져야 오류 경계에서 처리할 수 있습니다.
- 즉시 오류 화면을 보려면 `retry: false`로 시작하세요. 같은 오류 헤더를 보내는 동안에는 매번 500입니다. 자동 재시도 성공을 시연하려면 FE에서 첫 요청에만 오류 헤더를 붙이세요. 수동 복구는 두 헤더를 제거하고 오류 경계를 초기화해 해당 영역만 다시 조회하세요. 서버에는 시도 횟수가 남지 않습니다.

### 요약 카드

`GET /api/dashboard/summary`는 전체 회원, 오늘·어제·이번 달 가입자, 마지막 로그인 시각이 오늘인 회원, 전체 관리자를 집계합니다. 이번 달은 1일 00시부터 다음 달 1일 00시 직전까지입니다. 로그인 시각이 없으면 로그인 수에서 제외하며 여러 번 로그인해도 한 명입니다.

```json
{
  "status": 200,
  "data": {
    "totalUsers": 1250,
    "todayRegistrations": 12,
    "yesterdayRegistrations": 8,
    "monthlyRegistrations": 153,
    "todayLoginUsers": 87,
    "totalAdmins": 3
  },
  "error": null
}
```

### 상태 분포

`GET /api/dashboard/user-status`는 아래 순서로 항상 세 항목을 반환합니다. 해당 회원이 없으면 count가 0입니다. total은 세 count의 합입니다.

```json
{
  "status": 200,
  "data": {
    "total": 1250,
    "items": [
      { "status": "CREATED", "count": 150 },
      { "status": "ACTIVE", "count": 1050 },
      { "status": "PAUSED", "count": 50 }
    ]
  },
  "error": null
}
```

### 가입 추이

`GET /api/dashboard/registrations?days=7`은 오늘을 포함한 최근 7일을 오름차순으로 반환합니다. 첫날과 마지막 날이 각각 startDate와 endDate입니다. 빈 날짜도 포함해 항상 days개이며 total은 기간 내 가입자 수의 합입니다.

```json
{
  "status": 200,
  "data": {
    "days": 7,
    "startDate": "2026-12-10",
    "endDate": "2026-12-16",
    "total": 42,
    "items": [
      { "date": "2026-12-10", "count": 5 },
      { "date": "2026-12-11", "count": 8 },
      { "date": "2026-12-12", "count": 0 },
      { "date": "2026-12-13", "count": 4 },
      { "date": "2026-12-14", "count": 7 },
      { "date": "2026-12-15", "count": 6 },
      { "date": "2026-12-16", "count": 12 }
    ]
  },
  "error": null
}
```

### 최근 가입

`GET /api/dashboard/recent-users?limit=1`은 createdAt 내림차순, 동률이면 userId 내림차순으로 최대 한 명을 반환합니다. 두 최근 목록 모두 userId로 회원 상세 화면에 연결할 수 있습니다.

```json
{
  "status": 200,
  "data": {
    "items": [
      {
        "userId": 1250,
        "loginId": "member@example.com",
        "name": "테스트 회원",
        "role": "MEMBER",
        "status": "ACTIVE",
        "createdAt": "2026-12-16T08:30:00.000Z"
      }
    ]
  },
  "error": null
}
```

### 최근 로그인

`GET /api/dashboard/recent-logins?limit=1`은 lastLoginAt이 있는 회원만 대상으로 합니다. 마지막 로그인 시각 내림차순, 동률이면 userId 내림차순입니다. 회원당 한 행이므로 이 목록으로 로그인 횟수나 현재 접속 여부를 판단할 수 없습니다.

```json
{
  "status": 200,
  "data": {
    "items": [
      {
        "userId": 103,
        "loginId": "other@example.com",
        "name": "다른 회원",
        "role": "MEMBER",
        "status": "ACTIVE",
        "lastLoginAt": "2026-12-16T09:15:00.000Z"
      }
    ]
  },
  "error": null
}
```

### 조회 실패

인증과 권한을 쿼리 검사보다 먼저 확인합니다. 예를 들어 인증된 회원이 `GET /api/dashboard/registrations?days=8`을 요청하면 다음 응답을 받습니다.

```json
{
  "status": 400,
  "data": null,
  "error": { "code": "BAD_REQUEST", "message": "입력한 정보가 잘못되었습니다." }
}
```

| HTTP | error.code            | 처리                                                                                                   |
| ---- | --------------------- | ------------------------------------------------------------------------------------------------------ |
| 400  | BAD_REQUEST           | 지원하지 않는 값·키, 빈 값, 소수, 부호, 선행 0, 중복 키를 제거합니다. 기본값을 쓰려면 키를 생략하세요. |
| 401  | UNAUTHORIZED          | 토큰 누락·무효·만료, 세션 폐기, 미활성·정지·탈퇴 시 발생합니다. 기존 인증 복구 절차를 따르세요.        |
| 503  | SERVICE_UNAVAILABLE   | 저장소 장애입니다. 인증 상태를 유지하고 복구 후 재시도하세요.                                          |
| 500  | INTERNAL_SERVER_ERROR | 해당 영역에 오류와 재시도 동작을 표시하세요.                                                           |

### TypeScript 연동 예시

`DashboardResponse<T>`의 T는 성공 시 data의 타입입니다. 두 목록에는 각각 `DashboardResponse<{ items: DashboardRecentUser[] }>`와 `DashboardResponse<{ items: DashboardRecentLogin[] }>`을 사용합니다.

```ts
export type DashboardResponse<T> =
  | { status: 200; data: T; error: null }
  | {
      status: 400 | 401 | 403 | 500 | 503;
      data: null;
      error: {
        code:
          | 'BAD_REQUEST'
          | 'UNAUTHORIZED'
          | 'FORBIDDEN'
          | 'INTERNAL_SERVER_ERROR'
          | 'SERVICE_UNAVAILABLE';
        message: string;
      };
    };

export interface DashboardRegistrationQuery {
  days?: 7 | 14 | 30 | 90;
}
export interface DashboardListQuery {
  limit?: number; // 정수 1~20
}
export interface DashboardSummary {
  totalUsers: number;
  todayRegistrations: number;
  yesterdayRegistrations: number;
  monthlyRegistrations: number;
  todayLoginUsers: number;
  totalAdmins: number;
}
export interface DashboardUserStatusItem {
  status: 'CREATED' | 'ACTIVE' | 'PAUSED';
  count: number;
}
export interface DashboardUserStatus {
  total: number;
  items: DashboardUserStatusItem[];
}
export interface DashboardRegistrationItem {
  date: string;
  count: number;
}
export interface DashboardRegistrations {
  days: 7 | 14 | 30 | 90;
  startDate: string;
  endDate: string;
  total: number;
  items: DashboardRegistrationItem[];
}
interface DashboardMember {
  userId: number;
  loginId: string;
  name: string;
  role: 'MEMBER' | 'ADMIN';
  status: DashboardUserStatusItem['status'];
}
export interface DashboardRecentUser extends DashboardMember {
  createdAt: string;
}
export interface DashboardRecentLogin extends DashboardMember {
  lastLoginAt: string;
}
```
