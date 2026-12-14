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
