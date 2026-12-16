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
  browserPolicy: ReturnType<typeof browserPolicy>;
  ratePolicy: ReturnType<typeof ratePolicy>;
  JWT_SECRET: string;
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

  const mailKeys = ['BREVO_API_KEY', 'MAIL_FROM_EMAIL', 'MAIL_FROM_NAME'];
  const mailConfigured = mailKeys.some(
    (key) => config[key] !== undefined && config[key] !== '',
  );
  if (mailConfigured) {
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
    browserPolicy: browserPolicy(config),
    ratePolicy: ratePolicy(config),
    NODE_ENV: environment,
    PORT: port,
  };
}
