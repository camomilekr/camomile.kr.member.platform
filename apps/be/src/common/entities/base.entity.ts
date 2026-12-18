import { CreateDateColumn, DeleteDateColumn, UpdateDateColumn } from 'typeorm';

/** 모든 엔티티가 이 클래스를 상속해 생성·수정·탈퇴 시각을 같은 방식으로 관리합니다. */
export abstract class BaseEntity {
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt!: Date | null;
}
