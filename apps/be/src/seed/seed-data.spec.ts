import { generateSeedData, parseSeedArgs } from './seed-data';
import { validateSeedEnvironment } from './seed-cli';
import { seedTarget } from './seed-target';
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
    SEED_DB_HOST: 'example.invalid',
    SEED_DB_USER: 'user',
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
    { SEED_DB_HOST: undefined },
    { SEED_DB_HOST: 'other.invalid' },
    { SEED_DB_USER: undefined },
    { SEED_DB_USER: 'other' },
    { SEED_DB_PORT: '6543' },
    { DB_CONNECTION_STRING: env.DB_CONNECTION_STRING + '?host=other.invalid' },
    { SEED_DB_PROJECT_REF: 'unverifiable' },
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

describe('Seed DB identity', () => {
  const direct = {
    SEED_DB_NAME: 'postgres',
    SEED_DB_HOST: 'db.projectone.supabase.co',
    SEED_DB_USER: 'postgres',
    SEED_DB_PROJECT_REF: 'projectone',
    DB_CONNECTION_STRING:
      'postgresql://postgres:old-password@db.projectone.supabase.co:5432/postgres',
  };
  const pooled = {
    ...direct,
    SEED_DB_HOST: 'aws-0-ap-northeast-2.pooler.supabase.com',
    SEED_DB_USER: 'postgres.projectone',
    DB_CONNECTION_STRING:
      'postgresql://postgres.projectone:old-password@aws-0-ap-northeast-2.pooler.supabase.com:5432/postgres',
  };
  it.each([direct, pooled])(
    'ignores password rotations, TLS options, scheme spelling and default port spelling',
    (env) => {
      const rotated = env.DB_CONNECTION_STRING.replace(
        'old-password',
        'new%40password',
      )
        .replace('postgresql:', 'postgres:')
        .replace(':5432/', '/');
      expect(
        seedTarget({
          ...env,
          DB_CONNECTION_STRING: rotated + '?sslmode=require',
        }),
      ).toBe(seedTarget(env));
    },
  );
  it.each([direct, pooled])('requires matching explicit project ref', (env) => {
    expect(() =>
      seedTarget({ ...env, SEED_DB_PROJECT_REF: undefined }),
    ).toThrow('프로젝트');
    expect(() =>
      seedTarget({ ...env, SEED_DB_PROJECT_REF: 'projecttwo' }),
    ).toThrow('프로젝트');
  });
  it('rejects another project on the same shared pooler host, even with the same DB name', () => {
    expect(() =>
      seedTarget({
        ...pooled,
        SEED_DB_USER: 'postgres.projecttwo',
        DB_CONNECTION_STRING: pooled.DB_CONNECTION_STRING.replace(
          'postgres.projectone:',
          'postgres.projecttwo:',
        ),
      }),
    ).toThrow('프로젝트');
  });
  it('supports shared transaction, custom roles and dedicated pooler endpoints', () => {
    expect(
      seedTarget({
        ...pooled,
        SEED_DB_PORT: '6543',
        DB_CONNECTION_STRING: pooled.DB_CONNECTION_STRING.replace(
          ':5432/',
          ':6543/',
        ),
      }),
    ).not.toBe(seedTarget(pooled));
    expect(
      seedTarget({
        ...pooled,
        SEED_DB_USER: 'seedrole.projectone',
        DB_CONNECTION_STRING: pooled.DB_CONNECTION_STRING.replace(
          'postgres.projectone:',
          'seedrole.projectone:',
        ),
      }),
    ).not.toBe(seedTarget(pooled));
    expect(() =>
      seedTarget({
        ...direct,
        SEED_DB_PORT: '6543',
        DB_CONNECTION_STRING: direct.DB_CONNECTION_STRING.replace(
          ':5432/',
          ':6543/',
        ),
      }),
    ).not.toThrow();
  });
  it('separates projects, users and hosts; rejects URL routing query overrides', () => {
    expect(
      seedTarget({
        ...direct,
        SEED_DB_HOST: 'db.projecttwo.supabase.co',
        SEED_DB_PROJECT_REF: 'projecttwo',
        DB_CONNECTION_STRING: direct.DB_CONNECTION_STRING.replace(
          'projectone',
          'projecttwo',
        ),
      }),
    ).not.toBe(seedTarget(direct));
    for (const key of [
      'host',
      'port',
      'user',
      'password',
      'database',
      'options',
    ])
      expect(() =>
        seedTarget({
          ...pooled,
          DB_CONNECTION_STRING:
            pooled.DB_CONNECTION_STRING + '?' + key + '=override',
        }),
      ).toThrow('query');
  });
});
