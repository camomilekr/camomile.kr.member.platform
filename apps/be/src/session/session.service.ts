import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { getSessionOptions, SESSION_COOKIE_NAME } from './session.options';
import './session-data';

@Injectable()
export class SessionService {
  constructor(private readonly config: ConfigService) {}

  /** Call only after verifying the user's credentials. Never accept a client-supplied user ID as proof. */
  async establish(
    request: Request,
    userId: string,
    rememberMe = false,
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
        expiresAt: Date.now() + ttl * 1000,
      };
      // Only remember-me sessions persist across browser restarts.
      if (rememberMe) request.session.cookie.maxAge = ttl * 1000;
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
      response.clearCookie(SESSION_COOKIE_NAME, {
        path: '/',
        httpOnly: true,
        sameSite: 'lax',
        secure: getSessionOptions(this.config).secure,
      });
    } catch {
      throw new ServiceUnavailableException('Session storage is unavailable');
    }
  }
}
