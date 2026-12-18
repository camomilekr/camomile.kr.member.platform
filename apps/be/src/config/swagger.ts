import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { schemas, tags } from '../common/swagger/api';
import { demoHeaders } from '../dashboard/dashboard.swagger';
import { SESSION_COOKIE_NAME } from '../session/session.options';
import type { EnvironmentVariables } from './environment';

export function configureSwagger(app: INestApplication) {
  const config =
    app.get<ConfigService<EnvironmentVariables, true>>(ConfigService);
  if (!config.get('SWAGGER_ENABLED', { infer: true })) return;
  const ops = !!config.get('opsPolicy', { infer: true }).key;
  const demo = config.get('DEMO_MODE_ENABLED', { infer: true });
  const builder = new DocumentBuilder()
    .setTitle('Camomile Member Platform API')
    .setDescription(
      '회원가입, 로그인, 회원 관리, 관리자 통계를 시험해 볼 수 있는 문서입니다. 먼저 로그인 API를 호출한 뒤 응답의 data.accessToken을 상단 Authorize에 입력해 주세요. 이메일 인증이 필요하다는 응답이 나오면 인증을 먼저 완료해야 합니다. 로그인 쿠키는 브라우저가 자동으로 저장하고 갱신·로그아웃 요청에 보냅니다.',
    )
    .setVersion('1.0.0')
    .addBearerAuth({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
      description:
        '로그인 응답의 data.accessToken 값만 붙여 넣으세요. Bearer라는 글자는 직접 붙이지 않아도 됩니다.',
    })
    .addCookieAuth(
      SESSION_COOKIE_NAME,
      {
        type: 'apiKey',
        description:
          '로그인 시 저장한 member.sid 쿠키를 브라우저가 자동으로 보냅니다. 여기에 값을 직접 입력할 필요는 없습니다.',
      },
      'session',
    );
  for (const [key, tag] of Object.entries(tags))
    if (key !== 'ops' || ops) builder.addTag(tag);
  if (ops)
    builder.addApiKey(
      {
        type: 'apiKey',
        in: 'header',
        name: 'Authorization',
        description:
          'ApiKey 뒤에 공백 한 칸과 운영자 키(16진수 64자)를 입력하세요.',
      },
      'operator',
    );

  const document = SwaggerModule.createDocument(app, builder.build(), {
    autoTagControllers: false,
  });
  document.components = {
    ...document.components,
    schemas: { ...document.components?.schemas, ...schemas(ops) },
  };
  for (const [path, item] of Object.entries(document.paths)) {
    if (!ops && path.startsWith('/api/ops/')) delete document.paths[path];
    // Authorization 헤더는 Bearer 인증 입력란에서 받으므로 중복 입력란을 제거합니다.
    for (const operation of [item.get, item.put, item.delete]) {
      if (operation?.parameters)
        operation.parameters = operation.parameters.filter(
          (param) =>
            !(
              'in' in param &&
              param.in === 'header' &&
              param.name.toLowerCase() === 'authorization'
            ),
        );
    }
    if (demo && path.startsWith('/api/dashboard/') && item.get) {
      item.get.parameters = [...(item.get.parameters ?? []), ...demoHeaders];
    }
  }
  SwaggerModule.setup('api/docs', app, document, {
    raw: ['json'],
    jsonDocumentUrl: 'api/docs-json',
    swaggerOptions: {
      docExpansion: 'none',
      filter: true,
      displayRequestDuration: true,
      persistAuthorization: false,
      validatorUrl: null,
      plugins: [cookieAuthHint],
    },
  });
}

// 쿠키 인증 방식은 API 문서에 남기되, 직접 입력하는 창 대신 브라우저가 자동 전송한다는 안내를 보여줍니다.
// Nest가 아래 함수를 브라우저 코드로 옮기므로 함수 밖의 값에 의존하지 않게 작성합니다.
interface SwaggerUiSystem {
  React: { createElement: (component: unknown, props: unknown) => unknown };
}
function cookieAuthHint() {
  return {
    wrapComponents: {
      auths:
        (Original: unknown, { React }: SwaggerUiSystem) =>
        (props: { definitions: { has: (key: string) => boolean } }) =>
          props.definitions.has('session')
            ? 'member.sid는 브라우저가 자동 전송합니다.'
            : React.createElement(Original, props),
    },
  };
}
