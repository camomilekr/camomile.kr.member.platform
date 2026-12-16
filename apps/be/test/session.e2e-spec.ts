import { ratePolicy } from '../src/config/rate-policy';
import { ConfigService } from '@nestjs/config';
import { Controller, Get, Res, Req } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import request from 'supertest';
import { SessionModule } from '../src/session/session.module';
import { SessionService } from '../src/session/session.service';
import { SessionRedisService } from '../src/session/session-redis.service';
import { getSessionOptions } from '../src/session/session.options';
import { createSessionStoreStub } from './session-store.stub';

@Controller('api/auth')
class TestController {
  constructor(private readonly sessions: SessionService) {}
  @Get('proxy')
  proxy(@Req() req: Request) {
    return { ip: req.ip, protocol: req.protocol };
  }
  @Get('cookie')
  async cookie(@Res({ passthrough: true }) response: Response) {
    const { session, id } = await this.sessions.establish(1, null);
    this.sessions.setCookie(response, session, id);
    return {};
  }
}

it('starts a fresh stub window only after the last reservation is released', async () => {
  const store = createSessionStoreStub();
  const reserve = (ticket: string) => store.consume('account', 2, 60, ticket);
  const now = jest.spyOn(Date, 'now').mockReturnValue(0);
  try {
    await reserve('a');
    await reserve('b');
    now.mockReturnValue(20_000);
    await store.release('account', 'a');
    await reserve('c');
    expect(await reserve('blocked')).toBe(40_000);
    await store.release('account', 'b');
    await store.release('account', 'c');
    await reserve('d');
    await reserve('e');
    expect(await reserve('blocked')).toBe(60_000);
  } finally {
    now.mockRestore();
  }
});

it.each([0, 1])(
  'sets Secure on production cookies with %i trusted hops',
  async (hops) => {
    const config = new ConfigService({
      NODE_ENV: 'production',
      LOGIN_MAX_FAILED_ATTEMPTS: 5,
      ratePolicy: ratePolicy({}),
      TRUST_PROXY_HOPS: String(hops),
    });
    const module = await Test.createTestingModule({
      imports: [SessionModule],
      controllers: [TestController],
    })
      .overrideProvider(SessionRedisService)
      .useValue(createSessionStoreStub())
      .useMocker((token) => (token === ConfigService ? config : undefined))
      .compile();
    const app = module.createNestApplication();
    try {
      await app.init();
      expect(app.getHttpAdapter().getInstance().get('trust proxy')).toBe(hops);
      const forwarded = await request(app.getHttpServer())
        .get('/api/auth/proxy')
        .set('X-Forwarded-For', '192.0.2.9, 192.0.2.1')
        .set('X-Forwarded-Proto', 'https')
        .expect(200);
      expect(forwarded.body.protocol).toBe(hops ? 'https' : 'http');
      if (hops) expect(forwarded.body.ip).toBe('192.0.2.1');
      else expect(forwarded.body.ip).toMatch(/127\.0\.0\.1$|^::1$/);
      const r = await request(app.getHttpServer())
        .get('/api/auth/cookie')
        .set('X-Forwarded-Proto', 'https')
        .expect(200);
      expect(r.headers['set-cookie'][0].includes('Secure')).toBe(true);
    } finally {
      await app.close();
    }
  },
);

it('maps driver failures to 503 without exposing their details', async () => {
  const redis = new SessionRedisService(new ConfigService());
  const session = {
    userId: 1,
    sessionHash: 'a'.repeat(64),
    expiresAt: Date.now() + 10000,
  };
  for (const work of [
    () => redis.consume('example', 5, 60, ''),
    () => redis.release('example', 'ticket'),
    () => redis.loginFailures(1, 5, 'mismatch'),
    () => redis.clearLoginFailures(1),
    () => redis.read(1),
    () => redis.replace(session, null),
    () => redis.revoke(1, session.sessionHash),
  ]) {
    await expect(work()).rejects.toMatchObject({
      status: 503,
      message: 'Session storage is unavailable',
    });
  }
});

(process.env.SESSION_TEST_REDIS_URL ? it : it.skip)(
  'shares fixed TTL sessions across instances and restarts with conditional deletion',
  async () => {
    const config = new ConfigService({
      NODE_ENV: 'test-' + randomUUID(),
      REDIS_URL: process.env.SESSION_TEST_REDIS_URL,
    });
    const first = new SessionRedisService(config);
    const second = new SessionRedisService(config);
    const restarted = new SessionRedisService(config);
    const key = getSessionOptions(config).prefix + '1';
    try {
      await first.onModuleInit();
      await second.onModuleInit();
      const { session } = await new SessionService(config, first).establish(
        1,
        null,
      );
      expect(await second.read(1)).toEqual(session);
      expect(await second.client.pExpireTime(key)).toBe(session.expiresAt);
      await first.onApplicationShutdown();
      expect(first.client.isOpen).toBe(false);
      await restarted.onModuleInit();
      expect(await restarted.read(1)).toEqual(session);
      const next = await new SessionService(config, second).establish(
        1,
        session.sessionHash,
      );
      expect(await restarted.replace(session, null)).toBe(false);
      expect(await restarted.replace(session, session.sessionHash)).toBe(false);
      expect(await restarted.revoke(1, session.sessionHash)).toBe(false);
      expect(await restarted.read(1)).toEqual(next.session);
      expect(
        await restarted.replace(
          { ...next.session, expiresAt: Date.now() + 100 },
          next.session.sessionHash,
        ),
      ).toBe(true);
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(await second.read(1)).toBeNull();
      expect(await restarted.replace(session, next.session.sessionHash)).toBe(
        false,
      );
      expect(await second.read(1)).toBeNull();
    } finally {
      if (second.client.isReady) await second.client.del(key);
      await Promise.all(
        [first, second, restarted].map((client) =>
          client.onApplicationShutdown(),
        ),
      );
    }
  },
);
