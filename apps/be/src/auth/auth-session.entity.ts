import { BaseEntity } from '../common/entities/base.entity';
import { User } from '../user/user.entity';
import { Column, Entity, PrimaryColumn, JoinColumn, OneToOne } from 'typeorm';

// Durable refresh sessions shared by all application instances.
@Entity('user_refresh_sessions')
export class UserRefreshSession extends BaseEntity {
  @PrimaryColumn({ name: 'user_id', type: 'integer' }) userId!: number;
  @OneToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id', referencedColumnName: 'userId' })
  user!: User;
  @Column({
    name: 'redis_session_id',
    type: 'varchar',
    length: 128,
    nullable: true,
  })
  redisSessionId!: string | null;
  @Column({
    name: 'session_id_hash',
    type: 'varchar',
    length: 64,
    nullable: true,
    unique: true,
  })
  sessionIdHash!: string | null;
  @Column({ name: 'refresh_token', type: 'varchar', length: 400 })
  refreshToken!: string;
  @Column({ name: 'expires_at', type: 'timestamptz' }) expiresAt!: Date;
}
