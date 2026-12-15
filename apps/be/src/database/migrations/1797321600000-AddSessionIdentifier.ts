import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSessionIdentifier1797321600000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE user_refresh_sessions ADD COLUMN session_id_hash varchar(64) UNIQUE',
    );
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE user_refresh_sessions DROP COLUMN session_id_hash',
    );
  }
}
