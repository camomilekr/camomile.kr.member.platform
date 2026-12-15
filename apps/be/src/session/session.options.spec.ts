import { ConfigService } from '@nestjs/config';
import { getSessionOptions } from './session.options';

const secret = 'a-test-secret-that-is-at-least-32-bytes';
const options = (values: Record<string, unknown>) =>
  getSessionOptions(new ConfigService({ SESSION_SECRET: secret, ...values }));

describe('Session configuration', () => {
  it('defaults to one day / thirty days with secure cookies in production', () => {
    expect(options({ NODE_ENV: 'production' })).toMatchObject({
      secure: true,
      ttlSeconds: 86400,
      rememberTtlSeconds: 2592000,
      trustProxyHops: 0,
    });
  });
  it.each(['', 'short'])(
    'rejects missing or weak session secrets',
    (SESSION_SECRET) => {
      expect(() => options({ SESSION_SECRET })).toThrow('SESSION_SECRET');
    },
  );
  it.each(['https://redis.example', 'not-a-url', 'redis://'])(
    'rejects invalid Redis URLs',
    (REDIS_URL) => {
      expect(() => options({ REDIS_URL })).toThrow('REDIS_URL');
    },
  );
  it.each(['0', '-1', '1.5', 'NaN', '31536001'])(
    'rejects invalid TTLs',
    (value) => {
      expect(() => options({ SESSION_TTL_SECONDS: value })).toThrow(
        'SESSION_TTL_SECONDS',
      );
      expect(() => options({ SESSION_REMEMBER_TTL_SECONDS: value })).toThrow(
        'SESSION_REMEMBER_TTL_SECONDS',
      );
    },
  );
  it('validates proxy hops and separates keys by environment', () => {
    expect(() => options({ TRUST_PROXY_HOPS: '11' })).toThrow(
      'TRUST_PROXY_HOPS',
    );
    expect(options({ NODE_ENV: 'production' }).prefix).not.toBe(
      options({ NODE_ENV: 'development' }).prefix,
    );
  });
});
