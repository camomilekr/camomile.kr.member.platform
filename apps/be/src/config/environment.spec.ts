import { ratePolicy } from './rate-policy';
import { getEnvironmentFilePath, validateEnvironment } from './environment';

describe('Environment validation', () => {
  const mail = {
    BREVO_API_KEY: 'test-key',
    MAIL_FROM_EMAIL: 'sender@example.com',
    MAIL_FROM_NAME: '회원 서비스',
  };

  it('accepts complete mail settings and blank optional example settings', () => {
    expect(validateEnvironment(mail)).toMatchObject(mail);
    expect(() =>
      validateEnvironment({
        BREVO_API_KEY: '',
        MAIL_FROM_EMAIL: '',
        MAIL_FROM_NAME: '',
      }),
    ).not.toThrow();
  });

  it.each(['BREVO_API_KEY', 'MAIL_FROM_EMAIL', 'MAIL_FROM_NAME'])(
    'rejects missing or multiline mail setting %s without exposing its value',
    (key) => {
      for (const value of [undefined, '', ' ', 'private\nvalue'])
        expect(() => validateEnvironment({ ...mail, [key]: value })).toThrow(
          `${key} must be a non-empty single-line string`,
        );
    },
  );

  it('rejects invalid sender addresses', () => {
    expect(() =>
      validateEnvironment({ ...mail, MAIL_FROM_EMAIL: 'invalid' }),
    ).toThrow('MAIL_FROM_EMAIL must be a valid email address');
  });

  it('defaults Swagger to development only and accepts explicit overrides', () => {
    const production = {
      ...mail,
      NODE_ENV: 'production',
      APP_ORIGIN: 'https://example.com',
      VERIFICATION_SECRET: 'v'.repeat(32),
    };
    expect(validateEnvironment({ NODE_ENV: 'test' }).SWAGGER_ENABLED).toBe(
      false,
    );
    expect(validateEnvironment(production).SWAGGER_ENABLED).toBe(false);
    expect(
      validateEnvironment({ ...production, SWAGGER_ENABLED: 'true' })
        .SWAGGER_ENABLED,
    ).toBe(true);
    expect(
      validateEnvironment({ SWAGGER_ENABLED: 'false' }).SWAGGER_ENABLED,
    ).toBe(false);
    for (const SWAGGER_ENABLED of ['', 'TRUE', '1', false])
      expect(() => validateEnvironment({ SWAGGER_ENABLED })).toThrow(
        'SWAGGER_ENABLED',
      );
  });

  it('enables dashboard simulation only for explicit true', () => {
    expect(validateEnvironment({}).DEMO_MODE_ENABLED).toBe(false);
    expect(
      validateEnvironment({ DEMO_MODE_ENABLED: 'false' }).DEMO_MODE_ENABLED,
    ).toBe(false);
    expect(
      validateEnvironment({ DEMO_MODE_ENABLED: 'true' }).DEMO_MODE_ENABLED,
    ).toBe(true);
    for (const value of ['', '1', 'TRUE', 'yes'])
      expect(() => validateEnvironment({ DEMO_MODE_ENABLED: value })).toThrow(
        'DEMO_MODE_ENABLED',
      );
  });

  it('uses the default port when PORT is absent', () => {
    expect(validateEnvironment({}).PORT).toBe(3000);
  });

  it('converts PORT to a number and preserves other variables', () => {
    expect(validateEnvironment({ PORT: '3100', EXAMPLE: 'value' })).toEqual({
      NODE_ENV: 'development',
      PORT: 3100,
      SWAGGER_ENABLED: true,
      DEMO_MODE_ENABLED: false,
      opsPolicy: {},
      LOGIN_MAX_FAILED_ATTEMPTS: 5,
      ratePolicy: ratePolicy({}),
      verificationPolicy: { ttl: 3600, resend: 60, resetTtl: 600, attempts: 5 },
      browserPolicy: { app: 'http://127.0.0.1:5173', cors: [] },
      EXAMPLE: 'value',
    });
  });

  it.each(['', 'abc', '3.5', '0', '-1', '65536'])(
    'rejects invalid PORT %p',
    (PORT) => {
      expect(() => validateEnvironment({ PORT })).toThrow(
        'PORT must be an integer between 1 and 65535',
      );
    },
  );

  it.each(['', 'staging'])('rejects unsupported NODE_ENV %p', (NODE_ENV) => {
    expect(() => getEnvironmentFilePath(NODE_ENV)).toThrow(
      'NODE_ENV must be development, production, or test',
    );
    expect(() => validateEnvironment({ NODE_ENV })).toThrow(
      'NODE_ENV must be development, production, or test',
    );
  });

  it('keeps production and test environment files separate from development', () => {
    expect(getEnvironmentFilePath('development')).toMatch(/\/be\/\.env\.dev$/);
    expect(getEnvironmentFilePath('production')).toMatch(
      /\/be\/\.env\.production$/,
    );
    expect(getEnvironmentFilePath('test')).toMatch(/\/be\/\.env\.test$/);
  });
});

describe('Browser origins', () => {
  it.each([undefined, '', '   '])(
    'disables CORS for %p',
    (CORS_ALLOWED_ORIGINS) => {
      expect(
        validateEnvironment({ CORS_ALLOWED_ORIGINS }).browserPolicy.cors,
      ).toEqual([]);
    },
  );
  it('requires a public origin in production', () => {
    expect(() => validateEnvironment({ NODE_ENV: 'production' })).toThrow(
      'APP_ORIGIN',
    );
  });
  it.each([
    '*',
    'https://*.example.org',
    'null',
    'ftp://example.org',
    'https://a/path',
    'https://a/',
    'https://a?x',
    'https://a#x',
    'https://user@a',
    'https://a:65536',
    'https://a,',
    'https://a,,https://b',
    'http://a b',
  ])('rejects %p', (value) => {
    for (const key of ['APP_ORIGIN', 'CORS_ALLOWED_ORIGINS'])
      expect(() => validateEnvironment({ [key]: value })).toThrow(key);
  });
});

it.each(['0', '-1', '1.5', '86401', 'abc', ''])(
  'rejects invalid rate settings %p',
  (value) => {
    for (const key of ['RATE_REGISTER', 'RATE_LOGIN_SECONDS'])
      expect(() => validateEnvironment({ [key]: value })).toThrow(key);
  },
);

it('keeps the login IP window and consecutive failure threshold independent', () => {
  const config = validateEnvironment({ LOGIN_MAX_FAILED_ATTEMPTS: '3' });
  expect(config.LOGIN_MAX_FAILED_ATTEMPTS).toBe(3);
  expect(config.ratePolicy.LOGIN).toEqual({ limit: 100, seconds: 60 });
  for (const value of ['0', '-1', '01', '1.5', 'abc', '', '9007199254740992'])
    expect(() =>
      validateEnvironment({ LOGIN_MAX_FAILED_ATTEMPTS: value }),
    ).toThrow('LOGIN_MAX_FAILED_ATTEMPTS');
});

describe('Verification settings', () => {
  const production = {
    NODE_ENV: 'production',
    APP_ORIGIN: 'https://example.org',
    VERIFICATION_SECRET: 'v'.repeat(32),
    BREVO_API_KEY: 'test',
    MAIL_FROM_NAME: 'Member',
    MAIL_FROM_EMAIL: 'mail@example.org',
  };
  it('requires complete production delivery settings and a separate HMAC key', () => {
    expect(validateEnvironment(production).verificationPolicy).toEqual({
      ttl: 3600,
      resend: 60,
      resetTtl: 600,
      attempts: 5,
    });
    for (const key of [
      'VERIFICATION_SECRET',
      'BREVO_API_KEY',
      'MAIL_FROM_NAME',
      'MAIL_FROM_EMAIL',
    ])
      expect(() =>
        validateEnvironment({ ...production, [key]: undefined }),
      ).toThrow(key);
    for (const settings of [
      { VERIFICATION_SECRET: 'short' },
      { SESSION_SECRET: production.VERIFICATION_SECRET },
      { JWT_SECRET: production.VERIFICATION_SECRET },
    ])
      expect(() => validateEnvironment({ ...production, ...settings })).toThrow(
        'VERIFICATION_SECRET',
      );
  });
  it.each([
    { PASSWORD_RESET_TTL_SECONDS: '0' },
    { VERIFICATION_TTL_SECONDS: '60' },
    { VERIFICATION_RESEND_SECONDS: '0' },
    { VERIFICATION_MAX_ATTEMPTS: '1.5' },
  ])('rejects invalid policy %o', (config) => {
    expect(() => validateEnvironment(config)).toThrow(
      /VERIFICATION|PASSWORD_RESET/,
    );
  });
});

it('only enables ops with an independent 32-byte hex key', () => {
  const key = 'ab'.repeat(32);
  expect(validateEnvironment({ OPS_API_KEY: key }).opsPolicy).toEqual({});
  expect(() => validateEnvironment({ OPS_API_ENABLED: 'yes' })).toThrow(
    'OPS_API_ENABLED',
  );
  const enabled = { OPS_API_ENABLED: 'true', OPS_API_KEY: key };
  expect(validateEnvironment(enabled).opsPolicy.key).toBe(key);
  for (const patch of [
    { OPS_API_KEY: undefined },
    { OPS_API_KEY: '' },
    { OPS_API_KEY: key.slice(1) },
    { OPS_API_KEY: 'x'.repeat(64) },
    { JWT_SECRET: key },
    { SESSION_SECRET: key },
    { VERIFICATION_SECRET: key },
  ])
    expect(() => validateEnvironment({ ...enabled, ...patch })).toThrow(
      'OPS_API_KEY',
    );
});
