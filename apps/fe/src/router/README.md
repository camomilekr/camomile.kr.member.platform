# 인증과 라우팅

라우트 정의는 `AppRoutes.tsx` 한곳에서 관리합니다. `MainLayout` 아래에서 비로그인 화면은 `AnonymousGuard`, 회원 화면은 `AuthenticatedGuard`로 감쌉니다.

| 위치                                         | 역할                                                            |
| -------------------------------------------- | --------------------------------------------------------------- |
| `App.tsx`                                    | 앱 ErrorBoundary·QueryClient·BrowserRouter·SessionProvider 연결 |
| `components/auth/SessionProvider.tsx`        | 최초 refresh, 토큰에 연결된 me 조회, 인증 상태 공유와 세션 정리 |
| `contexts/session.ts`, `hooks/useSession.ts` | 세션 상태 타입과 접근 방법                                      |
| `router/guards.tsx`                          | 인증 확인·오류 표시, 인증 여부에 따른 접근 제어                 |
| `components/layout/MainLayout.tsx`           | 전체 화면 배경과 Toaster                                        |
| `components/layout/MemberLayout.tsx`         | 회원 화면의 헤더·메뉴·푸터와 하위 페이지 출력                   |

세션 확인은 Provider에서 수행하며 Guard가 페이지마다 refresh를 호출하지 않습니다. 확인 중에는 대기 화면을 보여주고, 인증이 무효라는 401 응답은 비로그인 상태로 처리합니다. 네트워크 오류나 503은 로그인으로 보내지 않고 오류·재시도 화면을 보여줍니다. 페이지별 권한 부족을 전체 로그아웃으로 처리하지 않습니다.

## 로그인 후 돌아갈 경로

비로그인 상태로 `/users/42?view=detail#profile`에 접근하면 다음 주소로 이동합니다.

```text
/login?redirect=%2Fusers%2F42%3Fview%3Ddetail%23profile
```

복귀 경로를 별도 React 상태나 저장소에 보관하지 않습니다. 로그인·가입·이메일 인증·비밀번호 재설정 화면 사이에서는 `redirect` 쿼리를 전달하고, 로그인 완료 시 현재 URL에서 읽어 이동합니다. 값이 없거나 유효하지 않으면 `/`로 이동하며, 홈에서는 기존처럼 ADMIN은 `/dashboard`, MEMBER는 `/users`로 이동합니다.

`redirect.ts`는 동일 출처의 내부 경로만 허용하며 외부 URL·역슬래시·제어 문자와 로그인 화면으로 돌아오는 반복 이동을 거부합니다. 쿼리와 해시는 유지합니다.

인증번호 발급 정보는 기존처럼 탭의 sessionStorage에 보관합니다. 비밀번호·인증번호·Access Token·비밀번호 재설정 토큰은 저장하지 않습니다. 인증 화면을 이동해도 발급 정보와 재설정 권한은 공통 `AuthPages`에 유지하고, 각 폼의 입력값은 경로가 바뀌면 초기화합니다. 새로고침 시 인증번호 발급 정보는 복구할 수 있지만 메모리에만 있는 재설정 토큰은 다시 발급받아야 합니다.

## 검증

프로젝트 루트에서 실행합니다.

```bash
pnpm --filter @member-platform/fe test:auth-redirect
pnpm --filter @member-platform/fe typecheck
pnpm --filter @member-platform/fe lint
pnpm build:fe
```

Guard와 로그인·인증·재설정 흐름은 실제 브라우저에서도 확인합니다. 테스트 API를 사용한 결과와 실제 Backend·DB·메일을 연결한 결과는 구분합니다.
