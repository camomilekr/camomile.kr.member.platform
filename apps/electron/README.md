# Camomile 데스크톱 앱

기존 FE를 Electron 창에서 여는 Main·Preload 앱입니다. FE·BE를 앱에 포함하거나 별도로 실행하지 않습니다.

## 개발

루트에서 `pnpm dev:electron`을 실행하면 Vite를 시작하고 준비 후 `http://localhost:5173/`을 엽니다. Docker FE·BE가 실행 중이면 기존 서버를 그대로 사용합니다. 로컬 BE를 별도로 시작할 때는 Origin을 맞춰 `APP_ORIGIN=http://localhost:5173 pnpm dev:be`로 실행하세요(macOS/Linux). Windows PowerShell에서는 `$env:APP_ORIGIN="http://localhost:5173"`을 지정한 뒤 `pnpm dev:be`를 실행합니다. 이미 FE가 실행 중이면 `pnpm --filter @member-platform/electron dev`만 실행합니다.

FE 변경은 HMR로 반영됩니다. Main·Preload 변경 시 Electron을 재시작하세요.

## 배포 서버 주소

환경 변수를 지정하지 않으면 패키징한 앱도 `http://localhost:5173/`을 엽니다. 먼저 로컬 FE·BE 서버를 실행해야 하며 앱이 서버를 자동 시작하지 않습니다. 개발 실행과 패키징 앱의 기본 주소를 동일하게 사용합니다.

`apps/electron/.env.production.example`을 같은 폴더의 `.env.production`으로 복사하고 `ELECTRON_RENDERER_URL`을 실제 배포 FE의 HTTPS 주소로 변경합니다. 기존 파일이 있다면 보존하고 필요한 값만 수정하세요.

```dotenv
ELECTRON_RENDERER_URL=https://members.example.com
```

위 주소는 향후 배포 시 사용할 예시입니다. `.env.production.example`의 초기값은 localhost입니다. Backend API 주소가 아니라 브라우저에서 FE를 여는 주소를 입력하세요. 빌드 프로세스의 환경 변수로도 전달할 수 있으며 환경 변수가 파일보다 우선합니다. 미설정 시 localhost를 사용하고, 빈 값이나 잘못된 주소는 패키징에 실패합니다. HTTP는 `localhost`·`127.0.0.1`·`[::1]`에만 허용하고 외부 서버는 HTTPS만 허용합니다.

주소는 패키징 시 앱의 `package.json`에 저장됩니다. 설치한 앱은 저장된 주소를 사용하므로 사용자 PC에서 환경 변수를 설정할 필요가 없습니다. 서버 주소를 바꾸려면 다시 패키징해야 합니다. 개발 실행은 배포 설정과 관계없이 localhost의 Vite를 엽니다.

서버는 FE 정적 파일과 SPA 경로 fallback을 제공하고, 같은 Origin의 `/api`를 BE에 프록시해야 합니다. BE의 `APP_ORIGIN`은 해당 FE Origin(예: `https://members.example.com`)으로 설정하고 프록시는 Origin과 쿠키를 보존해야 합니다. Electron에서 Origin·쿠키·CORS 검사를 우회하지 않습니다. [BE 프록시 안내](../be/docs/frontend-integration.md)를 참고하세요. 앱은 서버 연결이 필요하며 연결 실패 시 재시도 또는 종료를 안내합니다.

## 빌드와 설치 파일

Node.js·pnpm은 [루트 안내](../../README.md)의 버전을 사용합니다. 루트에서 `pnpm install --frozen-lockfile` 후 실행하세요.

| 명령                           | 결과                                     | 실행 환경       |
| ------------------------------ | ---------------------------------------- | --------------- |
| `pnpm build:electron`          | Main·Preload TypeScript 컴파일           | Windows / macOS |
| `pnpm dist:electron:win`       | Windows x64 NSIS 설치 파일 `.exe`        | Windows 권장    |
| `pnpm dist:electron:mac`       | macOS ARM64·Intel x64 각각 `.dmg`·`.zip` | macOS           |
| `pnpm dist:electron:mac:arm64` | macOS Apple Silicon `.dmg`·`.zip`        | macOS           |
| `pnpm dist:electron:mac:x64`   | macOS Intel `.dmg`·`.zip`                | macOS           |

앱 표시 이름은 `Camomile`이고 macOS 앱은 `Camomile.app`, 설치 파일은 `Camomile-<버전>-<OS>-<아키텍처>` 이름으로 생성합니다. 이름 변경 전 저장한 정보를 보존하기 위해 기존 userData 경로(패키징 앱 `Member Platform`, 개발 앱 `@member-platform/electron`)는 유지합니다. 개발용 Electron 바이너리의 OS 이름은 `Electron`으로 보일 수 있으며, 패키징한 앱의 OS 이름은 `Camomile`입니다.

결과는 `apps/electron/release/`에 생성하며 Git에서 제외합니다. 파일명에 버전·OS·아키텍처를 넣어 구분합니다. 배포 전 `apps/electron/package.json`의 버전을 올려 주세요. 기본 Electron 아이콘을 사용합니다.

macOS 패키징은 macOS에서 수행합니다. Windows 패키징은 Windows에서 실행하면 Wine 같은 교차 빌드 도구 없이 사용할 수 있습니다. macOS에서도 Windows 교차 패키징을 시도할 수 있지만 Wine과 관련 도구가 필요할 수 있습니다. 다른 OS의 설치·실행 검증은 해당 OS에서 수행하세요.

이 스크립트는 업로드·자동 업데이트를 수행하지 않습니다. 일반 사용자에게 배포할 때는 Windows 코드 서명과 macOS Developer ID 서명·공증을 별도로 준비해야 합니다. 인증서를 설정하지 않은 빌드는 OS 보안 경고가 표시될 수 있습니다. electron-builder의 `CSC_LINK`·`CSC_KEY_PASSWORD`, macOS 공증용 `APPLE_ID`·`APPLE_APP_SPECIFIC_PASSWORD`·`APPLE_TEAM_ID` 등은 빌드 환경의 비밀값으로 제공하고 저장소에 올리지 마세요. 이 프로젝트는 서명·공증을 강제로 비활성화하지 않습니다.

## 격리와 확인

Node 통합은 끄고 context isolation·sandbox·webSecurity를 유지합니다. Preload는 로그인 정보 읽기·저장·삭제의 세 가지 API만 노출합니다. Main에서 요청한 창·최상위 프레임·Origin을 검증하고 파일 경로나 암복호화 API는 노출하지 않습니다. 같은 Origin의 페이지 이동만 허용하며 새 창·다른 Origin으로의 리다이렉트·webview·권한 요청을 차단합니다. 배포 서버에서도 적절한 CSP를 제공하세요.

```bash
pnpm --filter @member-platform/electron test
pnpm --filter @member-platform/electron typecheck
pnpm --filter @member-platform/electron lint
```

테스트는 배포 주소 검증, 같은 Origin 탐색 규칙, 패키징 타깃과 주소 저장을 확인합니다. 실제 서버 로그인·쿠키 갱신 및 OS별 설치 실행은 별도 확인이 필요합니다.

- [Electron 보안 가이드](https://www.electronjs.org/docs/latest/tutorial/security)
- [electron-builder 설정](https://www.electron.build/configuration/)
- [electron-builder 멀티 플랫폼 빌드](https://www.electron.build/multi-platform-build.html)

## 아이디·비밀번호 저장과 자동완성

Electron 로그인 화면에서 **이 기기에 아이디·비밀번호 저장**을 선택하면 인증에 성공한 로그인 정보 한 쌍을 저장합니다. 처음에는 선택하지 않은 상태이며, 저장된 정보가 있으면 로그인 화면 진입 시 아이디·비밀번호를 채우고 저장 선택을 유지합니다. 자동으로 로그인 버튼을 누르지는 않습니다. 로그인 실패·이메일 인증 대기에서는 새 정보를 저장하지 않습니다.

선택을 해제하거나 **저장 정보 삭제**를 누르면 즉시 저장 파일을 삭제합니다. 로그아웃은 로그인 세션만 종료하며 저장한 로그인 정보는 유지합니다. 비밀번호를 변경한 경우 새 비밀번호로 로그인하면서 저장하면 갱신됩니다. 저장·복원에 실패해도 직접 로그인할 수 있고, 저장 실패는 별도 안내합니다.

Electron의 [safeStorage 비동기 API](https://www.electronjs.org/docs/latest/api/safe-storage)를 사용합니다. macOS는 Keychain, Windows는 DPAPI로 보호되는 키를 사용하며, 아이디·비밀번호를 함께 암호화하여 앱 userData의 `credentials/<Origin의 SHA-256>.bin`에 저장합니다. Origin별 한 쌍으로 분리하므로 localhost 정보는 배포 서버에서 사용하지 않습니다. 파일 저장 시 임시 파일과 원자적 rename을 사용하고, POSIX 권한은 디렉터리 0700·파일 0600입니다. 평문 파일이나 localStorage에는 저장하지 않습니다.

OS 보안 저장소를 사용할 수 없으면 저장 기능을 비활성화합니다. 현재 지원 대상은 Windows와 macOS입니다. macOS에서 Keychain 접근 확인이 표시될 수 있으며, 정식 배포에는 일관된 앱 서명이 필요합니다. 브라우저에서 접속하면 Electron 전용 저장 UI는 표시하지 않습니다. 배포 웹앱에도 이 FE 변경을 함께 배포해야 저장 UI가 동작합니다.

`pnpm --filter @member-platform/electron test`는 저장·복원·Origin 격리·삭제·손상·키 교체·실패·동시 호출·IPC 출처 검사를 테스트합니다. 암호화 API는 테스트 대역이며, 실제 OS 연동은 아래 명령으로 별도 확인합니다. 이 명령은 합성 정보와 임시 폴더를 사용하고 완료 후 파일을 삭제합니다. 실제 회원 API나 메일 발송은 사용하지 않습니다.

```bash
pnpm --filter @member-platform/electron test:credentials:live
```
