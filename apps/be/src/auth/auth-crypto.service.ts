import { Injectable } from '@nestjs/common';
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

  issue(userId: number, type: 'access' | 'refresh') {
    return this.jwt.signAsync(
      { userId, type },
      {
        secret: this.secret,
        algorithm: 'HS256',
        issuer: 'member-platform',
        audience: 'member-platform',
        jwtid: randomUUID(),
        expiresIn: type === 'access' ? '1d' : '30d',
      },
    );
  }
  async verify(token: string, type: 'access' | 'refresh'): Promise<number> {
    const payload = await this.jwt.verifyAsync<{
      userId: number;
      type: string;
    }>(token, {
      secret: this.secret,
      algorithms: ['HS256'],
      issuer: 'member-platform',
      audience: 'member-platform',
    });
    if (
      payload.type !== type ||
      !Number.isInteger(payload.userId) ||
      payload.userId < 1
    )
      throw new Error('Invalid token claims');
    return payload.userId;
  }
  expiresAt(token: string): Date {
    return new Date(this.jwt.decode<{ exp: number }>(token).exp * 1000);
  }
}
