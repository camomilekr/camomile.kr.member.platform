import { SessionRedisService } from '../src/session/session-redis.service';
import { createSessionStoreStub } from './session-store.stub';
import { Test } from '@nestjs/testing';
import type { Request, Response } from 'express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { HealthService } from '../src/health/health.service';

describe('Database shutdown (e2e)', () => {
  it('drains HTTP before destroying the database and awaits destroy completion', async () => {
    const events: string[] = [];
    let startQuery!: () => void;
    let finishQuery!: () => void;
    let startDestroy!: () => void;
    let finishDestroy!: () => void;
    const queryStarted = new Promise<void>((resolve) => {
      startQuery = resolve;
    });
    const queryGate = new Promise<void>((resolve) => {
      finishQuery = resolve;
    });
    const destroyStarted = new Promise<void>((resolve) => {
      startDestroy = resolve;
    });
    const destroyGate = new Promise<void>((resolve) => {
      finishDestroy = resolve;
    });
    const database = {
      isInitialized: true,
      manager: {},
      query: jest.fn(async () => {
        events.push('query-started');
        startQuery();
        await queryGate;
        events.push('query-finished');
      }),
      destroy: jest.fn(async () => {
        events.push('database-closing');
        startDestroy();
        await destroyGate;
        database.isInitialized = false;
        events.push('database-closed');
      }),
    };
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SessionRedisService)
      .useValue(createSessionStoreStub())
      .overrideProvider(DataSource)
      .useValue(database)
      .compile();
    const app = module.createNestApplication();
    app
      .getHttpAdapter()
      .get('/__test__/query', async (_req: Request, res: Response) => {
        await database.query();
        res.on('finish', () => events.push('http-finished'));
        res.json({ status: 'ok' });
      });
    await app.listen(0, '127.0.0.1');
    let closing: Promise<void> | undefined;
    let closed = false;

    try {
      const response = request(app.getHttpServer())
        .get('/__test__/query')
        .then((result) => result);
      await queryStarted;
      closing = app.close().then(() => {
        closed = true;
        events.push('app-closed');
      });
      finishQuery();
      expect((await response).status).toBe(200);
      await destroyStarted;
      expect(app.get(HealthService).isReady()).toBe(false);
      expect(closed).toBe(false);
      finishDestroy();
      await closing;

      expect(database.destroy).toHaveBeenCalledTimes(1);
      expect(database.isInitialized).toBe(false);
      expect(events).toEqual([
        'query-started',
        'query-finished',
        'http-finished',
        'database-closing',
        'database-closed',
        'app-closed',
      ]);
    } finally {
      finishQuery();
      finishDestroy();
      await (closing ?? app.close());
    }
  });

  it('does not destroy an already closed DataSource again', async () => {
    const database = { isInitialized: false, manager: {}, destroy: jest.fn() };
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SessionRedisService)
      .useValue(createSessionStoreStub())
      .overrideProvider(DataSource)
      .useValue(database)
      .compile();
    const app = module.createNestApplication();
    await app.init();
    await app.close();
    expect(database.destroy).not.toHaveBeenCalled();
  });
});
