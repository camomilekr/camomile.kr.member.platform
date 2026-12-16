import { ConfigService } from '@nestjs/config';
import { ratePolicy } from '../config/rate-policy';
import { RateLimitService } from './rate-limit.service';
import { SessionRedisService } from './session-redis.service';

it('separates scopes, conceals identifiers and releases only the reserved email verification attempt', async () => {
  const config = new ConfigService({
    SESSION_SECRET: 'a-test-session-secret-at-least-32-bytes',
    ratePolicy: ratePolicy({ RATE_LOGIN: '7' }),
  });
  const redis = new SessionRedisService(config);
  const consume = jest.spyOn(redis, 'consume').mockResolvedValue(0);
  const release = jest.spyOn(redis, 'release').mockResolvedValue(undefined);
  const rates = new RateLimitService(config, redis);
  const ip = '192.0.2.12';
  await rates.consume('LOGIN', ip);
  await rates.consume('REGISTER', ip);
  const refund = await rates.reserveVerification('member@example.com');
  await rates.reserveVerification('member@example.com');
  await refund();
  const [login, register, first, next] = consume.mock.calls;
  expect(login).toEqual([
    expect.stringMatching(/^LOGIN:[a-f0-9]{64}$/),
    7,
    60,
    '',
  ]);
  expect(register[0]).toMatch(/^REGISTER:[a-f0-9]{64}$/);
  expect(first[0]).toMatch(/^VERIFICATION_FAILURE:[a-f0-9]{64}$/);
  expect(first[0]).toEqual(next[0]);
  expect(first[3]).not.toEqual(next[3]);
  expect(release).toHaveBeenCalledWith(first[0], first[3]);
});
