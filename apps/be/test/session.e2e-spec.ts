import { ConfigService } from '@nestjs/config';
import { Controller, Get, Res } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import type { Response } from 'express';
import request from 'supertest';
import { SessionModule } from '../src/session/session.module';
import { SessionService } from '../src/session/session.service';
import { SessionRedisService } from '../src/session/session-redis.service';
import { getSessionOptions } from '../src/session/session.options';
import { createSessionStoreStub } from './session-store.stub';

@Controller('api/auth')
class TestController {
  constructor(private readonly sessions: SessionService) {}
  @Get('cookie')
  async cookie(@Res({ passthrough: true }) response: Response) {
    const { session, id } = await this.sessions.establish(1, null);
    this.sessions.setCookie(response, session, id);
    return {};
  }
}

it('sets Secure on production cookies and only trusts configured proxies', async () => {
  const config = new ConfigService({
    NODE_ENV: 'production',
    TRUST_PROXY_HOPS: '1',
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
    expect(app.getHttpAdapter().getInstance().get('trust proxy')).toBe(1);
    const r = await request(app.getHttpServer())
      .get('/api/auth/cookie')
      .set('X-Forwarded-Proto', 'https')
      .expect(200);
    expect(r.headers['set-cookie'][0].includes('Secure')).toBe(true);
  } finally {
    await app.close();
  }
});

it('maps driver failures to 503 without exposing their details', async () => {
  const redis = new SessionRedisService(new ConfigService());
  const session = {
    userId: 1,
    sessionHash: 'a'.repeat(64),
    expiresAt: Date.now() + 10000,
  };
  for (const work of [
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
