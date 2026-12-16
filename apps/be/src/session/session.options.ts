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

  const raw = config.get<string>('TRUST_PROXY_HOPS') ?? '0';
  const trustProxyHops = Number(raw);
  if (!/^\d+$/.test(raw) || trustProxyHops > 10)
    throw new Error('TRUST_PROXY_HOPS must be an integer between 0 and 10');

  const namespace = `member-platform:${config.get<string>('NODE_ENV') ?? 'development'}:`;
  return {
    redisUrl,
    secret,
    verificationPrefix: namespace + 'verification:',
    prefix: namespace + 'active:',
    loginFailurePrefix: namespace + 'login-failure:',
    ratePrefix: namespace + 'rate:',
    secure: config.get<string>('NODE_ENV') === 'production',
    trustProxyHops,
  };
}
