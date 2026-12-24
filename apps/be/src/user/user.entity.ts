import { BaseEntity } from '../common/entities/base.entity';
import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

export enum UserRole {
  ADMIN = 'ADMIN',
  MEMBER = 'MEMBER',
}

export enum UserStatus {
  CREATED = 'CREATED',
  ACTIVE = 'ACTIVE',
  PAUSED = 'PAUSED',
}
@Entity('users')
@Index('users_live_login_id_unique', ['loginId'], {
  unique: true,
  where: 'deleted_at IS NULL',
})
export class User extends BaseEntity {
  @PrimaryGeneratedColumn('identity', {
    name: 'user_id',
    type: 'integer',
    generatedIdentity: 'BY DEFAULT',
  })
  userId!: number;
  @Column({ name: 'login_id', type: 'varchar', length: 500 })
  loginId!: string;
  @Column({ type: 'varchar', length: 500 }) password!: string;
  @Column({ type: 'varchar', length: 200 }) name!: string;
  @Column({ type: 'varchar', length: 12 }) phone!: string;
  @Column({ type: 'enum', enum: UserRole, enumName: 'user_role' })
  role!: UserRole;
  @Column({
    type: 'enum',
    enum: UserStatus,
    enumName: 'user_status',
    default: UserStatus.CREATED,
  })
  status!: UserStatus;
  @Column({ name: 'password_changed_at', type: 'timestamptz', nullable: true })
  passwordChangedAt!: Date | null;
  @Column({ name: 'last_login_at', type: 'timestamptz', nullable: true })
  lastLoginAt!: Date | null;
  @Column({
    name: 'withdrawal_reason',
    type: 'text',
    nullable: true,
    select: false,
  })
  withdrawalReason!: string | null;
}
