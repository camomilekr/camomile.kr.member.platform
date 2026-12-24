import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddWithdrawalReason1798070400000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`
      ALTER TABLE users ADD COLUMN withdrawal_reason text NULL,
      ADD CONSTRAINT users_withdrawal_reason_length
      CHECK (withdrawal_reason IS NULL OR char_length(withdrawal_reason) BETWEEN 1 AND 1000)
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query('ALTER TABLE users DROP COLUMN withdrawal_reason');
  }
}
