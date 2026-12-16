import { generateSeedData, parseSeedArgs } from './seed-data';
import { validateSeedEnvironment } from './seed-cli';
import { UserStatus } from '../user/user.entity';

describe('Seed configuration and generation', () => {
  it('uses default count and accepts explicit count', () => {
    expect(parseSeedArgs(['seed']).count).toBe(1000);
    expect(parseSeedArgs(['reset', '--count=500']).count).toBe(500);
  });
  it.each([
    ['seed', '--count=0'],
    ['seed', '--count=-1'],
    ['seed', '--count=1.5'],
    ['seed', '--count=10001'],
    ['seed', '--count=NaN'],
    ['clear', '--count=10'],
    ['seed', '--other=1'],
    ['other'],
  ])('rejects invalid args %j', (...args) => {
    expect(() => parseSeedArgs(args)).toThrow();
  });
  const env = {
    NODE_ENV: 'development',
    SEED_ENABLED: 'true',
    SEED_DB_NAME: 'demo',
    DB_CONNECTION_STRING: 'postgresql://user:secret@example.invalid/demo',
  };
  it('allows explicitly configured development Supabase and test targets', () => {
    expect(() => validateSeedEnvironment(env)).not.toThrow();
    expect(() =>
      validateSeedEnvironment({ ...env, NODE_ENV: 'test' }),
    ).not.toThrow();
  });
  it.each([
    { NODE_ENV: 'production' },
    { NODE_ENV: 'staging' },
    { SEED_ENABLED: 'false' },
    { SEED_ENABLED: undefined },
    { SEED_ENABLED: 'TRUE' },
    { SEED_DB_NAME: 'other' },
    { SEED_DB_NAME: undefined },
  ])('rejects unsafe configuration %j', (patch) => {
    expect(() => validateSeedEnvironment({ ...env, ...patch })).toThrow();
  });
  it('rounds ratios by largest remainder; remains consistent at Seoul midnight', () => {
    for (const count of [1, 2, 3, 7, 20, 500, 1000]) {
      const now = new Date('2026-12-16T15:00:00Z');
      const rows = generateSeedData(count, now);
      expect(rows).toHaveLength(count);
      const active = rows.filter((r) => r.status === UserStatus.ACTIVE).length;
      expect(Math.abs(active - count * 0.8)).toBeLessThanOrEqual(1);
      for (const row of rows) {
        expect(row.createdAt.getTime()).toBeLessThanOrEqual(now.getTime());
        if (row.lastLoginAt)
          expect(row.lastLoginAt.getTime()).toBeGreaterThanOrEqual(
            row.createdAt.getTime(),
          );
      }
    }
  });
});
