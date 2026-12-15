import {
  Controller,
  Get,
  Post,
  Delete,
  Req,
  Res,
  UseGuards,
  type INestApplication,
} from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { Request, Response } from 'express';
import request from 'supertest';
import type { SessionData } from 'express-session';
import { SessionModule } from '../src/session/session.module';
import { SessionService } from '../src/session/session.service';
import { SessionAuthGuard } from '../src/session/session-auth.guard';
import { SessionRedisService } from '../src/session/session-redis.service';
import { HealthModule } from '../src/health/health.module';
import { createSessionStoreStub } from './session-store.stub';

// These routes exist only inside the test app. They never authenticate real users.
@Controller('session-test')
class SessionTestController {
  constructor(private readonly sessions: SessionService) {}

  @Get('anonymous')
  anonymous() {
    return { ok: true };
  }

  @Post('login')
  async login(@Req() req: Request) {
    await this.sessions.establish(
      req,
      'verified-test-user',
      req.body?.rememberMe === true,
    );
    return { ok: true };
  }

  @Get('me')
  @UseGuards(SessionAuthGuard)
  me(@Req() req: Request) {
    return { userId: this.sessions.getUserId(req) };
  }

  @Delete('logout')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.sessions.destroy(req, res);
    return { ok: true };
  }
}

const settings = {
  NODE_ENV: 'test',
  SESSION_SECRET: 'test-session-secret-with-at-least-32-bytes',
  REDIS_URL: process.env.SESSION_TEST_REDIS_URL ?? 'redis://127.0.0.1:6379',
  SESSION_TTL_SECONDS: '60',
  SESSION_REMEMBER_TTL_SECONDS: '120',
  TRUST_PROXY_HOPS: '0',
};

async function createApp(
  store = createSessionStoreStub(),
  overrides = {},
  realRedis = false,
) {
  const builder = Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
      SessionModule,
      HealthModule,
    ],
    controllers: [SessionTestController],
  })
    .overrideProvider(ConfigService)
    .useValue(new ConfigService({ ...settings, ...overrides }));
  if (!realRedis) builder.overrideProvider(SessionRedisService).useValue(store);
  const module = await builder.compile();
  const app = module.createNestApplication();
  app.useLogger(false);
  await app.init();
  return app;
}

function cookie(res: request.Response): string {
  const cookies = res.headers['set-cookie'] as unknown as string[];
  return cookies[0].split(';')[0];
}

function sessionId(value: string) {
  return decodeURIComponent(value.split('=')[1]).slice(2).split('.')[0];
}

function readSession(
  store: ReturnType<typeof createSessionStoreStub>['store'],
  id: string,
) {
  return new Promise<SessionData | null | undefined>((resolve, reject) =>
    store.get(id, (err, data) => (err ? reject(err) : resolve(data))),
  );
}

describe('Session lifecycle (e2e)', () => {
  let app: INestApplication;
  let stub: ReturnType<typeof createSessionStoreStub>;
  beforeEach(async () => {
    stub = createSessionStoreStub();
    app = await createApp(stub);
  });
  afterEach(async () => {
    await app.close();
  });

  it('does not create anonymous sessions and rejects missing or forged cookies', async () => {
    const anonymous = await request(app.getHttpServer())
      .get('/session-test/anonymous')
      .expect(200);
    expect(anonymous.headers['set-cookie']).toBeUndefined();
    await request(app.getHttpServer()).get('/session-test/me').expect(401);
    await request(app.getHttpServer())
      .get('/session-test/me')
      .set('Cookie', 'member.sid=s%3Aforged.invalid')
      .expect(401);
  });

  it('stores identity, restores it on a new client, and removes it on logout', async () => {
    const login = await request(app.getHttpServer())
      .post('/session-test/login')
      .send({ rememberMe: true })
      .expect(201);
    const value = cookie(login);
    expect(login.headers['set-cookie'][0]).toMatch(/HttpOnly/);
    expect(login.headers['set-cookie'][0]).toMatch(/SameSite=Lax/);
    expect(login.headers['set-cookie'][0]).toMatch(/Expires=/);
    await request(app.getHttpServer())
      .get('/session-test/me')
      .set('Cookie', value)
      .expect(200)
      .expect({ userId: 'verified-test-user' });
    const logout = await request(app.getHttpServer())
      .delete('/session-test/logout')
      .set('Cookie', value)
      .expect(200);
    expect(logout.headers['set-cookie'][0]).toContain(
      'Expires=Thu, 01 Jan 1970',
    );
    expect(await readSession(stub.store, sessionId(value))).toBeFalsy();
    await request(app.getHttpServer())
      .get('/session-test/me')
      .set('Cookie', value)
      .expect(401);
  });

  it('uses a browser-session cookie for ordinary login and rotates IDs on relogin', async () => {
    const first = await request(app.getHttpServer())
      .post('/session-test/login')
      .send({ rememberMe: true })
      .expect(201);
    const oldCookie = cookie(first);
    const second = await request(app.getHttpServer())
      .post('/session-test/login')
      .set('Cookie', oldCookie)
      .send({ rememberMe: false })
      .expect(201);
    expect(cookie(second)).not.toBe(oldCookie);
    expect(second.headers['set-cookie'][0]).not.toContain('Expires=');
    expect(await readSession(stub.store, sessionId(oldCookie))).toBeFalsy();
    await request(app.getHttpServer())
      .get('/session-test/me')
      .set('Cookie', oldCookie)
      .expect(401);
    await request(app.getHttpServer())
      .get('/session-test/me')
      .set('Cookie', cookie(second))
      .expect(200);
  });

  it('rejects expired authentication even if the store still returns the record', async () => {
    const login = await request(app.getHttpServer())
      .post('/session-test/login')
      .expect(201);
    const value = cookie(login);
    const id = sessionId(value);
    const data = (await readSession(stub.store, id))!;
    data.auth!.expiresAt = Date.now() - 1;
    await new Promise<void>((resolve, reject) =>
      stub.store.set(id, data, (error) => (error ? reject(error) : resolve())),
    );
    await request(app.getHttpServer())
      .get('/session-test/me')
      .set('Cookie', value)
      .expect(401);
  });

  it('returns 503 on store read failure while keeping health checks independent', async () => {
    const login = await request(app.getHttpServer())
      .post('/session-test/login')
      .expect(201);
    jest
      .spyOn(stub.store, 'get')
      .mockImplementation((_id, callback) =>
        callback?.(new Error('private driver detail')),
      );
    const failed = await request(app.getHttpServer())
      .get('/session-test/me')
      .set('Cookie', cookie(login))
      .expect(503);
    expect(JSON.stringify(failed.body)).not.toContain('private driver detail');
    await request(app.getHttpServer())
      .get('/health/live')
      .set('Cookie', cookie(login))
      .expect(200);
  });

  it('does not report login success when saving fails', async () => {
    jest
      .spyOn(stub.store, 'set')
      .mockImplementation((_id, _data, callback) =>
        callback?.(new Error('save failed')),
      );
    await request(app.getHttpServer()).post('/session-test/login').expect(503);
  });

  it('does not report logout success when deletion fails', async () => {
    const login = await request(app.getHttpServer())
      .post('/session-test/login')
      .expect(201);
    jest
      .spyOn(stub.store, 'destroy')
      .mockImplementation((_id, callback) =>
        callback?.(new Error('delete failed')),
      );
    await request(app.getHttpServer())
      .delete('/session-test/logout')
      .set('Cookie', cookie(login))
      .expect(503);
  });
});

describe('Production session cookie (e2e)', () => {
  it('requires HTTPS and uses only explicitly configured trusted proxies', async () => {
    const app = await createApp(createSessionStoreStub(), {
      NODE_ENV: 'production',
      TRUST_PROXY_HOPS: '1',
    });
    try {
      const plain = await request(app.getHttpServer())
        .post('/session-test/login')
        .expect(201);
      expect(plain.headers['set-cookie']).toBeUndefined();
      const secure = await request(app.getHttpServer())
        .post('/session-test/login')
        .set('X-Forwarded-Proto', 'https')
        .expect(201);
      expect(secure.headers['set-cookie'][0]).toContain('Secure');
    } finally {
      await app.close();
    }
  });
});

const redisDescribe = process.env.SESSION_TEST_REDIS_URL
  ? describe
  : describe.skip;
redisDescribe('Real Redis session integration (opt-in)', () => {
  it('persists across app restarts, applies fixed TTL, rotates, expires, deletes, and closes connections', async () => {
    let app = await createApp(undefined, {}, true);
    let value: string;
    try {
      const login = await request(app.getHttpServer())
        .post('/session-test/login')
        .send({ rememberMe: true })
        .expect(201);
      value = cookie(login);
      const redis = app.get(SessionRedisService);
      const key = `${redis.store.prefix}${sessionId(value)}`;
      expect(await redis.client.ttl(key)).toBeGreaterThan(115);
      await app.close();
      expect(redis.client.isOpen).toBe(false);
      app = await createApp(undefined, {}, true);
      await request(app.getHttpServer())
        .get('/session-test/me')
        .set('Cookie', value)
        .expect(200);
      const secondRedis = app.get(SessionRedisService);
      await secondRedis.client.expire(key, 40);
      await request(app.getHttpServer())
        .get('/session-test/me')
        .set('Cookie', value)
        .expect(200);
      expect(await secondRedis.client.ttl(key)).toBeLessThanOrEqual(40);
      const relogin = await request(app.getHttpServer())
        .post('/session-test/login')
        .set('Cookie', value)
        .expect(201);
      expect(await secondRedis.client.exists(key)).toBe(0);
      value = cookie(relogin);
      const normalKey = `${secondRedis.store.prefix}${sessionId(value)}`;
      expect(await secondRedis.client.ttl(normalKey)).toBeGreaterThan(55);
      await request(app.getHttpServer())
        .delete('/session-test/logout')
        .set('Cookie', value)
        .expect(200);
      expect(await secondRedis.client.exists(normalKey)).toBe(0);
      const expiring = await request(app.getHttpServer())
        .post('/session-test/login')
        .expect(201);
      value = cookie(expiring);
      await secondRedis.client.pExpire(
        `${secondRedis.store.prefix}${sessionId(value)}`,
        1,
      );
      await new Promise((resolve) => setTimeout(resolve, 10));
      await request(app.getHttpServer())
        .get('/session-test/me')
        .set('Cookie', value)
        .expect(401);
    } finally {
      await app.close();
    }
  });
});
