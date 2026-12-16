import type { MigrationInterface, QueryRunner } from 'typeorm';
import { normalizeLoginId } from '../../common/normalize-login-id';

export class AddUserStatus1797494400000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    // Include deleted accounts. Use the same Unicode mapping as the application.
    await runner.query('LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE');
    const rows: { user_id: number; login_id: string }[] = await runner.query(
      'SELECT user_id, login_id FROM users',
    );
    const ids = new Set<string>();
    for (const row of rows) {
      const id = normalizeLoginId(row.login_id);
      if (ids.has(id))
        throw new Error(
          'Duplicate normalized loginId including deleted accounts. Resolve before migrating.',
        );
      ids.add(id);
    }
    await runner.query(
      "CREATE TYPE user_status AS ENUM ('CREATED','ACTIVE','PAUSED')",
    );
    await runner.query(
      "ALTER TABLE users ADD COLUMN status user_status NOT NULL DEFAULT 'CREATED'",
    );
    for (const row of rows) {
      const id = normalizeLoginId(row.login_id);
      if (id !== row.login_id)
        await runner.query(
          'UPDATE users SET login_id=$1, updated_at=CURRENT_TIMESTAMP WHERE user_id=$2',
          [id, row.user_id],
        );
    }
  }

  // Original email casing cannot be recovered.
  async down(runner: QueryRunner) {
    await runner.query('ALTER TABLE users DROP COLUMN status');
    await runner.query('DROP TYPE user_status');
  }
}
