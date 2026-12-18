import { UserCreationService } from './user-creation.service';
import { VerificationService } from '../verification/verification.service';
import { DomainException } from '../common/api-response.filter';
import type { ActiveSession } from '../session/session-data';
import type { Request, Response } from 'express';
import { RateLimitService } from '../session/rate-limit.service';
import { LoginFailureService } from '../session/login-failure.service';
import { SessionService } from '../session/session.service';
import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { User, UserRole, UserStatus } from '../user/user.entity';
import { UserRepository } from '../user/user.repository';
import { presentUserProfile } from '../user/user.presenter';
import { AuthCryptoService } from './auth-crypto.service';
import { IdentityService } from './identity.service';
import type { LoginDto, RegisterDto } from './dto/auth.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly creation: UserCreationService,
    private readonly verification: VerificationService,
    private readonly users: UserRepository,
    private readonly crypto: AuthCryptoService,
    private readonly identity: IdentityService,
    private readonly rates: RateLimitService,
    private readonly failures: LoginFailureService,
    private readonly sessions: SessionService,
  ) {}
  async register(body: RegisterDto) {
    // 공개 회원가입으로 관리자 권한을 얻을 수 없도록 일반 회원으로만 생성합니다.
    if (body.role !== UserRole.MEMBER)
      throw new BadRequestException('입력한 정보가 잘못되었습니다.');
    const created = await this.creation.create(body, UserStatus.CREATED);
    return this.verification.begin(created);
  }

  async activate(id: string, code: string, response: Response) {
    const record = await this.verification.consumeActivation(id, code);
    const { user, previousHash } = await this.users.transaction(
      async (manager) => {
        const user = await this.users.findByIdForUpdate(manager, record.userId);
        this.verification.assertActivation(user, record);
        // 기존 개발 계정에는 마이그레이션 전에 만든 세션이 남아 있을 수 있어 함께 정리합니다.
        const previous = await this.sessions.current(user.userId);
        user.status = UserStatus.ACTIVE;
        return {
          user: await this.users.save(manager, user),
          previousHash: previous?.sessionHash ?? null,
        };
      },
    );
    // 로그인이 잠겨 있어도 이미 끝난 이메일 인증과 계정 활성화를 취소하지 않습니다.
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
    // 정지 회원이 올바른 비밀번호를 입력하면 비밀번호 재설정 안내보다 계정 정지 안내를 우선합니다.
    if (credentials.status !== UserStatus.PAUSED)
      await this.failures.check(credentials.userId);
    if (!(await this.crypto.matches(body.password, credentials.password))) {
      // 비밀번호를 검사하는 동안 비밀번호가 바뀌거나 회원이 탈퇴했다면 이전 비밀번호의 불일치를 누적하지 않습니다.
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
    // 마지막 로그인 시각을 저장하기 전에 행을 잠그고, 검사한 비밀번호가 여전히 같은지 확인합니다.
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
        // 회원 행을 잠근 상태에서 교체할 기존 세션을 기억합니다.
        // 처리가 늦어진 로그인이 다른 요청의 새 세션까지 덮어쓰지 않게 합니다.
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
    // 이전 세션을 기준으로 진행 중이던 비밀번호·권한 변경이 끝날 때까지 기다립니다.
    // 행을 잠그지 않고 읽으면 변경 전 회원 정보를 그대로 사용할 수 있습니다.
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
    // JWT를 만드는 동안 다른 로그인이나 로그아웃이 세션을 바꿨을 수 있어 다시 확인합니다.
    await this.sessions.requireActive(session.userId, session.sessionHash);
    this.sessions.setCookie(response, session, id);
    return {
      result: 'AUTHENTICATED' as const,
      ...presentUserProfile(current),
      ...tokens,
    };
  }
}
