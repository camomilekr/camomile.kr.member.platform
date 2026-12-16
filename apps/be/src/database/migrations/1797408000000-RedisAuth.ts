import type { MigrationInterface, QueryRunner } from 'typeorm';

export class RedisAuth1797408000000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(
      'ALTER TABLE users DROP COLUMN access_token, DROP COLUMN refresh_token',
    );
    await runner.query('DROP TABLE user_refresh_sessions');
  }
  // Restore the schema only. Discarded credentials cannot be recovered.
  async down(runner: QueryRunner) {
    await runner.query(
      'ALTER TABLE users ADD COLUMN access_token varchar(400), ADD COLUMN refresh_token varchar(400)',
    );
    await runner.query(`CREATE TABLE user_refresh_sessions (
 user_id integer PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
 refresh_token varchar(400) NOT NULL, expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP, deleted_at timestamptz,
 session_id_hash varchar(64) UNIQUE, redis_session_id varchar(128))`);
    await runner.query(
      'ALTER TABLE user_refresh_sessions ENABLE ROW LEVEL SECURITY',
    );
  }
}
