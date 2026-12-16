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
- 사용자 삭제는 같은 트랜잭션에서 accessToken/refreshToken을 NULL로 만들고 refresh 세션을 폐기한 뒤 soft delete합니다.
- 인증 세션은 재사용 방지를 위한 임시 자격 증명 기록이므로 로그아웃·회원 삭제 시 물리 삭제합니다. 세션 엔티티에도 공통 날짜 컬럼은 반드시 포함합니다.
- 삭제된 사용자의 loginId도 기존 UNIQUE 제약으로 계속 예약합니다. 삭제 계정 재가입·복구 정책을 임의로 바꾸지 않습니다.
- 자동화 검증의 정리 단계에서는 해당 실행이 생성한 고유 픽스처만 물리 삭제할 수 있습니다. 기존 사용자·데이터는 정리 대상에 포함하지 않습니다.
- 이미 적용한 마이그레이션은 수정하지 않고 새 마이그레이션을 추가합니다. DB 자동 동기화는 활성화하지 않습니다.
- 새 엔티티의 마이그레이션에도 공통 세 컬럼을 포함하고, 생성·수정 시각 및 soft delete 후 조회 제외를 검증합니다.

## 비밀번호 처리

- 비밀번호는 HTTPS JSON 본문으로 원문을 받습니다. 회원가입과 변경은 유니코드 코드 포인트 15~128자이며, 공백·대소문자·유니코드를 그대로 유지합니다.
- `argon2`의 비동기 Argon2id hash·verify와 자동 Salt를 사용합니다. memoryCost 19456 KiB, timeCost 2, parallelism 1, hashLength 32로 생성한 PHC 문자열만 `users.password`에 저장합니다.
- 비밀번호와 해시는 응답·로그에 노출하지 않습니다. 이전 비밀번호 형식은 지원하지 않습니다. 공유 DB와 Redis는 별도 요청 없이 초기화하지 않습니다.

## API 모듈 및 인증 정책

- 인증 경로는 `/api/auth`이며 register/login/logout/me는 AuthModule에 둡니다.
- 사용자 경로는 `/api/users`이며 목록·단건 조회·수정·삭제는 UserModule에 둡니다.
- 목록·단건 조회는 로그인한 모든 사용자가 가능합니다. 목록 항목·단건·수정 응답은 `presentUserProfile`에서 userId, loginId, name, phone, role, createdAt, updatedAt, deletedAt만 선택합니다. ADMIN이 타인을 수정할 때도 동일합니다.
- 로그인 실패는 미가입·삭제·비밀번호 불일치를 동일한 401과 메시지로 반환합니다. 인증 실패는 401, 권한 부족은 403, 접근 가능한 일반 리소스 부재는 404입니다. 잘못된 입력은 400, 중복은 409, 요청 제한은 429, 인증 저장소 연결 장애는 503으로 구분합니다.
- 수정·삭제는 MEMBER 본인 또는 ADMIN만 허용하며 role 수정은 ADMIN만 가능합니다.
- `/api/auth/me`는 `member.sid` HttpOnly 서명 쿠키로 식별한 Redis `express-session`의 `auth.refreshToken`만 인증 근거로 사용합니다. Authorization 헤더는 읽지 않으며 fallback도 금지합니다.
- 로그인·회원가입 시 세션 ID를 재생성하고 Redis에 userId·refreshToken·만료를 저장합니다. 세션 식별자 해시와 내부 Redis 세션 ID를 DB refresh 세션에 연결합니다. 서명된 쿠키 원문은 DB에 저장하지 않습니다.
- `/me`는 Redis 세션/refreshToken 만료 및 JWT 서명·종류·userId를 검증한 뒤 활성 사용자·현재 DB 토큰·세션 연결을 확인합니다. 만료된 accessToken 또는 잘못된 Authorization은 유효한 Redis 세션에 영향을 주지 않습니다.
- 이름·전화번호 수정은 기존 토큰과 세션을 유지합니다. 비밀번호 변경 또는 실제 role 변경 시 기존 refreshToken이 있으면 두 토큰과 Redis의 refreshToken을 갱신합니다. 로그아웃 상태에서 토큰을 만들지 않습니다. 재로그인·로그아웃·사용자 삭제 시 이전 Redis 세션을 제거합니다. Redis 장애는 503으로 거부하며 메모리/DB-only 인증으로 우회하지 않습니다.

- `/api/auth/me` 인증 성공 시 accessToken을 매번 새로 발급(1일)하여 DB에 저장하고 반환합니다. refreshToken 및 세션 만료는 연장하지 않습니다. 이전 accessToken은 교체 즉시 무효이며 클라이언트는 반환 토큰을 사용해야 합니다.
