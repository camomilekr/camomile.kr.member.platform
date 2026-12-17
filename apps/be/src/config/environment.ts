import { verificationPolicy } from './verification-policy';
import { ratePolicy } from './rate-policy';
import { browserPolicy } from './browser-policy';
import { resolve } from 'node:path';

const environmentFiles = {
  development: '.env.dev',
  production: '.env.production',
  test: '.env.test',
} as const;

export interface EnvironmentVariables {
  NODE_ENV: keyof typeof environmentFiles;
  PORT: number;
  SWAGGER_ENABLED: boolean;
  DEMO_MODE_ENABLED: boolean;
  opsPolicy: { key?: string };
  LOGIN_MAX_FAILED_ATTEMPTS: number;
  browserPolicy: ReturnType<typeof browserPolicy>;
  ratePolicy: ReturnType<typeof ratePolicy>;
  JWT_SECRET: string;
  VERIFICATION_SECRET: string;
  verificationPolicy: ReturnType<typeof verificationPolicy>;
  BREVO_API_KEY?: string;
  MAIL_FROM_EMAIL?: string;
  MAIL_FROM_NAME?: string;
}

export function getEnvironmentFilePath(
  environment = process.env.NODE_ENV ?? 'development',
) {
  if (!Object.hasOwn(environmentFiles, environment)) {
    throw new Error('NODE_ENV must be development, production, or test');
  }

  const file = environmentFiles[environment as keyof typeof environmentFiles];
  return resolve(__dirname, '../..', file);
}

export function validateEnvironment(config: Record<string, unknown>) {
  const environment = config.NODE_ENV ?? 'development';
  if (
    typeof environment !== 'string' ||
    !Object.hasOwn(environmentFiles, environment)
  ) {
    throw new Error('NODE_ENV must be development, production, or test');
  }

  const rawPort = config.PORT ?? '3000';
  const port = Number(rawPort);

  if (
    !/^\d+$/.test(String(rawPort)) ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  ) {
    throw new Error('PORT must be an integer between 1 and 65535');
  }

  const attempts = config.LOGIN_MAX_FAILED_ATTEMPTS ?? '5';
  if (
    typeof attempts !== 'string' ||
    !/^[1-9]\d*$/.test(attempts) ||
    !Number.isSafeInteger(Number(attempts))
  )
    throw new Error('LOGIN_MAX_FAILED_ATTEMPTS must be a positive integer');

  const swagger =
    config.SWAGGER_ENABLED ?? String(environment === 'development');
  if (swagger !== 'true' && swagger !== 'false')
    throw new Error('SWAGGER_ENABLED must be true or false');

  const demo = config.DEMO_MODE_ENABLED ?? 'false';
  if (demo !== 'true' && demo !== 'false')
    throw new Error('DEMO_MODE_ENABLED must be true or false');

  const enabled = config.OPS_API_ENABLED ?? 'false';
  if (enabled !== 'true' && enabled !== 'false')
    throw new Error('OPS_API_ENABLED must be true or false');
  const key = config.OPS_API_KEY;
  const opsPolicy: EnvironmentVariables['opsPolicy'] = {};
  if (enabled === 'true') {
    if (
      typeof key !== 'string' ||
      !/^[a-f0-9]{64}$/i.test(key) ||
      [
        config.JWT_SECRET,
        config.SESSION_SECRET,
        config.VERIFICATION_SECRET,
        config.BREVO_API_KEY,
      ].includes(key)
    )
      throw new Error(
        'OPS_API_KEY must be an independent 64-character hex key',
      );
    opsPolicy.key = key;
  }

  const browser = browserPolicy(config);
  const secret = config.VERIFICATION_SECRET;
  if (secret !== undefined || environment === 'production') {
    if (
      typeof secret !== 'string' ||
      Buffer.byteLength(secret.trim()) < 32 ||
      /[\r\n]/.test(secret) ||
      secret === config.JWT_SECRET ||
      secret === config.SESSION_SECRET
    )
      throw new Error(
        'VERIFICATION_SECRET must be an independent secret of at least 32 bytes',
      );
  }
  const mailKeys = ['BREVO_API_KEY', 'MAIL_FROM_EMAIL', 'MAIL_FROM_NAME'];
  const mailConfigured = mailKeys.some(
    (key) => config[key] !== undefined && config[key] !== '',
  );
  if (mailConfigured || environment === 'production') {
    for (const key of mailKeys) {
      const value = config[key];
      if (typeof value !== 'string' || !value.trim() || /[\r\n]/.test(value))
        throw new Error(`${key} must be a non-empty single-line string`);
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(config.MAIL_FROM_EMAIL)))
      throw new Error('MAIL_FROM_EMAIL must be a valid email address');
  }

  return {
    ...config,
    opsPolicy,
    browserPolicy: browser,
    verificationPolicy: verificationPolicy(config),
    ratePolicy: ratePolicy(config),
    NODE_ENV: environment,
    PORT: port,
    SWAGGER_ENABLED: swagger === 'true',
    DEMO_MODE_ENABLED: demo === 'true',
    LOGIN_MAX_FAILED_ATTEMPTS: Number(attempts),
  };
}
