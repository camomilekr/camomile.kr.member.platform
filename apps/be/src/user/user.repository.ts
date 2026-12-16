import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { User } from './user.entity';

@Injectable()
export class UserRepository {
  constructor(private readonly dataSource: DataSource) {}
  transaction<T>(work: (manager: EntityManager) => Promise<T>) {
    return this.dataSource.transaction(work);
  }
  findByLoginId(manager: EntityManager, loginId: string) {
    return manager.findOne(User, {
      where: { loginId },
      lock: { mode: 'pessimistic_write' },
    });
  }
  findByIdForUpdate(manager: EntityManager, userId: number) {
    return manager.findOne(User, {
      where: { userId },
      lock: { mode: 'pessimistic_write' },
    });
  }
  existsIncludingDeleted(loginId: string) {
    return this.dataSource.manager.exists(User, {
      where: { loginId },
      withDeleted: true,
    });
  }
  findForRecovery(loginId: string) {
    return this.dataSource.manager.findOneBy(User, { loginId });
  }
  findCredentials(loginId: string) {
    return this.dataSource.manager.findOne(User, {
      where: { loginId },
      select: { userId: true, password: true, status: true },
    });
  }
  findById(userId: number) {
    return this.dataSource.manager.findOneBy(User, { userId });
  }
  save(manager: EntityManager, user: User) {
    return manager.save(User, user);
  }
}
