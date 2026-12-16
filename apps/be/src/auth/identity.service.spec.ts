import { ConfigService } from '@nestjs/config';
import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { EntityManager } from 'typeorm';
import type { ActiveSession } from '../session/session-data';
import { SessionRedisService } from '../session/session-redis.service';
import { SessionService } from '../session/session.service';
import { User, UserRole, UserStatus } from '../user/user.entity';
import { AuthCryptoService } from './auth-crypto.service';
import { IdentityService } from './identity.service';

describe('Identity session consistency', () => {
  const config = new ConfigService({
    NODE_ENV: 'test',
    JWT_SECRET: 'identity-unit-only-secret-at-least-32-bytes',
    SESSION_SECRET: 'identity-session-only-secret-at-least-32-bytes',
  });
  const initial: ActiveSession = {
    userId: 1,
    sessionHash: 'a'.repeat(64),
    expiresAt: Date.now() + 3600000,
  };
  const actor = Object.assign(new User(), {
    userId: 1,
    status: UserStatus.ACTIVE,
    role: UserRole.ADMIN,
  });

  async function setup(afterRead: () => ActiveSession | null) {
    let active: ActiveSession | null = initial;
    const read = jest.fn().mockImplementation(() => Promise.resolve(active));
    const revoke = jest.fn();
    const sessions = new SessionService(config, {
      read,
      revoke,
    } as unknown as SessionRedisService);
    const crypto = new AuthCryptoService(config, new JwtService());
    const identity = new IdentityService(sessions, crypto);
    const manager = {
      findOneBy: jest.fn().mockImplementation(() => {
        active = afterRead();
        return Promise.resolve(actor);
      }),
    } as unknown as EntityManager;
    const { accessToken } = await crypto.issue(initial);
    return {
      identity,
      manager,
      authorization: 'Bearer ' + accessToken,
      read,
      revoke,
    };
  }

  it('accepts the current account when the original session remains active', async () => {
    const { identity, manager, authorization } = await setup(() => initial);
    await expect(identity.authenticate(manager, authorization)).resolves.toBe(
      actor,
    );
  });

  it.each(['revoked', 'replaced'])(
    'rejects a session %s while reading the account without revoking a new session',
    async (change) => {
      const replacement = { ...initial, sessionHash: 'b'.repeat(64) };
      const { identity, manager, authorization, revoke } = await setup(() =>
        change === 'revoked' ? null : replacement,
      );
      await expect(
        identity.authenticate(manager, authorization),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(revoke).not.toHaveBeenCalled();
    },
  );
});
