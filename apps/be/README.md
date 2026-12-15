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
같은 로거를 사용합니다. 로그는 표준 출력에 JSON 형식으로 기록됩니다.
`LOG_LEVEL` 환경 변수로 최소 출력 레벨을 지정할 수 있습니다(기본값: `info`).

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
