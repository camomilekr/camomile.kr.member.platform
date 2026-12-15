import { getEnvironmentFilePath, validateEnvironment } from './environment';

describe('Environment validation', () => {
  it('uses the default port when PORT is absent', () => {
    expect(validateEnvironment({}).PORT).toBe(3000);
  });

  it('converts PORT to a number and preserves other variables', () => {
    expect(validateEnvironment({ PORT: '3100', EXAMPLE: 'value' })).toEqual({
      NODE_ENV: 'development',
      PORT: 3100,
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
