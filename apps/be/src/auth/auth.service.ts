import { VerificationService } from '../verification/verification.service';
import { DomainException } from '../common/api-response.filter';
import type { ActiveSession } from '../session/session-data';
import type { Request, Response } from 'express';
import { RateLimitService } from '../session/rate-limit.service';
import { LoginFailureService } from '../session/login-failure.service';
import { SessionService } from '../session/session.service';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { User, UserRole, UserStatus } from '../user/user.entity';
import { UserRepository } from '../user/user.repository';
import { presentUserProfile } from '../user/user.presenter';
import { AuthCryptoService } from './auth-crypto.service';
import { IdentityService } from './identity.service';
import type { LoginDto, RegisterDto } from './dto/auth.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly verification: VerificationService,
    private readonly users: UserRepository,
    private readonly crypto: AuthCryptoService,
    private readonly identity: IdentityService,
    private readonly rates: RateLimitService,
    private readonly failures: LoginFailureService,
    private readonly sessions: SessionService,
  ) {}
  async register(body: RegisterDto) {
    // Public registration cannot grant administrator privileges.
    if (body.role !== UserRole.MEMBER)
      throw new BadRequestException('입력한 정보가 잘못되었습니다.');
    if (await this.users.existsIncludingDeleted(body.loginId))
      throw new ConflictException('이미 존재하는 회원입니다.');
    const password = await this.crypto.hash(body.password);
    try {
      const created = await this.users.transaction(async (manager) => {
        const user = manager.create(User, {
          ...body,
          password,
          status: UserStatus.CREATED,
          lastLoginAt: null,
          passwordChangedAt: new Date(),
        });
        return this.users.save(manager, user);
      });
      return this.verification.begin(created);
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code === '23505'
      )
        throw new ConflictException('이미 존재하는 회원입니다.');
      throw error;
    }
  }

  async activate(id: string, code: string, response: Response) {
    const record = await this.verification.consumeActivation(id, code);
    const { user, previousHash } = await this.users.transaction(
      async (manager) => {
        const user = await this.users.findByIdForUpdate(manager, record.userId);
        this.verification.assertActivation(user, record);
        // Existing development accounts may still have a pre-migration session.
        const previous = await this.sessions.current(user.userId);
        user.status = UserStatus.ACTIVE;
        return {
          user: await this.users.save(manager, user),
          previousHash: previous?.sessionHash ?? null,
        };
      },
    );
    // A locked session attempt must not roll back the completed activation.
    return this.startSession(user, previousHash, response, 'activation');
  }

  async resetPassword(token: string, newPassword: string) {
    const grant = await this.verification.consumeReset(token);
    const hash = await this.crypto.hash(newPassword);
    const { previous, loginId, changedAt } = await this.users.transaction(
      async (manager) => {
        const user = await this.users.findByIdForUpdate(manager, grant.userId);
        this.verification.assertReset(user, grant);
        const previous = await this.sessions.current(user.userId);
        const changedAt = new Date();
        user.password = hash;
        user.passwordChangedAt = changedAt;
        await this.users.save(manager, user);
        return { previous, loginId: user.loginId, changedAt };
      },
    );
    this.verification.passwordChanged(loginId, changedAt);
    await Promise.all([
      this.sessions.revoke(previous),
      this.verification.invalidate(grant.userId, loginId),
      this.failures.reset(grant.userId),
    ]);
  }

  private async verifyLogin(body: LoginDto) {
    const invalid = () =>
      new UnauthorizedException('로그인 정보가 잘못되었습니다.');
    const credentials = await this.users.findCredentials(body.loginId);
    if (!credentials || !credentials.password.startsWith('$argon2id$'))
      throw invalid();
    // PAUSED users with valid credentials must see the suspension, not a reset prompt.
    if (credentials.status !== UserStatus.PAUSED)
      await this.failures.check(credentials.userId);
    if (!(await this.crypto.matches(body.password, credentials.password))) {
      // Ignore a stale mismatch if the password changed or the member was deleted during Argon2.
      const current = await this.users.findCredentials(body.loginId);
      if (
        current?.userId === credentials.userId &&
        current.password === credentials.password
      )
        await this.failures.check(credentials.userId, 'mismatch');
      throw invalid();
    }
    return credentials;
  }

  async login(body: LoginDto, response: Response) {
    const credentials = await this.verifyLogin(body);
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
        if (user.status === UserStatus.PAUSED)
          throw new DomainException(
            'ACCOUNT_PAUSED',
            '이용이 정지된 계정입니다.',
            403,
          );
        if (user.status === UserStatus.CREATED)
          return { authenticated: user, previousHash: null };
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
    if (authenticated.status === UserStatus.CREATED) {
      await this.failures.check(authenticated.userId, 'success');
      return this.verification.begin(authenticated);
    }
    return this.startSession(authenticated, previousHash, response, 'login');
  }

  me(authorization?: string) {
    return this.users.transaction(async (manager) =>
      presentUserProfile(
        await this.identity.authenticate(manager, authorization),
      ),
    );
  }

  async refresh(request: Request) {
    let session: ActiveSession;
    try {
      session = await this.sessions.fromCookie(request);
    } catch (error) {
      if (error instanceof UnauthorizedException)
        await this.rates.consume('INVALID_REFRESH', request.ip);
      throw error;
    }
    await this.rates.consume('REFRESH', session.sessionHash);
    const user = await this.users.findById(session.userId);
    if (user?.status !== UserStatus.ACTIVE) {
      await this.sessions.revoke(session);
      throw new UnauthorizedException('권한이 없습니다.');
    }
    try {
      const tokens = await this.crypto.issue(session);
      await this.sessions.requireActive(session.userId, session.sessionHash);
      return tokens;
    } catch (error) {
      if (error instanceof UnauthorizedException)
        await this.sessions.revoke(session);
      throw error;
    }
  }

  private async startSession(
    user: User,
    previousHash: string | null,
    response: Response,
    source: 'activation' | 'login',
  ) {
    const { session, id } = await this.sessions.establish(
      user.userId,
      previousHash,
      { limit: this.failures.limit, clearFailures: source === 'login' },
    );
    // Wait for any concurrent credential change which captured the previous
    // session before our Redis write. An unlocked read could see stale data.
    const current = await this.users.transaction(async (manager) => {
      const latest = await this.users.findByLoginId(manager, user.loginId);
      if (
        !latest ||
        latest.userId !== user.userId ||
        latest.password !== user.password ||
        latest.status !== UserStatus.ACTIVE ||
        latest.role !== user.role
      )
        return null;
      if (source === 'activation') {
        latest.lastLoginAt = new Date();
        return this.users.save(manager, latest);
      }
      return latest;
    });
    if (!current) {
      await this.sessions.revoke(session);
      throw new UnauthorizedException('권한이 없습니다.');
    }
    const tokens = await this.crypto.issue(session);
    // A concurrent login or logout may have won while we were signing.
    await this.sessions.requireActive(session.userId, session.sessionHash);
    this.sessions.setCookie(response, session, id);
    return {
      result: 'AUTHENTICATED' as const,
      ...presentUserProfile(current),
      ...tokens,
    };
  }
}
