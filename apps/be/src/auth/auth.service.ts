import type { Request } from 'express';
import { SessionService } from '../session/session.service';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { EntityManager, QueryFailedError } from 'typeorm';
import { createHash } from 'node:crypto';
import { User, UserRole } from '../user/user.entity';
import { UserRepository } from '../user/user.repository';
import { presentUser } from '../user/user.presenter';
import { AuthCryptoService } from './auth-crypto.service';
import { IdentityService } from './identity.service';
import { UserRefreshSession } from './auth-session.entity';
import type { LoginDto, RegisterDto } from './dto/auth.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UserRepository,
    private readonly crypto: AuthCryptoService,
    private readonly identity: IdentityService,
    private readonly sessions: SessionService,
  ) {}
  async register(body: RegisterDto, request: Request) {
    // Public registration cannot grant administrator privileges.
    if (body.role !== UserRole.MEMBER)
      throw new BadRequestException('입력한 정보가 잘못되었습니다.');
    const password = await this.crypto.hash(body.password);
    try {
      return await this.users.transaction(async (manager) => {
        if (await this.users.findByLoginId(manager, body.loginId, true))
          throw new ConflictException('이미 존재하는 회원입니다.');
        const user = manager.create(User, {
          ...body,
          password,
          lastLoginAt: new Date(),
          passwordChangedAt: new Date(),
          accessToken: null,
          refreshToken: null,
        });
        await manager.save(User, user);
        await this.identity.rotateTokens(user, true);
        await this.users.save(
          manager,
          user,
          this.crypto.expiresAt(user.refreshToken!),
        );
        return this.bindSession(manager, user, request);
      });
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code === '23505'
      )
        throw new ConflictException('이미 존재하는 회원입니다.');
      throw error;
    }
  }

  login(body: LoginDto, request: Request) {
    return this.users.transaction(async (manager) => {
      const user = await this.users.findByLoginId(manager, body.loginId);
      if (!user) throw new NotFoundException('로그인 정보가 잘못되었습니다.');
      if (!(await this.crypto.matches(body.password, user.password)))
        throw new UnauthorizedException('비밀번호가 잘못되었습니다.');
      await this.identity.rotateTokens(user, false);
      user.lastLoginAt = new Date();
      await this.users.save(
        manager,
        user,
        this.crypto.expiresAt(user.refreshToken!),
      );
      return this.bindSession(manager, user, request);
    });
  }

  logout(body: LoginDto, authorization?: string) {
    return this.users.transaction(async (manager) => {
      const actor = await this.identity.authenticate(manager, authorization);
      const user = await manager.findOneBy(User, { loginId: body.loginId });
      if (!user) throw new NotFoundException('사용자가 존재하지 않습니다.');
      if (
        user.userId !== actor.userId ||
        !(await this.crypto.matches(body.password, user.password))
      )
        throw new UnauthorizedException('권한이 없습니다.');
      user.accessToken = null;
      user.refreshToken = null;
      await this.users.save(manager, user);
      return user.userId;
    });
  }

  async me(request: Request) {
    // Only express-session data loaded from Redis is trusted; Authorization is ignored.
    const auth = request.session?.auth;
    if (
      !auth?.refreshToken ||
      auth.expiresAt <= Date.now() ||
      !/^[1-9][0-9]*$/.test(auth.userId)
    )
      throw new UnauthorizedException('권한이 없습니다.');
    let userId: number;
    try {
      userId = await this.crypto.verify(auth.refreshToken, 'refresh');
    } catch {
      throw new UnauthorizedException('권한이 없습니다.');
    }
    if (String(userId) !== auth.userId || userId > 2147483647)
      throw new UnauthorizedException('권한이 없습니다.');
    const token = auth.refreshToken;
    return this.users.transaction(async (manager) => {
      const user = await this.users.findById(manager, userId);
      const session = await manager.findOne(UserRefreshSession, {
        where: { userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (
        !user ||
        !session ||
        session.redisSessionId !== request.sessionID ||
        session.expiresAt.getTime() <= Date.now() ||
        session.refreshToken !== token ||
        user.refreshToken !== token
      )
        throw new UnauthorizedException('권한이 없습니다.');
      user.accessToken = await this.crypto.issue(user.userId, 'access');
      await this.users.save(manager, user);
      return presentUser(user);
    });
  }

  private async bindSession(
    manager: EntityManager,
    user: User,
    request: Request,
  ) {
    const previous = await manager.findOneBy(UserRefreshSession, {
      userId: user.userId,
    });
    if (previous?.redisSessionId)
      await this.sessions.revoke(previous.redisSessionId);
    const expiresAt = this.crypto.expiresAt(user.refreshToken!);
    await this.sessions.establishRefresh(
      request,
      user.userId,
      user.refreshToken!,
      expiresAt,
    );
    await manager.update(
      UserRefreshSession,
      { userId: user.userId },
      {
        redisSessionId: request.sessionID,
        sessionIdHash: createHash('sha256')
          .update(request.sessionID)
          .digest('hex'),
      },
    );
    return presentUser(user);
  }
}
