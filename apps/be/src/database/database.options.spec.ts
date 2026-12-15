import { ConfigService } from '@nestjs/config';
import { createDatabaseOptions } from './database.options';

const connectionString = 'postgresql://test:test@localhost:5432/test';

describe('Database options', () => {
  it('does not modify the database schema or log queries on startup', () => {
    const options = createDatabaseOptions(
      new ConfigService({
        DB_CONNECTION_STRING: connectionString,
      }),
    );

    expect(options).toMatchObject({
      type: 'postgres',
      ssl: { rejectUnauthorized: true },
      synchronize: false,
      dropSchema: false,
      migrationsRun: false,
      installExtensions: false,
      logging: false,
      poolSize: 5,
    });
  });

  it('prevents URL SSL parameters from overriding certificate verification', () => {
    const options = createDatabaseOptions(
      new ConfigService({
        DB_CONNECTION_STRING: connectionString + '?sslmode=disable',
      }),
    );

    expect(options.ssl).toEqual({ rejectUnauthorized: true });
    expect(new URL(options.url!).searchParams.has('sslmode')).toBe(false);
  });

  it('rejects malformed URLs without exposing their contents', () => {
    const invalid = 'https://test:secret@localhost/test';
    expect(() =>
      createDatabaseOptions(
        new ConfigService({
          DB_CONNECTION_STRING: invalid,
        }),
      ),
    ).toThrow('DB_CONNECTION_STRING must be a complete PostgreSQL URL');
  });

  it('rejects invalid pool limits and SSL values', () => {
    for (const invalid of [{ DB_POOL_SIZE: '0' }, { DB_SSL: 'invalid' }]) {
      expect(() =>
        createDatabaseOptions(
          new ConfigService({
            DB_CONNECTION_STRING: connectionString,
            ...invalid,
          }),
        ),
      ).toThrow();
    }
  });
});
