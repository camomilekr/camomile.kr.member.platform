import { ConfigService } from '@nestjs/config';
import type { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export function createDatabaseOptions(config: ConfigService) {
  const connectionString = config.getOrThrow<string>('DB_CONNECTION_STRING');
  let url: URL;

  try {
    url = new URL(connectionString);
    if (
      !['postgres:', 'postgresql:'].includes(url.protocol) ||
      !url.hostname ||
      !url.username ||
      !url.password ||
      url.pathname.length < 2
    ) {
      throw new Error();
    }
  } catch {
    throw new Error('DB_CONNECTION_STRING must be a complete PostgreSQL URL');
  }

  const ssl = config.get<string>('DB_SSL', 'true');
  if (ssl !== 'true' && ssl !== 'false') {
    throw new Error('DB_SSL must be true or false');
  }

  // Keep TLS policy in one place; URL parameters must not override verification.
  for (const key of ['sslmode', 'sslcert', 'sslkey', 'sslrootcert']) {
    url.searchParams.delete(key);
  }

  const caPath = config.get<string>('DB_SSL_CA_PATH');
  const poolSize = Number(config.get<string>('DB_POOL_SIZE', '5'));
  if (!Number.isInteger(poolSize) || poolSize < 1 || poolSize > 100) {
    throw new Error('DB_POOL_SIZE must be an integer between 1 and 100');
  }

  return {
    type: 'postgres',
    url: url.toString(),
    ssl:
      ssl === 'true'
        ? {
            rejectUnauthorized: true,
            ...(caPath
              ? {
                  ca: readFileSync(resolve(__dirname, '../..', caPath), 'utf8'),
                }
              : {}),
          }
        : false,
    poolSize,
    connectTimeoutMS: 5000,
    extra: { idleTimeoutMillis: 30000 },
    autoLoadEntities: true,
    synchronize: false,
    dropSchema: false,
    migrationsRun: false,
    installExtensions: false,
    logging: false,
    retryAttempts: 1,
  } satisfies TypeOrmModuleOptions;
}
