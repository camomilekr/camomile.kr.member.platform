# 작업 규칙

- 사용자에게는 존댓말로 답변합니다.

## DB 엔티티 및 삭제 정책

- 앞으로 만드는 모든 TypeORM 엔티티는 `apps/be/src/common/entities/base.entity.ts`의 `BaseEntity`를 반드시 상속합니다.
- 공통 필드는 `createdAt`(생성일), `updatedAt`(최종 수정일), `deletedAt`(삭제일)입니다.
  DB 컬럼은 `created_at`, `updated_at`, `deleted_at`이며 모두 `timestamp with time zone`을 사용합니다.
- `createdAt`, `updatedAt`은 NOT NULL이며 생성 시 자동 기록합니다. `updatedAt`은 TypeORM 저장·수정·soft delete 시 자동 갱신합니다.
  직접 SQL로 데이터를 수정할 때는 `updated_at = CURRENT_TIMESTAMP`도 명시해야 합니다.
- `deletedAt`은 기본 NULL입니다. 도메인 데이터 삭제는 `softDelete` 또는 `softRemove`를 사용하고 행을 물리 삭제하지 않습니다.
- 일반 조회·인증·권한 확인에서는 삭제된 행을 제외합니다. `withDeleted: true`는 중복 확인, 관리·감사 등 명시적인 목적에만 사용합니다.
- 회원 탈퇴는 PostgreSQL에서 soft delete한 뒤 해당 Redis 세션을 폐기합니다. DB 트랜잭션 안에서 Redis 데이터를 변경하지 않습니다.
- 삭제된 사용자의 loginId도 기존 UNIQUE 제약으로 계속 예약합니다. 삭제 계정 재가입·복구 정책을 임의로 바꾸지 않습니다.
- 자동화 검증의 정리 단계에서는 해당 실행이 생성한 고유 픽스처만 물리 삭제할 수 있습니다. 기존 사용자·데이터는 정리 대상에 포함하지 않습니다.
- 이미 적용한 마이그레이션은 수정하지 않고 새 마이그레이션을 추가합니다. DB 자동 동기화는 활성화하지 않습니다.
- 새 엔티티의 마이그레이션에도 공통 세 컬럼을 포함하고, 생성·수정 시각 및 soft delete 후 조회 제외를 검증합니다.

## 비밀번호 처리

- 비밀번호는 HTTPS JSON 본문으로 원문을 받습니다. 회원가입과 변경은 유니코드 코드 포인트 15~128자이며, 공백·대소문자·유니코드를 그대로 유지합니다.
- `argon2`의 비동기 Argon2id hash·verify와 자동 Salt를 사용합니다. memoryCost 19456 KiB, timeCost 2, parallelism 1, hashLength 32로 생성한 PHC 문자열만 `users.password`에 저장합니다.
- 비밀번호와 해시는 응답·로그에 노출하지 않습니다. 이전 비밀번호 형식은 지원하지 않습니다. 공유 DB와 Redis는 별도 요청 없이 초기화하지 않습니다.

## API 모듈 및 인증 정책

- 인증 경로는 `/api/auth`이며 register/login/activate/me/refresh/logout과 password 아래 forgot/verify/reset은 AuthModule에 둡니다.
- 사용자 경로는 `/api/users`이며 목록·단건 조회·수정·삭제는 UserModule에 둡니다.
- ACTIVE 요청자 중 MEMBER는 ACTIVE 회원만, ADMIN은 삭제되지 않은 전체 상태를 조회합니다. 목록 total·pagination도 같은 조건을 적용하고 숨긴 단건은 404입니다. 목록 항목·단건·수정 응답은 `presentUserProfile`에서 userId, loginId, name, phone, role, status, createdAt, updatedAt, deletedAt만 선택합니다. ADMIN이 타인을 수정할 때도 동일합니다.
- 로그인 실패는 미가입·삭제·비밀번호 불일치를 동일한 401과 메시지로 반환합니다. 인증 실패는 401, 권한 부족은 403, 접근 가능한 일반 리소스 부재는 404입니다. 잘못된 입력은 400, 중복은 409, 요청 제한은 429, 인증 저장소 연결 장애는 503으로 구분합니다.
- 수정·삭제는 MEMBER 본인 또는 ADMIN만 허용하며 role 수정은 ADMIN만 가능합니다.
- Argon2id 연산은 트랜잭션과 행 잠금 밖에서 실행합니다. 로그인은 잠금 후 검증한 해시가 그대로인지 재확인하고, 회원 수정은 잠금 후 권한을 재검사합니다.
- PostgreSQL에는 회원 정보만 저장합니다. 활성 세션은 Redis에 사용자당 하나이며 이메일 활성화·ACTIVE 로그인 시 무작위 ID를 발급하고, 검증 당시의 세션과 일치하는 경우에만 원자적으로 교체합니다. 가입 및 CREATED 로그인에는 세션·JWT·쿠키를 발급하지 않습니다. 쿠키 설정 직전에 활성 세션을 다시 확인하고 교체된 요청에는 쿠키를 보내지 않습니다. 최초 발급 시각부터 30일 고정 만료입니다.
- 서명한 `member.sid` 쿠키는 HttpOnly, SameSite=Lax, Path=/이며 production에서 Secure입니다. JWT와 Redis에는 세션 ID의 SHA-256 해시만 사용합니다. 원문 ID와 별도 Refresh Token을 응답 본문에 포함하지 않습니다.
- `GET /api/auth/me`와 회원 API는 Bearer 전용입니다. HS256 서명·issuer·audience·종류·만료와 Redis 사용자·세션 연결·만료, DB 활성 사용자와 현재 권한을 확인합니다. me는 공개 프로필만 조회합니다.
- `POST /api/auth/refresh`는 쿠키로 활성 세션과 회원을 확인하고 Access Token과 만료 시각만 발급합니다. 유효기간은 최대 15분이며 세션 만료를 넘지 않습니다. 기존 JWT와 세션 ID·만료는 유지합니다.
- `PUT /api/auth/logout`은 쿠키로 멱등 처리합니다. 비밀번호 변경·실제 role 또는 상태 변경·탈퇴 시에도 대상 세션을 폐기합니다. Redis에서 식별자 해시를 비교해 일치하는 세션만 삭제합니다. 일반 프로필 변경은 인증에 영향을 주지 않습니다.
- Redis 장애와 폐기 실패는 503으로 처리합니다. DB 커밋 후 폐기 실패 시 부분 반영 가능성을 안내합니다. 비밀번호·해시·토큰·쿠키·예외 원문은 테스트 보고서에 기록하지 않습니다.

## 브라우저 및 요청 제한

- 화면은 `/api` 상대경로를 사용하고 프록시는 경로와 Origin을 유지합니다. `APP_ORIGIN`은 외부 브라우저 Origin이며 production 필수입니다. CORS는 명시한 `CORS_ALLOWED_ORIGINS`만 허용하며 기본 비활성입니다.
- 가입·로그인·활성화·재발송·비밀번호 찾기 세 단계·갱신·로그아웃은 APP_ORIGIN 또는 CORS 허용 Origin과 `X-Requested-With: XMLHttpRequest`를 확인합니다. Origin 누락·null·불일치나 보안 헤더 오류는 403입니다. 본문은 JSON을 사용하고 갱신·로그아웃은 본문 없이 호출합니다.
- IP는 `TRUST_PROXY_HOPS`에 따른 Express req.ip를 사용합니다. 요청 Host·전달 헤더를 직접 신뢰하지 않습니다. Redis 요청 제한은 원문 식별자 없이 원자적으로 처리하고 초과 시 429와 Retry-After(초), 저장소 장애 시 503을 반환합니다.
- 테스트별 제한 키를 격리하고 API 계약 변경 시 환경변수 예제·Postman·검증 스크립트·`apps/be/docs/frontend-integration.md`를 함께 확인합니다.

## 이메일 회원 활성화

- loginId는 normalizeLoginId로 앞뒤 공백을 제거하고 전체를 소문자로 바꿉니다. 중복 검사(탈퇴 포함), 인증, 발송 및 요청 제한에 동일하게 적용합니다. 점과 +alias는 유지합니다.
- 가입은 MEMBER·CREATED 전용이며 status 입력을 거부합니다. 가입·CREATED 로그인은 200 EMAIL_VERIFICATION_REQUIRED, 활성화·ACTIVE 로그인은 평면 AUTHENTICATED 응답입니다. 올바른 비밀번호를 확인한 PAUSED 로그인만 403 ACCOUNT_PAUSED입니다.
- CREATED → ACTIVE는 가입 요청에 연결된 이메일 인증만 허용합니다. ADMIN은 ACTIVE ↔ PAUSED 전환만 가능하고 본인 정지는 금지합니다. 인증·갱신·수정 및 삭제 시 요청자가 ACTIVE인지 확인합니다.
- VerificationModule이 ACCOUNT_ACTIVATION 및 PASSWORD_RESET 요청과 /api/verification/resend를 관리합니다. 기본 6자리·1시간·60초 대기·5회 실패 제한입니다. 재발송으로 누적 제한을 초기화하지 않습니다. Redis에서 요청 교체와 일회성 소비는 각각 원자적으로 처리합니다.
- VERIFICATION_SECRET은 JWT·세션과 분리합니다. 인증번호와 인증 요청 식별자를 로그에 남기지 않습니다. 발송은 MailService를 사용하고 자동 테스트와 HTTP 검증은 메일을 대체합니다. 실제 발송은 별도 승인을 받습니다.
- 인증 실패가 확정된 refresh는 해당 세션만 조건부 폐기합니다. 429·일시 장애로 정상 세션을 지우지 않습니다. passwordChangedAt은 변경 기록에만 사용합니다.

## 비밀번호 찾기

- forgot은 정규화한 이메일로 요청합니다. 가입 여부·상태에 관계없이 응답 형식, 만료와 제한을 동일하게 유지합니다. CREATED·ACTIVE에만 비동기로 메일을 보냅니다.
- verify는 해당 목적의 번호만 소비합니다. resetToken은 32바이트 난수로 발급하고 Redis에는 해시만 보관합니다. 기본 10분·1회용이며 로그인에 사용할 수 없습니다. 로그·보고서에 번호와 토큰을 노출하지 않습니다.
- reset은 현재 자격 증명과 회원 상태를 잠금 후 다시 확인하며 상태를 유지합니다. 자동 로그인하지 않습니다. 본인·ADMIN 변경과 재설정은 커밋 후 대상 회원에게 변경 시각을 알리고 기존 세션과 인증 요청·권한을 폐기합니다. 메일 실패는 변경 결과에 영향을 주지 않습니다.
