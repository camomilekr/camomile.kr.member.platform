import { AddWithdrawalReason1798070400000 } from './migrations/1798070400000-AddWithdrawalReason';
import { AllowEmailReuseAfterWithdrawal1798156800000 } from './migrations/1798156800000-AllowEmailReuseAfterWithdrawal';
import { AddUserStatus1797494400000 } from './migrations/1797494400000-AddUserStatus';
import { LinkRedisSessions1797330000000 } from './migrations/1797330000000-LinkRedisSessions';
import { AddSessionIdentifier1797321600000 } from './migrations/1797321600000-AddSessionIdentifier';
import { AddEntityLifecycleColumns1797318000000 } from './migrations/1797318000000-AddEntityLifecycleColumns';
import { User } from '../user/user.entity';
import { RedisAuth1797408000000 } from './migrations/1797408000000-RedisAuth';
import { CreateUsers1797292800000 } from './migrations/1797292800000-CreateUsers';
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

  // TLS 인증서 검증은 이 설정만 따릅니다. 접속 URL의 옵션으로 검증을 끌 수 없게 합니다.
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
    entities: [User],
    migrations: [
      CreateUsers1797292800000,
      AddEntityLifecycleColumns1797318000000,
      AddSessionIdentifier1797321600000,
      LinkRedisSessions1797330000000,
      RedisAuth1797408000000,
      AddUserStatus1797494400000,
      AddWithdrawalReason1798070400000,
      AllowEmailReuseAfterWithdrawal1798156800000,
    ],
    synchronize: false,
    dropSchema: false,
    migrationsRun: false,
    installExtensions: false,
    logging: false,
    retryAttempts: 1,
  } satisfies TypeOrmModuleOptions;
}
