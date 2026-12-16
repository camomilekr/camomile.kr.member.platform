import { parseUserId } from '../common/validation/user-id';
import { VerificationService } from '../verification/verification.service';
import { DomainException } from '../common/api-response.filter';
import { LoginFailureService } from '../session/login-failure.service';
import { RateLimitService } from '../session/rate-limit.service';
import { SessionService } from '../session/session.service';
import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { User, UserRole, UserStatus } from './user.entity';
import { UserRepository } from './user.repository';
import { AuthCryptoService } from '../auth/auth-crypto.service';
import { IdentityService } from '../auth/identity.service';
import { presentUserProfile } from './user.presenter';
import type { UpdateUserDto } from './dto/user.dto';

@Injectable()
export class UserService {
  constructor(
    private readonly verification: VerificationService,
    private readonly failures: LoginFailureService,
    private readonly rates: RateLimitService,
    private readonly sessions: SessionService,
    private readonly users: UserRepository,
    private readonly crypto: AuthCryptoService,
    private readonly identity: IdentityService,
  ) {}

  findAll(page: number, limit: number, authorization?: string) {
    return this.users.transaction(async (manager) => {
      const actor = await this.identity.authenticate(manager, authorization);
      const [items, total] = await manager.findAndCount(User, {
        where:
          actor.role === UserRole.ADMIN ? {} : { status: UserStatus.ACTIVE },
        order: { userId: 'ASC' },
        skip: (page - 1) * limit,
        take: limit,
      });
      return { items: items.map(presentUserProfile), total, page, limit };
    });
  }

  findOne(rawUserId: string, authorization?: string) {
    const userId = parseUserId(rawUserId);
    return this.users.transaction(async (manager) => {
      const actor = await this.identity.authenticate(manager, authorization);
      const user = await manager.findOneBy(
        User,
        actor.role === UserRole.ADMIN
          ? { userId }
          : { userId, status: UserStatus.ACTIVE },
      );
      if (!user) throw new NotFoundException('사용자가 존재하지 않습니다.');
      return presentUserProfile(user);
    });
  }
  async update(rawUserId: string, body: UpdateUserDto, authorization?: string) {
    const userId = parseUserId(rawUserId);
    let passwordHash: string | undefined;
    if (body.password !== undefined) {
      // Reject unauthorized work before hashing. Check again under lock below.
      const session = await this.identity.identity(authorization);
      const actor = await this.users.findById(session.userId);
      if (actor?.status !== UserStatus.ACTIVE)
        throw new UnauthorizedException('권한이 없습니다.');
      if (
        actor.role !== UserRole.ADMIN &&
        (actor.userId !== userId ||
          body.role !== undefined ||
          body.status !== undefined)
      )
        throw new ForbiddenException('권한이 없습니다.');
      await this.rates.consume('PASSWORD', actor.userId);
      passwordHash = await this.crypto.hash(body.password);
    }
    const result = await this.users.transaction(async (manager) => {
      const { actor, user } = await this.authorizedTarget(
        manager,
        userId,
        authorization,
      );
      if (
        actor.role !== UserRole.ADMIN &&
        (body.role !== undefined || body.status !== undefined)
      )
        throw new ForbiddenException('권한이 없습니다.');
      const statusChanged =
        body.status !== undefined && body.status !== user.status;
      if (body.status !== undefined) {
        if (actor.userId === userId && body.status === UserStatus.PAUSED)
          throw new ForbiddenException('권한이 없습니다.');
        if (
          user.status === UserStatus.CREATED ||
          body.status === UserStatus.CREATED
        )
          throw new DomainException(
            'INVALID_STATUS_TRANSITION',
            '허용되지 않은 회원 상태 변경입니다.',
            409,
          );
        user.status = body.status;
      }
      const invalidate = statusChanged || body.password !== undefined;
      const roleChanged = body.role !== undefined && body.role !== user.role;
      const credentialsChanged = invalidate || roleChanged;
      const previous = credentialsChanged
        ? await this.sessions.current(userId)
        : null;
      // Role changes must not commit while the old session can gain the new
      // authority. Leave other credential changes on their existing path.
      if (roleChanged) await this.sessions.revoke(previous);
      if (body.name !== undefined) user.name = body.name;
      if (body.phone !== undefined) user.phone = body.phone;
      if (body.role !== undefined) user.role = body.role;
      if (passwordHash !== undefined) {
        user.password = passwordHash;
        user.passwordChangedAt = new Date();
      }
      return {
        profile: presentUserProfile(await this.users.save(manager, user)),
        previous: roleChanged ? null : previous,
        invalidate,
        changedAt: passwordHash !== undefined ? user.passwordChangedAt : null,
      };
    });
    if (result.changedAt)
      this.verification.passwordChanged(
        result.profile.loginId,
        result.changedAt,
      );
    await Promise.all([
      this.sessions.revoke(result.previous),
      result.changedAt ? this.failures.reset(userId) : undefined,
      result.invalidate
        ? this.verification.invalidate(userId, result.profile.loginId)
        : undefined,
    ]);
    return result.profile;
  }

  async remove(rawUserId: string, authorization?: string) {
    const userId = parseUserId(rawUserId);
    const { previous, loginId } = await this.users.transaction(
      async (manager) => {
        const { user } = await this.authorizedTarget(
          manager,
          userId,
          authorization,
        );
        const session = await this.sessions.current(user.userId);
        await manager.softDelete(User, { userId });
        return { previous: session, loginId: user.loginId };
      },
    );
    await Promise.all([
      this.sessions.revoke(previous),
      this.failures.reset(userId),
      this.verification.invalidate(userId, loginId),
    ]);
  }

  private async authorizedTarget(
    manager: EntityManager,
    userId: number,
    authorization?: string,
  ) {
    const identity = await this.identity.identity(authorization);
    // Lock actor and target in PK order. Soft-deleted users are excluded by TypeORM.
    const rows = await manager.find(User, {
      where: [{ userId: identity.userId }, { userId }],
      order: { userId: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });
    const actor = rows.find((user) => user.userId === identity.userId);
    await this.sessions.requireActive(identity.userId, identity.sessionHash);
    if (actor?.status !== UserStatus.ACTIVE)
      throw new UnauthorizedException('권한이 없습니다.');
    if (actor.role !== UserRole.ADMIN && actor.userId !== userId)
      throw new ForbiddenException('권한이 없습니다.');
    const user = rows.find((user) => user.userId === userId);
    if (!user) throw new NotFoundException('사용자가 존재하지 않습니다.');
    return { actor, user };
  }
}
