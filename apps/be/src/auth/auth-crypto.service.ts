import type { ActiveSession } from '../session/session-data';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';

@Injectable()
export class AuthCryptoService {
  private readonly secret: string;
  constructor(
    config: ConfigService,
    private readonly jwt: JwtService,
  ) {
    this.secret = config.getOrThrow<string>('JWT_SECRET');
    if (Buffer.byteLength(this.secret) < 32)
      throw new Error('JWT_SECRET must be at least 32 bytes');
  }

  hash(password: string) {
    return argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
      hashLength: 32,
    });
  }

  async matches(password: string, stored: string) {
    if (!stored.startsWith('$argon2id$')) return false;
    return argon2.verify(stored, password);
  }

  async issue({ userId, sessionHash, expiresAt }: ActiveSession) {
    const now = Math.floor(Date.now() / 1000);
    const exp = Math.min(now + 900, Math.floor(expiresAt / 1000));
    if (exp <= now) throw new UnauthorizedException('권한이 없습니다.');
    const accessToken = await this.jwt.signAsync(
      { userId, sessionHash, type: 'access', iat: now, exp },
      {
        secret: this.secret,
        algorithm: 'HS256',
        issuer: 'member-platform',
        audience: 'member-platform',
        jwtid: randomUUID(),
      },
    );
    return { accessToken, accessTokenExpiresAt: new Date(exp * 1000) };
  }
  async verify(token: string) {
    const payload = await this.jwt.verifyAsync<{
      userId: number;
      sessionHash: string;
      type: string;
      exp: number;
    }>(token, {
      secret: this.secret,
      algorithms: ['HS256'],
      issuer: 'member-platform',
      audience: 'member-platform',
    });
    if (
      payload.type !== 'access' ||
      !Number.isSafeInteger(payload.exp) ||
      !Number.isSafeInteger(payload.userId) ||
      payload.userId < 1 ||
      payload.userId > 2147483647 ||
      typeof payload.sessionHash !== 'string' ||
      !/^[a-f0-9]{64}$/.test(payload.sessionHash)
    )
      throw new Error('Invalid token claims');
    return payload;
  }
}
