# FE API와 Query 사용

Backend Controller·DTO와 `apps/be/docs/frontend-integration.md` 기준입니다.

| 폴더        | 범위                                                       |
| ----------- | ---------------------------------------------------------- |
| `auth`      | 가입, 로그인, 활성화, 인증번호 재발송, me, refresh, logout |
| `password`  | 비밀번호 찾기 → 인증번호 확인 → 재설정                     |
| `users`     | 회원 목록·단건 조회, 수정, 탈퇴                            |
| `dashboard` | 요약, 상태 분포, 가입 추이, 최근 가입, 최근 로그인         |
| `health`    | live, ready                                                |

`api.ts`는 성공 응답의 `data`를 반환합니다. 빈 결과는 Backend와 같은 `{}`입니다. `query.ts`는 TanStack Query 훅을 제공합니다. 사용하는 화면 상위에 `QueryClientProvider`가 필요합니다. 운영자 `/api/ops/*`는 Backend 연동 지침에 따라 Postman 전용이며 FE에 포함하지 않습니다. Backend 루트 `/`의 기본 문자열 응답과 Swagger 문서는 화면 연동 API 대상에서 제외합니다.

```ts
const users = useUsersQuery(accessToken, {
  page: 1,
  limit: 10,
  keyword: 'kim',
});
const user = useUserQuery(accessToken, userId);
const update = useUpdateUserMutation(accessToken);
update.mutate({ userId, input: { name: '새 이름' } });

const summary = useDashboardSummaryQuery(accessToken);
const registrations = useDashboardRegistrationsQuery(accessToken, { days: 14 });
const recent = useDashboardRecentUsersQuery(accessToken, { limit: 10 });
const demo = useDashboardSummaryQuery(accessToken, {
  demoMode: 'delay-error',
  demoDelay: 3000,
});
```

Bearer가 필요한 API·조회 훅의 첫 인자는 `accessToken`입니다. 빈 토큰의 조회는 실행하지 않습니다. 토큰별 Query key로 로그인 계정이 달라졌을 때 이전 회원 데이터를 재사용하지 않습니다. 토큰과 Query·Mutation 캐시는 메모리에서만 사용하고 저장소에 영속화하거나 로그에 출력하지 마세요. 인증 조회와 Mutation은 `gcTime: 0`으로 사용하지 않는 결과를 제거하며, 진행 중인 훅의 데이터는 유지됩니다.

`useRefreshQuery`는 명시적인 POST 호출인 `useRefreshMutation`으로 변경했습니다. 새로고침 시 `refresh.mutateAsync()`로 Token을 받고 `me(accessToken)` 또는 `useMeQuery(accessToken)`로 프로필을 조회합니다. 갱신·로그아웃은 본문과 Content-Type 없이 쿠키를 전송합니다. JSON 본문이 있는 API는 공통 client에서 Content-Type을 설정합니다. API 요청은 `credentials: 'include'`를 사용합니다.

로그인 성공 반영, 토큰의 메모리 보관, 만료 시 단일 refresh, 탭 간 직렬화, 로그아웃·계정 전환 시 진행 중인 요청 취소와 캐시 정리는 인증 상태를 관리하는 호출부의 책임입니다. 이 계층에서 자동 refresh나 인증 저장소를 추가하지 않습니다. 인증이 변경되면 `authKeys.all`, `userKeys.all`, `dashboardKeys.all`을 이용해 이전 요청을 취소하고 캐시를 제거하세요. 비밀번호 재설정·본인 비밀번호/권한/상태 변경·탈퇴로 세션이 폐기될 때도 같은 정리가 필요합니다.

비밀번호는 회원 수정에 포함하지 않습니다. 본인 이메일로 `forgotPassword` → `verifyPassword` → `resetPassword`를 실행하고 성공 시 로그인 화면으로 이동합니다.

탈퇴는 `deleteUser(accessToken, userId, { reason })` 또는 `useDeleteUserMutation(accessToken).mutate({ userId, reason })`로 요청합니다. 직접 입력한 사유는 필수이며 앞뒤 공백 제거 후 유니코드 코드 포인트 1~1000자입니다. FE 탈퇴 화면은 본인 ID만 사용하고, 성공 시 세션·캐시 정리를 먼저 수행하므로 me·목록을 재조회하지 않습니다. 사유는 브라우저 저장소에 저장하지 않습니다.

회원 수정·탈퇴 성공 시 관련 회원·me·Dashboard 조회를 무효화합니다. MEMBER/ADMIN별 접근과 수정 가능 필드는 Backend가 최종 검사합니다. 조회는 AbortSignal을 전달하며 자동 재시도를 끕니다. Mutation도 일회성 인증번호·토큰 소비와 부분 반영 가능성이 있어 자동 재시도하지 않습니다.

실패 시 공통 API는 `ApiError`의 `status`, `code`, `message`를 확인합니다. 429의 `retryAfter`는 초 단위이며 헤더가 없으면 `undefined`입니다. 503은 변경이 일부 반영되었을 수 있어 자동 재전송하지 않습니다. Health는 공통 응답 형식을 사용하지 않으므로 별도 처리하며, 실패 HTTP 상태는 `InvalidResponseError.status`로 확인합니다. 로컬 Vite에 `/health` 프록시를 추가했으며 배포 환경에서도 해당 경로 전달이 필요합니다.

대시보드 5개 API는 ACTIVE MEMBER와 ADMIN이 모두 이용할 수 있습니다. 비로그인·비활성·폐기 세션은 401입니다. 회원 수정·권한 변경 등의 관리 API 정책은 각 API 계약을 따릅니다.
