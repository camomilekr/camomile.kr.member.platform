import { verificationPolicy } from '../src/config/verification-policy';
import { ratePolicy } from '../src/config/rate-policy';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { type INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { AuthCryptoService } from '../src/auth/auth-crypto.service';
import { UserStatus } from '../src/user/user.entity';
import { AppModule } from '../src/app.module';
import { browserPolicy, configureCors } from '../src/config/browser-policy';
import { SessionRedisService } from '../src/session/session-redis.service';
import { createSessionStoreStub } from './session-store.stub';

process.env.LOG_LEVEL = 'silent';
const origin = 'https://app.example.com';
const extra = 'https://other.example.com';
const csrf = { Origin: origin, 'X-Requested-With': 'XMLHttpRequest' };

async function create(
  config: Record<string, unknown> = { APP_ORIGIN: origin },
  hops = 0,
) {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(DataSource)
    .useValue({ isInitialized: false, manager: {} })
    .overrideProvider(SessionRedisService)
    .useValue(createSessionStoreStub())
    .overrideProvider(ConfigService)
    .useValue(
      new ConfigService({
        browserPolicy: browserPolicy(config),
        verificationPolicy: verificationPolicy({}),
        LOGIN_MAX_FAILED_ATTEMPTS: 5,
        ratePolicy: ratePolicy({}),
        TRUST_PROXY_HOPS: String(hops),
      }),
    )
    .compile();
  const app = module.createNestApplication();
  const enable = jest.spyOn(app, 'enableCors');
  configureCors(app);
  await app.init();
  return { app, enable };
}

describe('Browser security', () => {
  let app: INestApplication;
  afterEach(async () => {
    await app?.close();
  });
  it('accepts the FE origin with development defaults and CORS disabled', async () => {
    const server = await create({ NODE_ENV: 'development' });
    app = server.app;
    expect(server.enable).not.toHaveBeenCalled();
    const logout = (from: string) =>
      request(app.getHttpServer())
        .put('/api/auth/logout')
        .set('Origin', from)
        .set('X-Requested-With', 'XMLHttpRequest');
    await logout('http://127.0.0.1:5173').expect(200);
    await logout('http://localhost:5173').expect(403);
  });

  it.each([undefined, ''])(
    'keeps CSRF active without CORS (%p)',
    async (value) => {
      const server = await create({
        APP_ORIGIN: origin,
        CORS_ALLOWED_ORIGINS: value,
      });
      app = server.app;
      expect(server.enable).not.toHaveBeenCalled();
      const client = request(app.getHttpServer());
      const response = await client
        .put('/api/auth/logout')
        .set(csrf)
        .set('Host', 'internal:3000')
        .expect(200);
      expect(response.headers['access-control-allow-origin']).toBeUndefined();
      await client
        .put('/api/auth/logout')
        .set(csrf)
        .set('Origin', extra)
        .expect(403);
    },
  );
  it('limits preflight and credentialed requests to configured origins', async () => {
    ({ app } = await create({
      APP_ORIGIN: origin,
      CORS_ALLOWED_ORIGINS: ' ' + extra + ', https://second.example.com ',
    }));
    const client = request(app.getHttpServer());
    for (const allowed of [extra, 'https://second.example.com']) {
      const preflight = await client
        .options('/api/auth/logout')
        .set('Origin', allowed)
        .set('Access-Control-Request-Method', 'PUT')
        .set(
          'Access-Control-Request-Headers',
          'x-requested-with,content-type,authorization',
        )
        .expect(204);
      expect(preflight.headers['access-control-allow-origin']).toBe(allowed);
      expect(preflight.headers['access-control-allow-credentials']).toBe(
        'true',
      );
      expect(preflight.headers['access-control-allow-methods']).toContain(
        'PUT',
      );
      expect(preflight.headers['access-control-allow-headers']).toContain(
        'X-Requested-With',
      );
      const demo = await client
        .options('/api/dashboard/summary')
        .set('Origin', allowed)
        .set('Access-Control-Request-Method', 'GET')
        .set(
          'Access-Control-Request-Headers',
          'authorization,x-demo-mode,x-demo-delay',
        )
        .expect(204);
      for (const header of ['Authorization', 'X-Demo-Mode', 'X-Demo-Delay'])
        expect(demo.headers['access-control-allow-headers']).toContain(header);
      const actual = await client
        .put('/api/auth/logout')
        .set(csrf)
        .set('Origin', allowed)
        .expect(200);
      expect(actual.headers['access-control-expose-headers']).toContain(
        'Retry-After',
      );
      expect(actual.headers['access-control-allow-origin']).toBe(allowed);
    }
    for (const req of [
      client.options('/api/auth/login'),
      client.post('/api/auth/login').set(csrf).expect(403),
    ]) {
      const response = await req.set('Origin', 'https://denied.example.com');
      expect(response.headers['access-control-allow-origin']).toBeUndefined();
    }
  });
  it('rejects missing, null and forged origins, missing or wrong headers and simple bodies', async () => {
    ({ app } = await create());
    for (const path of [
      'login',
      'register',
      'activate',
      'password/forgot',
      'password/verify',
      'password/reset',
      'resend',
      'refresh',
      'logout',
    ]) {
      const send = () =>
        request(app.getHttpServer())[path === 'logout' ? 'put' : 'post'](
          path === 'resend' ? '/api/verification/resend' : '/api/auth/' + path,
        );
      for (const req of [
        send().set('Origin', origin),
        send().set('X-Requested-With', 'XMLHttpRequest'),
        send().set(csrf).set('X-Requested-With', 'wrong'),
        send().set(csrf).set('Origin', 'null'),
        send()
          .set(csrf)
          .set('Origin', 'https://bad.example.com')
          .set('Host', 'bad.example.com'),
        send().set(csrf).type('form').send({ x: 1 }),
        send().set(csrf).type('text').send('hello'),
      ]) {
        const r = await req.expect(403);
        expect(r.body).toMatchObject({
          status: 403,
          data: null,
          error: { code: 'FORBIDDEN' },
        });
      }
    }
    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set(csrf)
      .expect(401);
  });
  it.each([0, 1])(
    'uses Express client IP with %i trusted hops',
    async (hops) => {
      ({ app } = await create(undefined, hops));
      const send = (ip: string) =>
        request(app.getHttpServer())
          .post('/api/auth/register')
          .set(csrf)
          .set('X-Forwarded-For', '203.0.113.1, ' + ip)
          .send({});
      for (let i = 0; i < 5; i++) await send('192.0.2.1').expect(400);
      await send('192.0.2.1').expect(429);
      await send('192.0.2.2').expect(hops ? 400 : 429);
    },
  );
});

(process.env.AUTH_TEST_REDIS_URL ? it : it.skip)(
  'shares an atomic IP window across two Nest servers and expires it',
  async () => {
    const namespace = 'test-' + crypto.randomUUID();
    const apps: INestApplication[] = [];
    const start = async () => {
      const config = new ConfigService({
        NODE_ENV: namespace,
        REDIS_URL: process.env.AUTH_TEST_REDIS_URL,
        browserPolicy: browserPolicy({ APP_ORIGIN: origin }),
        verificationPolicy: verificationPolicy({}),
        LOGIN_MAX_FAILED_ATTEMPTS: 5,
        ratePolicy: ratePolicy({ RATE_REGISTER_SECONDS: '1' }),
      });
      const module = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(DataSource)
        .useValue({ isInitialized: false, manager: {} })
        .overrideProvider(ConfigService)
        .useValue(config)
        .compile();
      const app = module.createNestApplication();
      apps.push(app);
      await app.init();
      return request(app.getHttpServer());
    };
    try {
      const servers = [await start(), await start()];
      const send = (index: number) =>
        servers[index % 2].post('/api/auth/register').set(csrf).send({});
      const responses = await Promise.all(
        Array.from({ length: 16 }, (_, i) => send(i)),
      );
      expect(responses.filter((r) => r.status === 400)).toHaveLength(5);
      expect(responses.filter((r) => r.status === 429)).toHaveLength(11);
      await send(0).expect(429).expect('Retry-After', '1');
      await new Promise((resolve) => setTimeout(resolve, 1100));
      await send(1).expect(400);
      const redis = apps[0].get(SessionRedisService);
      const scoped = await redis.client.keys(redis.ratePrefix + '*');
      if (scoped.length) await redis.client.del(scoped);
      await redis.client.close();
      await send(0).expect(503);
    } finally {
      await Promise.all(apps.map((app) => app.close()));
    }
  },
);

(process.env.AUTH_TEST_REDIS_URL ? it : it.skip)(
  'shares a custom lock threshold across two Nest servers and different client IPs',
  async () => {
    const namespace = 'login-test-' + crypto.randomUUID();
    const apps: INestApplication[] = [];
    const loginId = 'shared@example.org';
    let hash: string;
    const start = async () => {
      const config = new ConfigService({
        NODE_ENV: namespace,
        REDIS_URL: process.env.AUTH_TEST_REDIS_URL,
        TRUST_PROXY_HOPS: '1',
        browserPolicy: browserPolicy({ APP_ORIGIN: origin }),
        verificationPolicy: verificationPolicy({}),
        ratePolicy: ratePolicy({}),
        LOGIN_MAX_FAILED_ATTEMPTS: 3,
      });
      const module = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(DataSource)
        .useValue({
          isInitialized: false,
          manager: {
            findOne: async () => ({
              userId: 18,
              password: hash,
              status: UserStatus.ACTIVE,
            }),
          },
        })
        .overrideProvider(ConfigService)
        .useValue(config)
        .compile();
      const app = module.createNestApplication();
      apps.push(app);
      await app.init();
      return request(app.getHttpServer());
    };
    try {
      const clients = [await start(), await start()];
      const password = 'test member password';
      hash = await apps[0].get(AuthCryptoService).hash(password);
      const login = (index: number, pass = 'wrong') =>
        clients[index]
          .post('/api/auth/login')
          .set(csrf)
          .set('X-Forwarded-For', '192.0.2.' + (index + 1))
          .send({ loginId, password: pass });
      await Promise.all([login(0).expect(401), login(1).expect(401)]);
      const locked = await login(1).expect(403);
      expect(locked.body.error.code).toBe('PASSWORD_LOCKED');
      expect(locked.body.error.message).toContain('3회');
      expect((await login(0, password).expect(403)).body).toEqual(locked.body);
      const redis = apps[0].get(SessionRedisService);
      expect(
        await redis.client.keys(redis.ratePrefix + 'LOGIN:*'),
      ).toHaveLength(2);
      expect(await redis.client.get(redis.loginFailurePrefix + '18')).toBe('3');
    } finally {
      if (apps.length) {
        const redis = apps[0].get(SessionRedisService);
        const keys = await redis.client.keys(
          'member-platform:' + namespace + ':*',
        );
        if (keys.length) await redis.client.del(keys);
      }
      await Promise.all(apps.map((app) => app.close()));
    }
  },
);
