import { BaseEntity } from '../common/entities/base.entity';
import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

export enum UserRole {
  ADMIN = 'ADMIN',
  MEMBER = 'MEMBER',
}

@Entity('users')
export class User extends BaseEntity {
  @PrimaryGeneratedColumn('identity', {
    name: 'user_id',
    type: 'integer',
    generatedIdentity: 'BY DEFAULT',
  })
  userId!: number;
  @Column({ name: 'login_id', type: 'varchar', length: 500, unique: true })
  loginId!: string;
  @Column({ type: 'varchar', length: 500 }) password!: string;
  @Column({ type: 'varchar', length: 200 }) name!: string;
  @Column({ type: 'varchar', length: 12 }) phone!: string;
  @Column({ type: 'enum', enum: UserRole, enumName: 'user_role' })
  role!: UserRole;
  @Column({
    name: 'access_token',
    type: 'varchar',
    length: 400,
    nullable: true,
  })
  accessToken!: string | null;
  @Column({
    name: 'refresh_token',
    type: 'varchar',
    length: 400,
    nullable: true,
  })
  refreshToken!: string | null;
  @Column({ name: 'password_changed_at', type: 'timestamptz', nullable: true })
  passwordChangedAt!: Date | null;
  @Column({ name: 'last_login_at', type: 'timestamptz', nullable: true })
  lastLoginAt!: Date | null;
}
