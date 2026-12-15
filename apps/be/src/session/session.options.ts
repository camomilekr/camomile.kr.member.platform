import type { ConfigService } from '@nestjs/config';

export const SESSION_COOKIE_NAME = 'member.sid';

export function getSessionOptions(config: ConfigService) {
  const redisUrl = config.get<string>('REDIS_URL') ?? 'redis://127.0.0.1:6379';
  try {
    const url = new URL(redisUrl);
    if (!['redis:', 'rediss:'].includes(url.protocol) || !url.hostname) {
      throw new Error();
    }
  } catch {
    throw new Error('REDIS_URL must be a valid redis:// or rediss:// URL');
  }

  const secret = config.get<string>('SESSION_SECRET');
  if (!secret || Buffer.byteLength(secret) < 32) {
    throw new Error('SESSION_SECRET must contain at least 32 bytes');
  }

  const integer = (key: string, fallback: number, min = 1, max = 31536000) => {
    const raw = config.get<string>(key) ?? String(fallback);
    const value = Number(raw);
    if (
      !/^\d+$/.test(raw) ||
      !Number.isSafeInteger(value) ||
      value < min ||
      value > max
    ) {
      throw new Error(`${key} must be an integer between ${min} and ${max}`);
    }
    return value;
  };

  return {
    redisUrl,
    secret,
    prefix: `member-platform:${config.get<string>('NODE_ENV') ?? 'development'}:session:`,
    secure: config.get<string>('NODE_ENV') === 'production',
    ttlSeconds: integer('SESSION_TTL_SECONDS', 86400),
    rememberTtlSeconds: integer('SESSION_REMEMBER_TTL_SECONDS', 2592000),
    trustProxyHops: integer('TRUST_PROXY_HOPS', 0, 0, 10),
  };
}
