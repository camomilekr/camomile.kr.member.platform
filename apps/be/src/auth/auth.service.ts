import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { EntityManager, QueryFailedError } from 'typeorm';
import { createHash, randomBytes } from 'node:crypto';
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
  ) {}
  async register(body: RegisterDto) {
    // Public registration cannot grant administrator privileges.
    if (body.role !== UserRole.MEMBER)
      throw new BadRequestException('입력한 정보가 잘못되었습니다.');
    try {
      return await this.users.transaction(async (manager) => {
        if (await this.users.findByLoginId(manager, body.loginId, true))
          throw new ConflictException('이미 존재하는 회원입니다.');
        const user = manager.create(User, {
          ...body,
          password: this.crypto.encrypt(body.password),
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
        return this.bindSession(manager, user);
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

  login(body: LoginDto) {
    return this.users.transaction(async (manager) => {
      const user = await this.users.findByLoginId(manager, body.loginId);
      if (!user) throw new NotFoundException('로그인 정보가 잘못되었습니다.');
      if (!this.crypto.matches(body.password, user.password))
        throw new UnauthorizedException('비밀번호가 잘못되었습니다.');
      await this.identity.rotateTokens(user, false);
      user.lastLoginAt = new Date();
      await this.users.save(
        manager,
        user,
        this.crypto.expiresAt(user.refreshToken!),
      );
      return this.bindSession(manager, user);
    });
  }

  logout(body: LoginDto, authorization?: string) {
    return this.users.transaction(async (manager) => {
      const actor = await this.identity.authenticate(manager, authorization);
      const user = await manager.findOneBy(User, { loginId: body.loginId });
      if (!user) throw new NotFoundException('사용자가 존재하지 않습니다.');
      if (
        user.userId !== actor.userId ||
        !this.crypto.matches(body.password, user.password)
      )
        throw new UnauthorizedException('권한이 없습니다.');
      user.accessToken = null;
      user.refreshToken = null;
      await this.users.save(manager, user);
    });
  }

  me(cookie?: string) {
    const sessionId = cookie
      ?.split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith('member_session='))
      ?.slice('member_session='.length);
    if (!sessionId || !/^[a-f0-9]{64}$/.test(sessionId))
      throw new UnauthorizedException('권한이 없습니다.');
    const sessionIdHash = createHash('sha256').update(sessionId).digest('hex');
    return this.users.transaction(async (manager) => {
      // Locate identity first, then lock user before session (same order as login/update/delete).
      const candidate = await manager.findOneBy(UserRefreshSession, {
        sessionIdHash,
      });
      if (!candidate) throw new UnauthorizedException('권한이 없습니다.');
      const user = await this.users.findById(manager, candidate.userId);
      const session = await manager.findOne(UserRefreshSession, {
        where: { userId: candidate.userId, sessionIdHash },
        lock: { mode: 'pessimistic_write' },
      });
      if (
        !user ||
        !session ||
        session.expiresAt.getTime() <= Date.now() ||
        session.refreshToken !== user.refreshToken
      )
        throw new UnauthorizedException('권한이 없습니다.');
      let tokenUserId: number;
      try {
        tokenUserId = await this.crypto.verify(session.refreshToken, 'refresh');
      } catch {
        throw new UnauthorizedException('권한이 없습니다.');
      }
      if (tokenUserId !== user.userId)
        throw new UnauthorizedException('권한이 없습니다.');
      return presentUser(user);
    });
  }

  private async bindSession(manager: EntityManager, user: User) {
    const sessionId = randomBytes(32).toString('hex');
    const sessionIdHash = createHash('sha256').update(sessionId).digest('hex');
    await manager.update(
      UserRefreshSession,
      { userId: user.userId },
      { sessionIdHash },
    );
    return {
      user: presentUser(user),
      sessionId,
      expiresAt: this.crypto.expiresAt(user.refreshToken!),
    };
  }
}
