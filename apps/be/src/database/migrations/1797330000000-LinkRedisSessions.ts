import type { MigrationInterface, QueryRunner } from 'typeorm';

export class LinkRedisSessions1797330000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE user_refresh_sessions ADD COLUMN redis_session_id varchar(128)',
    );
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE user_refresh_sessions DROP COLUMN redis_session_id',
    );
  }
}
