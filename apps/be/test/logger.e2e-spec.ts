import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  type INestApplication,
  Post,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  LoggerErrorInterceptor,
  PARAMS_PROVIDER_TOKEN,
  type Params,
} from 'nestjs-pino';
import request from 'supertest';
import type { App } from 'supertest/types';
import { loggerOptions } from '../src/logger/logger.config';
import { LoggerModule } from '../src/logger/logger.module';

@Controller('logger-test')
class LoggerTestController {
  @Post()
  echo(@Body() body: unknown) {
    return body;
  }

  @Get('text')
  text() {
    return 'Hello World!';
  }

  @Post('empty')
  @HttpCode(204)
  empty() {
    return { ignored: true };
  }

  @Post('bad-request')
  badRequest() {
    throw new BadRequestException('Invalid input');
  }

  @Get('database-error')
  databaseError() {
    throw Object.assign(new Error('private-failing-row'), {
      parameters: ['private-password-hash'],
    });
  }

  @Get('error')
  error() {
    throw new Error('Test failure');
  }
}

interface HttpLog {
  level: number;
  reqId: number;
  req: { body?: unknown; headers: Record<string, unknown> };
  res: { body?: unknown; statusCode: number };
  err?: { message: string };
  responseTime: number;
}

describe('HTTP body logging (e2e)', () => {
  let app: INestApplication<App>;
  const lines: string[] = [];
  const lastLog = () => JSON.parse(lines.at(-1)!) as HttpLog;

  beforeAll(async () => {
    const params: Params = {
      pinoHttp: [
        { ...loggerOptions, level: 'info' },
        { write: (line: string) => lines.push(line) },
      ],
    };
    const module = await Test.createTestingModule({
      imports: [LoggerModule],
      controllers: [LoggerTestController],
    })
      .overrideProvider(PARAMS_PROVIDER_TOKEN)
      .useValue(params)
      .compile();

    app = module.createNestApplication({ logger: false });
    app.useGlobalInterceptors(new LoggerErrorInterceptor());
    await app.init();
  });

  beforeEach(() => {
    lines.length = 0;
  });

  afterAll(async () => {
    await app.close();
  });

  it('redacts operator authorization, query keys and request bodies', async () => {
    await request(app.getHttpServer())
      .post('/api/ops/admins?opsApiKey=private-query')
      .set('Authorization', 'ApiKey private-header')
      .send({ password: 'private-password', extra: 'private-body' })
      .expect(404);
    expect(lines.join('')).not.toContain('private-');
    expect(lastLog().req.headers.authorization).toBe('[Redacted]');
  });

  it('omits activation and password recovery credentials from request and response logs', async () => {
    const payload = {
      verificationId: 'private-id',
      resetToken: 'private-token',
      resetTokenHash: 'private-hash',
      newPassword: 'private-password',
      verificationSecret: 'private-secret',
      credentialBinding: 'private-binding',
    };
    await request(app.getHttpServer())
      .post('/logger-test?code=private-code&keyword=private-search')
      .send(payload)
      .expect(201);
    expect(lines.join('')).not.toContain('private-');
    for (const path of [
      'activate',
      'password/forgot',
      'password/verify',
      'password/reset',
    ]) {
      await request(app.getHttpServer())
        .post('/api/auth/' + path)
        .send({ loginId: 'private-email', code: 'private-code', ...payload })
        .expect(404);
    }
    expect(lines.join('')).not.toContain('private-');
  });

  it('logs JSON request/response bodies once without changing the response', async () => {
    const body = { name: 'member', items: [1, 2], active: true };
    await request(app.getHttpServer())
      .post('/logger-test')
      .send(body)
      .expect(201, body);

    expect(lines).toHaveLength(1);
    expect(lastLog()).toMatchObject({
      level: 30,
      req: { body },
      res: { body, statusCode: 201 },
      responseTime: expect.any(Number),
      reqId: expect.any(Number),
    });
  });

  it('redacts withdrawal free text in request, response and nested fields', async () => {
    const body = {
      reason: 'private-withdrawal',
      nested: { withdrawal_reason: 'private-reason' },
    };
    await request(app.getHttpServer())
      .post('/logger-test')
      .send(body)
      .expect(201, body);
    expect(lines.join('')).not.toContain('private-');
    expect(lastLog().req.body).toEqual({
      reason: '[Redacted]',
      nested: { withdrawal_reason: '[Redacted]' },
    });
    expect(lastLog().res.body).toEqual(lastLog().req.body);
  });

  it('masks nested credentials and headers without mutating the payload', async () => {
    const body = {
      password: 'private-password',
      passwordHash: 'private-hash',
      users: [{ access_token: 'private-token', name: 'member' }],
      nested: { clientSecret: 'private-secret' },
    };
    await request(app.getHttpServer())
      .post('/logger-test')
      .set('Authorization', 'Bearer private-authorization')
      .set('Cookie', 'session=private-cookie')
      .send(body)
      .expect(201, body);

    const masked = {
      password: '[Redacted]',
      passwordHash: '[Redacted]',
      users: [{ access_token: '[Redacted]', name: 'member' }],
      nested: { clientSecret: '[Redacted]' },
    };
    expect(lastLog()).toMatchObject({
      req: {
        body: masked,
        headers: { authorization: '[Redacted]', cookie: '[Redacted]' },
      },
      res: { body: masked },
    });
    expect(lines.join('')).not.toContain('private-');
  });

  it('logs plain text responses', async () => {
    await request(app.getHttpServer())
      .get('/logger-test/text')
      .expect(200, 'Hello World!');
    expect(lastLog().res.body).toBe('Hello World!');
  });

  it('omits bodies for responses with no content', async () => {
    await request(app.getHttpServer()).post('/logger-test/empty').expect(204);
    expect(lastLog().res).not.toHaveProperty('body');
  });

  it('logs request and exception response bodies for 400 errors', async () => {
    const body = { name: 'invalid' };
    const response = await request(app.getHttpServer())
      .post('/logger-test/bad-request')
      .send(body)
      .expect(400);
    expect(lastLog()).toMatchObject({
      level: 40,
      req: { body },
      res: { statusCode: 400, body: response.body },
    });
  });

  it('omits failing row details and password parameters from database errors', async () => {
    await request(app.getHttpServer())
      .get('/logger-test/database-error')
      .expect(500);
    expect(lastLog().err?.message).toBe('Database operation failed');
    expect(lines.join('')).not.toContain('private-');
  });

  it('logs unhandled errors and their final response bodies', async () => {
    const response = await request(app.getHttpServer())
      .get('/logger-test/error')
      .expect(500);
    expect(lastLog()).toMatchObject({
      level: 50,
      err: { message: 'Test failure' },
      res: { statusCode: 500, body: response.body },
    });
  });

  it('logs 404 responses outside controller routes', async () => {
    const response = await request(app.getHttpServer())
      .get('/missing')
      .expect(404);
    expect(lastLog()).toMatchObject({
      level: 40,
      res: { statusCode: 404, body: response.body },
    });
  });
});
