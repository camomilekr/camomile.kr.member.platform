import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { createHash, randomBytes } from 'node:crypto';
import type { ActiveSession } from './session-data';
import { passwordLocked } from './login-failure.service';
import { SessionRedisService } from './session-redis.service';
import { getSessionOptions, SESSION_COOKIE_NAME } from './session.options';

const lifetimeSeconds = 30 * 24 * 60 * 60;
const digest = (id: string) => createHash('sha256').update(id).digest('hex');

@Injectable()
export class SessionService {
  private readonly cookie;
  constructor(
    config: ConfigService,
    private readonly redis: SessionRedisService,
  ) {
    this.cookie = {
      httpOnly: true,
      secure: getSessionOptions(config).secure,
      path: '/',
      sameSite: 'lax' as const,
    };
  }
  async establish(
    userId: number,
    previousHash: string | null,
    loginLimit?: number,
  ) {
    const id = randomBytes(32).toString('base64url');
    const session = {
      userId,
      sessionHash: digest(id),
      expiresAt: (Math.floor(Date.now() / 1000) + lifetimeSeconds) * 1000,
    };
    const result = await this.redis.replace(session, previousHash, loginLimit);
    if (result === 'locked' && loginLimit !== undefined)
      throw passwordLocked(loginLimit);
    if (result !== true) throw new UnauthorizedException('권한이 없습니다.');
    return { session, id };
  }
  setCookie(response: Response, session: ActiveSession, id: string) {
    response.cookie(SESSION_COOKIE_NAME, session.userId + '.' + id, {
      ...this.cookie,
      signed: true,
      expires: new Date(session.expiresAt),
    });
  }
  private cookieIdentity(request: Request) {
    const value: unknown = request.signedCookies?.[SESSION_COOKIE_NAME];
    const match =
      typeof value === 'string' &&
      value.match(/^([1-9][0-9]{0,9})\.([\w-]{43})$/);
    if (!match || Number(match[1]) > 2147483647) return null;
    return { userId: Number(match[1]), sessionHash: digest(match[2]) };
  }
  fromCookie(request: Request) {
    const identity = this.cookieIdentity(request);
    if (!identity) throw new UnauthorizedException('권한이 없습니다.');
    return this.requireActive(identity.userId, identity.sessionHash);
  }
  current(userId: number) {
    return this.redis.read(userId);
  }
  async requireActive(userId: number, sessionHash: string) {
    const session = await this.current(userId);
    if (
      !session ||
      session.sessionHash !== sessionHash ||
      session.expiresAt <= Date.now()
    )
      throw new UnauthorizedException('권한이 없습니다.');
    return session;
  }
  async revoke(session: ActiveSession | null) {
    if (session) await this.revokeHash(session.userId, session.sessionHash);
  }
  private async revokeHash(userId: number, hash: string) {
    try {
      return await this.redis.revoke(userId, hash);
    } catch (error) {
      Logger.error('Session revocation failed', SessionService.name);
      throw error;
    }
  }
  async logout(request: Request, response: Response) {
    const identity = this.cookieIdentity(request);
    // A stale request must not clear a newer login in the same browser.
    if (
      identity &&
      !(await this.revokeHash(identity.userId, identity.sessionHash))
    )
      return;
    response.clearCookie(SESSION_COOKIE_NAME, this.cookie);
  }
}
