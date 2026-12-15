import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddEntityLifecycleColumns1797318000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of ['users', 'user_refresh_sessions']) {
      await queryRunner.query(`ALTER TABLE "${table}"
        ADD COLUMN created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
        ADD COLUMN updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
        ADD COLUMN deleted_at timestamptz`);
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of ['user_refresh_sessions', 'users']) {
      await queryRunner.query(`ALTER TABLE "${table}"
        DROP COLUMN deleted_at, DROP COLUMN updated_at, DROP COLUMN created_at`);
    }
  }
}
