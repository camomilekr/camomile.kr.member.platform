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

  it('uses the default port when PORT is absent', () => {
    expect(validateEnvironment({}).PORT).toBe(3000);
  });

  it('converts PORT to a number and preserves other variables', () => {
    expect(validateEnvironment({ PORT: '3100', EXAMPLE: 'value' })).toEqual({
      NODE_ENV: 'development',
      PORT: 3100,
      ratePolicy: ratePolicy({}),
      browserPolicy: { app: 'http://localhost:5173', cors: [] },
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
    for (const key of ['RATE_REGISTER', 'RATE_FAILURE_SECONDS'])
      expect(() => validateEnvironment({ [key]: value })).toThrow(key);
  },
);
