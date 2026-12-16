import { RateLimitService } from '../session/rate-limit.service';
import { SessionService } from '../session/session.service';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { User, UserRole } from './user.entity';
import { UserRepository } from './user.repository';
import { AuthCryptoService } from '../auth/auth-crypto.service';
import { IdentityService } from '../auth/identity.service';
import { presentUserProfile } from './user.presenter';
import type { UpdateUserDto } from './dto/user.dto';

@Injectable()
export class UserService {
  constructor(
    private readonly rates: RateLimitService,
    private readonly sessions: SessionService,
    private readonly users: UserRepository,
    private readonly crypto: AuthCryptoService,
    private readonly identity: IdentityService,
  ) {}

  findAll(page: number, limit: number, authorization?: string) {
    return this.users.transaction(async (manager) => {
      await this.identity.authenticate(manager, authorization);
      const [items, total] = await manager.findAndCount(User, {
        order: { userId: 'ASC' },
        skip: (page - 1) * limit,
        take: limit,
      });
      return { items: items.map(presentUserProfile), total, page, limit };
    });
  }

  findOne(rawUserId: string, authorization?: string) {
    const userId = this.parseUserId(rawUserId);
    return this.users.transaction(async (manager) => {
      await this.identity.authenticate(manager, authorization);
      const user = await manager.findOneBy(User, { userId });
      if (!user) throw new NotFoundException('사용자가 존재하지 않습니다.');
      return presentUserProfile(user);
    });
  }
  async update(rawUserId: string, body: UpdateUserDto, authorization?: string) {
    const userId = this.parseUserId(rawUserId);
    let passwordHash: string | undefined;
    if (body.password !== undefined) {
      // Reject unauthorized work before hashing. Check again under lock below.
      const session = await this.identity.identity(authorization);
      const actor = await this.users.findById(session.userId);
      if (!actor) throw new UnauthorizedException('권한이 없습니다.');
      if (
        actor.role !== UserRole.ADMIN &&
        (actor.userId !== userId || body.role !== undefined)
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
      if (actor.role !== UserRole.ADMIN && Object.hasOwn(body, 'role'))
        throw new ForbiddenException('권한이 없습니다.');
      const credentialsChanged =
        body.password !== undefined ||
        (body.role !== undefined && body.role !== user.role);
      if (body.name !== undefined) user.name = body.name;
      if (body.phone !== undefined) user.phone = body.phone;
      if (body.role !== undefined) user.role = body.role;
      if (passwordHash !== undefined) {
        user.password = passwordHash;
        user.passwordChangedAt = new Date();
      }
      const previous = credentialsChanged
        ? await this.sessions.current(userId)
        : null;
      return {
        profile: presentUserProfile(await this.users.save(manager, user)),
        previous,
      };
    });
    await this.sessions.revoke(result.previous);
    return result.profile;
  }

  async remove(rawUserId: string, authorization?: string) {
    const userId = this.parseUserId(rawUserId);
    const previous = await this.users.transaction(async (manager) => {
      const { user } = await this.authorizedTarget(
        manager,
        userId,
        authorization,
      );
      const session = await this.sessions.current(user.userId);
      await manager.softDelete(User, { userId });
      return session;
    });
    await this.sessions.revoke(previous);
  }

  private parseUserId(rawUserId: string): number {
    if (!/^[1-9][0-9]*$/.test(rawUserId) || Number(rawUserId) > 2147483647)
      throw new BadRequestException('입력한 정보가 잘못되었습니다.');
    return Number(rawUserId);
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
    if (!actor) throw new UnauthorizedException('권한이 없습니다.');
    if (actor.role !== UserRole.ADMIN && actor.userId !== userId)
      throw new ForbiddenException('권한이 없습니다.');
    const user = rows.find((user) => user.userId === userId);
    if (!user) throw new NotFoundException('사용자가 존재하지 않습니다.');
    return { actor, user };
  }
}
