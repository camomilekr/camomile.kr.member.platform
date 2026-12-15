import { resolve } from 'node:path';

const environmentFiles = {
  development: '.env.dev',
  production: '.env.production',
  test: '.env.test',
} as const;

export interface EnvironmentVariables {
  NODE_ENV: keyof typeof environmentFiles;
  PORT: number;
  ENCRYPTION_KEY: string;
  JWT_SECRET: string;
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

  return { ...config, NODE_ENV: environment, PORT: port };
}
