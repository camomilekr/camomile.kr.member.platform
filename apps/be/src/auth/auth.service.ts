import type { Request, Response } from 'express';
import { SessionService } from '../session/session.service';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { User, UserRole } from '../user/user.entity';
import { UserRepository } from '../user/user.repository';
import { presentUserProfile } from '../user/user.presenter';
import { AuthCryptoService } from './auth-crypto.service';
import { IdentityService } from './identity.service';
import type { LoginDto, RegisterDto } from './dto/auth.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UserRepository,
    private readonly crypto: AuthCryptoService,
    private readonly identity: IdentityService,
    private readonly sessions: SessionService,
  ) {}
  async register(body: RegisterDto, response: Response) {
    // Public registration cannot grant administrator privileges.
    if (body.role !== UserRole.MEMBER)
      throw new BadRequestException('입력한 정보가 잘못되었습니다.');
    const password = await this.crypto.hash(body.password);
    try {
      const created = await this.users.transaction(async (manager) => {
        if (await this.users.findByLoginId(manager, body.loginId, true))
          throw new ConflictException('이미 존재하는 회원입니다.');
        const user = manager.create(User, {
          ...body,
          password,
          lastLoginAt: new Date(),
          passwordChangedAt: new Date(),
        });
        return this.users.save(manager, user);
      });
      return this.startSession(created, null, response);
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code === '23505'
      )
        throw new ConflictException('이미 존재하는 회원입니다.');
      throw error;
    }
  }

  async login(body: LoginDto, response: Response) {
    const credentials = await this.users.findCredentials(body.loginId);
    if (
      !credentials ||
      !(await this.crypto.matches(body.password, credentials.password))
    )
      throw new UnauthorizedException('로그인 정보가 잘못되었습니다.');
    // Recheck the verified hash under lock before updating lastLoginAt.
    const { authenticated, previousHash } = await this.users.transaction(
      async (manager) => {
        const user = await this.users.findByLoginId(manager, body.loginId);
        if (
          !user ||
          user.userId !== credentials.userId ||
          user.password !== credentials.password
        )
          throw new UnauthorizedException('로그인 정보가 잘못되었습니다.');
        // Capture the expected session while the verified user row is locked.
        // A delayed login must not take a fresh snapshot after another login wins.
        const previous = await this.sessions.current(user.userId);
        user.lastLoginAt = new Date();
        return {
          authenticated: await this.users.save(manager, user),
          previousHash: previous?.sessionHash ?? null,
        };
      },
    );
    return this.startSession(authenticated, previousHash, response);
  }

  me(authorization?: string) {
    return this.users.transaction(async (manager) =>
      presentUserProfile(
        await this.identity.authenticate(manager, authorization),
      ),
    );
  }

  async refresh(request: Request) {
    const session = await this.sessions.fromCookie(request);
    if (!(await this.users.findById(session.userId)))
      throw new UnauthorizedException('권한이 없습니다.');
    return this.crypto.issue(session);
  }

  private async startSession(
    user: User,
    previousHash: string | null,
    response: Response,
  ) {
    const { session, id } = await this.sessions.establish(
      user.userId,
      previousHash,
    );
    // Wait for any concurrent credential change which captured the previous
    // session before our Redis write. An unlocked read could see stale data.
    const current = await this.users.transaction((manager) =>
      this.users.findByLoginId(manager, user.loginId),
    );
    if (
      !current ||
      current.userId !== user.userId ||
      current.password !== user.password ||
      current.role !== user.role
    ) {
      await this.sessions.revoke(session);
      throw new UnauthorizedException('권한이 없습니다.');
    }
    const tokens = await this.crypto.issue(session);
    // A concurrent login or logout may have won while we were signing.
    await this.sessions.requireActive(session.userId, session.sessionHash);
    this.sessions.setCookie(response, session, id);
    return { ...presentUserProfile(current), ...tokens };
  }
}
