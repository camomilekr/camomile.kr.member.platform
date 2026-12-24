import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { validateEnvironment } from '../src/config/environment';
import { configureSwagger } from '../src/config/swagger';
import { SessionRedisService } from '../src/session/session-redis.service';
import { createSessionStoreStub } from './session-store.stub';

process.env.LOG_LEVEL = 'silent';

describe('Swagger (e2e)', () => {
  const key = randomBytes(32).toString('hex');
  async function start(enabled: boolean, ops = false, demo = false) {
    const config = new ConfigService(
      validateEnvironment({
        ...process.env,
        SWAGGER_ENABLED: String(enabled),
        OPS_API_ENABLED: String(ops),
        OPS_API_KEY: key,
        DEMO_MODE_ENABLED: String(demo),
      }),
    );
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ConfigService)
      .useValue(config)
      .overrideProvider(SessionRedisService)
      .useValue(createSessionStoreStub())
      .overrideProvider(DataSource)
      .useValue({ isInitialized: false, manager: {} })
      .compile();
    const app = module.createNestApplication();
    configureSwagger(app);
    await app.init();
    return app;
  }
  it('does not mount documentation or assets when disabled', async () => {
    const app = await start(false, true, true);
    try {
      for (const path of [
        '/api/docs',
        '/api/docs-json',
        '/api/docs-yaml',
        '/api/docs/swagger-ui-init.js',
        '/api/docs/swagger-ui.css',
      ])
        await request(app.getHttpServer()).get(path).expect(404);
    } finally {
      await app.close();
    }
  });

  it.each([
    [false, false],
    [true, false],
    [false, true],
    [true, true],
  ])('publishes the contract with ops=%s and demo=%s', async (ops, demo) => {
    const app = await start(true, ops, demo);
    try {
      const http = request(app.getHttpServer());
      await http.get('/api/docs').expect(200, /swagger-ui/);
      const init = await http.get('/api/docs/swagger-ui-init.js').expect(200);
      const json = await http.get('/api/docs-json').expect(200);
      const {
        paths,
        components: { securitySchemes, schemas },
      } = json.body;
      for (const source of [json.text, init.text]) {
        expect(source).not.toMatch(/x-requested-with|xmlhttprequest/i);
        for (const secret of [
          key,
          process.env.JWT_SECRET!,
          process.env.SESSION_SECRET!,
          process.env.VERIFICATION_SECRET!,
        ])
          expect(source.includes(secret)).toBe(false);
        expect(source).not.toMatch(
          /sessionHash|passwordChangedAt|credentialBinding|codeHash|\$argon2id\$/,
        );
        expect(source.includes('/api/ops/')).toBe(ops);
        expect(source.includes('X-Demo-Mode')).toBe(demo);
      }
      expect(init.text).not.toContain('requestInterceptor');
      expect(securitySchemes.bearer).toMatchObject({
        type: 'http',
        scheme: 'bearer',
      });
      expect(securitySchemes.session).toMatchObject({
        in: 'cookie',
        name: 'member.sid',
      });
      expect(Boolean(securitySchemes.operator)).toBe(ops);
      expect(Boolean(schemas.CreateAdmin)).toBe(ops);
      expect(paths['/api/auth/refresh'].post.security).toEqual([
        { session: [] },
      ]);
      expect(paths['/api/auth/logout'].put.security).toEqual([
        { session: [] },
        {},
      ]);
      expect(schemas.UpdateUser.properties.status.enum).toEqual([
        'ACTIVE',
        'PAUSED',
      ]);
      expect(schemas.UpdateUser.required ?? []).not.toContain('status');
      expect(schemas.UserStatus.enum).toEqual(['CREATED', 'ACTIVE', 'PAUSED']);
      expect(
        paths['/api/users/{userId}'].put.responses[409].content[
          'application/json'
        ].examples,
      ).toHaveProperty('INVALID_STATUS_TRANSITION');
      expect(paths['/api/auth/me'].get.security).toEqual([{ bearer: [] }]);
      const login = paths['/api/auth/login'].post;
      expect(login.security).toBeUndefined();
      expect(login.requestBody.content['application/json'].schema.$ref).toBe(
        '#/components/schemas/Login',
      );
      expect(schemas.Login.required).toEqual(['loginId', 'password']);
      const ok = login.responses[200].content['application/json'];
      expect(ok.schema.properties.data.oneOf).toHaveLength(2);
      expect(Object.keys(ok.examples)).toEqual([
        'AUTHENTICATED',
        'EMAIL_VERIFICATION_REQUIRED',
      ]);
      expect(
        login.responses[403].content['application/json'].examples,
      ).toHaveProperty('PASSWORD_LOCKED');
      expect(login.responses[429].headers).toHaveProperty('Retry-After');
      expect(schemas.UserProfile.properties).not.toHaveProperty('password');
      expect(schemas.UserProfile.properties).not.toHaveProperty(
        'withdrawalReason',
      );
      expect(schemas.WithdrawUser.required).toEqual(['reason']);
      expect(
        paths['/api/users/{userId}'].delete.requestBody.content[
          'application/json'
        ].schema.$ref,
      ).toBe('#/components/schemas/WithdrawUser');
      expect(
        paths['/health/ready'].get.responses[503].content['application/json']
          .schema.required,
      ).toEqual(['statusCode', 'message', 'error']);
      const expected = [
        'get /',
        'get /health/live',
        'get /health/ready',
        'get /api/auth/me',
        'put /api/auth/logout',
        ...[
          'register',
          'login',
          'activate',
          'refresh',
          'password/forgot',
          'password/verify',
          'password/reset',
        ].map((path) => 'post /api/auth/' + path),
        'post /api/verification/resend',
        'get /api/users',
        'get /api/users/{userId}',
        'put /api/users/{userId}',
        'delete /api/users/{userId}',
        ...[
          'summary',
          'user-status',
          'registrations',
          'recent-users',
          'recent-logins',
        ].map((path) => 'get /api/dashboard/' + path),
        ...(ops
          ? ['post /api/ops/admins', 'put /api/ops/admins/{userId}']
          : []),
      ];
      for (const entry of expected) {
        const [method, path] = entry.split(' ');
        const operation = paths[path][method];
        expect(operation.responses[200].content).toBeDefined();
        expect(operation.parameters).not.toContainEqual(
          expect.objectContaining({ name: 'authorization' }),
        );
        for (const name of ['X-Demo-Mode', 'X-Demo-Delay'])
          expect(
            (operation.parameters ?? []).some(
              (p: { name: string }) => p.name === name,
            ),
          ).toBe(demo && path.startsWith('/api/dashboard/'));
      }
      for (const [, name] of json.text.matchAll(
        /"#\/components\/schemas\/(\w+)"/g,
      ))
        expect(schemas).toHaveProperty(name);
    } finally {
      await app.close();
    }
  });
});
