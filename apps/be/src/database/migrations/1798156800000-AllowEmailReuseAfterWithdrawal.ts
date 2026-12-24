import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AllowEmailReuseAfterWithdrawal1798156800000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(
      'CREATE UNIQUE INDEX users_live_login_id_unique ON users (login_id) WHERE deleted_at IS NULL',
    );
    await runner.query('ALTER TABLE users DROP CONSTRAINT users_login_id_key');
  }

  async down(runner: QueryRunner) {
    const duplicates = await runner.query(
      'SELECT 1 FROM users GROUP BY login_id HAVING count(*) > 1 LIMIT 1',
    );
    if (duplicates.length)
      throw new Error(
        'Cannot restore global email uniqueness while reused emails exist. No user data was modified.',
      );
    await runner.query(
      'ALTER TABLE users ADD CONSTRAINT users_login_id_key UNIQUE (login_id)',
    );
    await runner.query('DROP INDEX users_live_login_id_unique');
  }
}
