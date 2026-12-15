import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { User } from './user.entity';
import { UserRefreshSession } from '../auth/auth-session.entity';

@Injectable()
export class UserRepository {
  constructor(private readonly dataSource: DataSource) {}
  transaction<T>(work: (manager: EntityManager) => Promise<T>): Promise<T> {
    return this.dataSource.transaction(work);
  }
  findByLoginId(manager: EntityManager, loginId: string, withDeleted = false) {
    return manager.findOne(User, {
      where: { loginId },
      withDeleted,
      lock: { mode: 'pessimistic_write' },
    });
  }
  findById(manager: EntityManager, userId: number) {
    return manager.findOne(User, {
      where: { userId },
      lock: { mode: 'pessimistic_write' },
    });
  }
  async softDelete(manager: EntityManager, user: User) {
    user.accessToken = null;
    user.refreshToken = null;
    await this.save(manager, user);
    await manager.softDelete(User, { userId: user.userId });
  }
  async save(manager: EntityManager, user: User, expiresAt?: Date) {
    const saved = await manager.save(User, user);
    if (saved.refreshToken && expiresAt) {
      await manager.save(UserRefreshSession, {
        userId: saved.userId,
        refreshToken: saved.refreshToken,
        expiresAt,
      });
    } else if (!saved.refreshToken) {
      await manager.delete(UserRefreshSession, { userId: saved.userId });
    }
    return saved;
  }
}
