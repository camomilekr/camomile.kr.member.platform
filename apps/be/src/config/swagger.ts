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
    .setDescription('회원 인증, 회원 관리 및 관리자 Dashboard API')
    .setVersion('1.0.0')
    .addBearerAuth({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
      description: '로그인 결과의 accessToken 값만 입력하세요.',
    })
    .addCookieAuth(
      SESSION_COOKIE_NAME,
      {
        type: 'apiKey',
        description:
          '브라우저가 HttpOnly 쿠키를 자동 전송합니다. 직접 입력하지 마세요.',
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
    // @Headers('authorization') is already represented by the Bearer scheme.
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
      requestInterceptor: (request: {
        url: string;
        method: string;
        headers: Record<string, string>;
      }) => {
        const url = new URL(request.url, window.location.href);
        if (
          url.origin === window.location.origin &&
          /^\/api\/(auth|verification)\//.test(url.pathname) &&
          ['POST', 'PUT'].includes(request.method)
        )
          request.headers['X-Requested-With'] = 'XMLHttpRequest';
        return request;
      },
    },
  });
}

// Nest serializes this self-contained function into Swagger UI. Keep the cookie
// scheme in OpenAPI but replace its editable API key form with a browser hint.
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
