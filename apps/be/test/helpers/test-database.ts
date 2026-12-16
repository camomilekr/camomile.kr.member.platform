import { AddUserStatus1797494400000 } from '../../src/database/migrations/1797494400000-AddUserStatus';
import { LinkRedisSessions1797330000000 } from '../../src/database/migrations/1797330000000-LinkRedisSessions';
import { AddSessionIdentifier1797321600000 } from '../../src/database/migrations/1797321600000-AddSessionIdentifier';
import { AddEntityLifecycleColumns1797318000000 } from '../../src/database/migrations/1797318000000-AddEntityLifecycleColumns';
import { EventEmitter } from 'node:events';
import { PGlite } from '@electric-sql/pglite';
import { DataSource } from 'typeorm';
import { User } from '../../src/user/user.entity';
import { RedisAuth1797408000000 } from '../../src/database/migrations/1797408000000-RedisAuth';
import { CreateUsers1797292800000 } from '../../src/database/migrations/1797292800000-CreateUsers';

export const testMigrations = [
  CreateUsers1797292800000,
  AddEntityLifecycleColumns1797318000000,
  AddSessionIdentifier1797321600000,
  LinkRedisSessions1797330000000,
  RedisAuth1797408000000,
  AddUserStatus1797494400000,
];

// Only the pg transport is adapted. PostgreSQL executes the real migrations and
// repository SQL; no application service or repository is mocked.
export function createTestDatabase() {
  const database = new PGlite();
  let queue = Promise.resolve();
  class Pool extends EventEmitter {
    connect(
      callback: (
        error: Error | null,
        connection: EventEmitter,
        release: () => void,
      ) => void,
    ) {
      let release!: () => void;
      const previous = queue;
      queue = new Promise<void>((resolve) => {
        release = resolve;
      });
      void previous.then(() => {
        const connection = Object.assign(new EventEmitter(), {
          query: async (sql: string, parameters?: unknown[]) => {
            const result = await database.query(sql, parameters);
            return {
              rows: result.rows,
              rowCount: result.affectedRows ?? result.rows.length,
              command: sql.trim().split(/\s+/)[0].toUpperCase(),
            };
          },
        });
        callback(null, connection, release);
      });
    }
    end(callback: (error?: Error) => void) {
      void database.close().then(() => callback(), callback);
    }
  }
  return new DataSource({
    type: 'postgres',
    driver: { Pool },
    database: 'postgres',
    entities: [User],
    migrations: testMigrations,
    synchronize: false,
    installExtensions: false,
  });
}
