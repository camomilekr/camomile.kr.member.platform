import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

function origin(value: unknown, key: string) {
  if (typeof value === 'string') {
    const input = value.trim();
    if (
      /^https?:\/\/(?:[a-z0-9.-]+|\[[a-f0-9:]+\])(?::\d+)?$/.test(input) &&
      URL.canParse(input) &&
      new URL(input).origin === input
    )
      return input;
  }
  throw new Error(`${key} must contain canonical HTTP(S) origins`);
}

export function browserPolicy(config: Record<string, unknown>) {
  const app = origin(
    config.APP_ORIGIN ??
      (config.NODE_ENV === 'production' ? undefined : 'http://127.0.0.1:5173'),
    'APP_ORIGIN',
  );
  const raw = config.CORS_ALLOWED_ORIGINS ?? '';
  if (typeof raw !== 'string') throw new Error('Invalid CORS_ALLOWED_ORIGINS');
  const cors = raw.trim()
    ? raw.split(',').map((item) => origin(item, 'CORS_ALLOWED_ORIGINS'))
    : [];
  return { app, cors };
}

export type BrowserPolicy = ReturnType<typeof browserPolicy>;

export function configureCors(app: INestApplication) {
  const { cors } = app
    .get(ConfigService)
    .getOrThrow<BrowserPolicy>('browserPolicy');
  if (!cors.length) return;
  app.enableCors({
    origin: cors,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Requested-With',
      'X-Demo-Mode',
      'X-Demo-Delay',
    ],
    exposedHeaders: ['Retry-After'],
  });
}
