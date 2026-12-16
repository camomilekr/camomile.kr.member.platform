import { ConfigService } from '@nestjs/config';
import { getSessionOptions } from './session.options';

const secret = 'a-test-secret-that-is-at-least-32-bytes';
const options = (values: Record<string, unknown>) =>
  getSessionOptions(new ConfigService({ SESSION_SECRET: secret, ...values }));

describe('Session configuration', () => {
  it('uses secure cookies in production', () => {
    expect(options({ NODE_ENV: 'production' })).toMatchObject({
      secure: true,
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
  it('validates proxy hops and separates keys by environment', () => {
    expect(() => options({ TRUST_PROXY_HOPS: '11' })).toThrow(
      'TRUST_PROXY_HOPS',
    );
    expect(options({ NODE_ENV: 'production' }).prefix).not.toBe(
      options({ NODE_ENV: 'development' }).prefix,
    );
  });
});
