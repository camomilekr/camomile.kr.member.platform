import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import type { SessionData } from 'express-session';
import { SessionRedisService } from './session-redis.service';
import { getSessionOptions, SESSION_COOKIE_NAME } from './session.options';
import './session-data';

@Injectable()
export class SessionService {
  constructor(
    private readonly config: ConfigService,
    private readonly redis: SessionRedisService,
  ) {}

  /** Call only after verifying the user's credentials. Never accept a client-supplied user ID as proof. */
  async establish(
    request: Request,
    userId: string,
    rememberMe = false,
    refresh?: { token: string; expiresAt: Date },
  ): Promise<void> {
    if (!userId.trim()) throw new Error('An authenticated user ID is required');
    const options = getSessionOptions(this.config);
    const ttl = rememberMe ? options.rememberTtlSeconds : options.ttlSeconds;
    try {
      // Rotate the session ID on login to prevent session fixation.
      await new Promise<void>((resolve, reject) =>
        request.session.regenerate((error: unknown) =>
          error ? reject(error) : resolve(),
        ),
      );
      request.session.auth = {
        userId,
        rememberMe,
        expiresAt: Math.min(
          Date.now() + ttl * 1000,
          refresh?.expiresAt.getTime() ?? Infinity,
        ),
        ...(refresh ? { refreshToken: refresh.token } : {}),
      };
      // Only remember-me sessions persist across browser restarts.
      if (rememberMe)
        request.session.cookie.maxAge =
          request.session.auth.expiresAt - Date.now();
      else request.session.cookie.expires = null;
      await new Promise<void>((resolve, reject) =>
        request.session.save((error: unknown) =>
          error ? reject(error) : resolve(),
        ),
      );
    } catch {
      if (request.session) delete request.session.auth;
      throw new ServiceUnavailableException('Session storage is unavailable');
    }
  }

  establishRefresh(
    request: Request,
    userId: number,
    token: string,
    expiresAt: Date,
  ) {
    return this.establish(request, String(userId), true, { token, expiresAt });
  }

  async updateRefresh(
    sessionId: string,
    userId: number,
    token: string,
    expiresAt: Date,
  ): Promise<void> {
    try {
      const data = await new Promise<SessionData | null | undefined>(
        (resolve, reject) =>
          this.redis.store.get(sessionId, (error: unknown, value) =>
            error ? reject(error) : resolve(value),
          ),
      );
      if (!data?.auth || data.auth.userId !== String(userId)) return;
      data.auth.refreshToken = token;
      data.auth.expiresAt = Math.min(data.auth.expiresAt, expiresAt.getTime());
      await new Promise<void>((resolve, reject) =>
        this.redis.store.set(sessionId, data, (error?: unknown) =>
          error ? reject(error) : resolve(),
        ),
      );
    } catch {
      throw new ServiceUnavailableException('Session storage is unavailable');
    }
  }

  async revoke(sessionId: string): Promise<void> {
    try {
      await new Promise<void>((resolve, reject) =>
        this.redis.store.destroy(sessionId, (error?: unknown) =>
          error ? reject(error) : resolve(),
        ),
      );
    } catch {
      throw new ServiceUnavailableException('Session storage is unavailable');
    }
  }

  clearCookie(response: Response) {
    response.clearCookie(SESSION_COOKIE_NAME, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: getSessionOptions(this.config).secure,
    });
  }

  getUserId(request: Request): string | undefined {
    const auth = request.session?.auth;
    return auth && auth.expiresAt > Date.now() ? auth.userId : undefined;
  }

  async destroy(request: Request, response: Response): Promise<void> {
    try {
      await new Promise<void>((resolve, reject) =>
        request.session.destroy((error: unknown) =>
          error ? reject(error) : resolve(),
        ),
      );
      this.clearCookie(response);
    } catch {
      throw new ServiceUnavailableException('Session storage is unavailable');
    }
  }
}
