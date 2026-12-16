import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { config } from 'dotenv';
import { resolve } from 'node:path';
import { DataSource } from 'typeorm';
import { getEnvironmentFilePath } from '../config/environment';
import { createDatabaseOptions } from '../database/database.options';
import { parseSeedArgs } from './seed-data';
import { fingerprint, runSeed } from './seed-runner';

export function validateSeedEnvironment(env: NodeJS.ProcessEnv) {
  if (!['development', 'test'].includes(env.NODE_ENV ?? 'development'))
    throw new Error('Seed는 development/test 환경에서만 실행할 수 있습니다.');
  if (env.SEED_ENABLED !== 'true')
    throw new Error('Seed 실행에는 SEED_ENABLED=true가 필요합니다.');
  // Explicit target confirmation protects against an inherited DB URL.
  if (
    !env.SEED_DB_NAME ||
    env.SEED_DB_NAME !==
      decodeURIComponent(
        new URL(env.DB_CONNECTION_STRING ?? '').pathname.slice(1),
      )
  )
    throw new Error(
      'SEED_DB_NAME이 DB_CONNECTION_STRING의 DB 이름과 일치해야 합니다.',
    );
}

export async function main() {
  const started = performance.now();
  let db: DataSource | undefined;
  try {
    config({ path: getEnvironmentFilePath(), quiet: true });
    const { command, count } = parseSeedArgs(process.argv.slice(2));
    validateSeedEnvironment(process.env);
    const {
      autoLoadEntities: _entities,
      retryAttempts: _retry,
      ...options
    } = createDatabaseOptions(new ConfigService());
    void _entities;
    void _retry;
    db = new DataSource(options);
    const target = fingerprint(options.url);
    await db.initialize();
    const [database] = await db.query<{ name: string }[]>(
      'SELECT current_database() AS name',
    );
    if (database?.name !== process.env.SEED_DB_NAME)
      throw new Error('Seed 대상 DB 이름 검증에 실패했습니다.');
    const result = await runSeed(
      db,
      command,
      count,
      resolve(__dirname, '../../.seed', target + '.json'),
      target,
    );
    await db.destroy();
    console.log(
      JSON.stringify(
        { ...result, elapsedMs: Math.round(performance.now() - started) },
        null,
        2,
      ),
    );
  } catch (error) {
    // Database/driver errors may contain credentials or row data. Only our fixed
    // validation messages are safe to display.
    const message =
      error instanceof Error &&
      /^(Seed|count|--count|명령어는|SEED_DB_NAME)/.test(error.message)
        ? error.message
        : 'Seed 실행에 실패했습니다. DB 설정·마이그레이션·소유 기록을 확인해주세요.';
    console.error(message);
    process.exitCode = 1;
  } finally {
    if (db?.isInitialized) {
      try {
        await db.destroy();
      } catch {
        console.error('Seed DB 연결 종료에 실패했습니다.');
        process.exitCode = 1;
      }
    }
  }
}
if (require.main === module) void main();
