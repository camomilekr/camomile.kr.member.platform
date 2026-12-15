import { SessionRedisService } from '../src/session/session-redis.service';
import { createSessionStoreStub } from './session-store.stub';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { HealthService } from '../src/health/health.service';
import { DataSource } from 'typeorm';

describe('Health endpoints (e2e)', () => {
  it('becomes ready after bootstrap and serves independent health endpoints', async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(SessionRedisService)
      .useValue(createSessionStoreStub())
      .overrideProvider(DataSource)
      .useValue({ isInitialized: false, manager: {} })
      .compile();
    const app = module.createNestApplication();

    try {
      expect(app.get(HealthService).isReady()).toBe(false);
      await app.init();

      for (const path of ['/health/live', '/health/ready']) {
        await request(app.getHttpServer())
          .get(path)
          .expect('Cache-Control', 'no-store')
          .expect(200)
          .expect({ status: 'ok' });
      }
    } finally {
      await app.close();
    }
  });

  it('returns readiness 503 while shutdown is in progress, keeping liveness 200', async () => {
    let enterShutdown!: () => void;
    let finishShutdown!: () => void;
    const enteredShutdown = new Promise<void>((resolve) => {
      enterShutdown = resolve;
    });
    const shutdownGate = new Promise<void>((resolve) => {
      finishShutdown = resolve;
    });
    const module = await Test.createTestingModule({
      imports: [AppModule],
      providers: [
        {
          provide: 'TEST_SHUTDOWN_GATE',
          useValue: {
            beforeApplicationShutdown() {
              enterShutdown();
              return shutdownGate;
            },
          },
        },
      ],
    })
      .overrideProvider(SessionRedisService)
      .useValue(createSessionStoreStub())
      .overrideProvider(DataSource)
      .useValue({ isInitialized: false, manager: {} })
      .compile();
    const app = module.createNestApplication();
    await app.init();
    const closing = app.close();

    try {
      await enteredShutdown;
      await request(app.getHttpServer()).get('/health/ready').expect(503);
      await request(app.getHttpServer())
        .get('/health/live')
        .expect(200)
        .expect({ status: 'ok' });
    } finally {
      finishShutdown();
      await closing;
    }
  });
});
