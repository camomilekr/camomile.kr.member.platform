import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';

@Injectable()
export class AuthCryptoService {
  private readonly key: Buffer;
  private readonly secret: string;
  constructor(
    config: ConfigService,
    private readonly jwt: JwtService,
  ) {
    const key = config.getOrThrow<string>('ENCRYPTION_KEY');
    if (!/^[a-fA-F0-9]{64}$/.test(key))
      throw new Error('ENCRYPTION_KEY must be 64 hexadecimal characters');
    this.key = Buffer.from(key, 'hex');
    this.secret = config.getOrThrow<string>('JWT_SECRET');
    if (Buffer.byteLength(this.secret) < 32)
      throw new Error('JWT_SECRET must be at least 32 bytes');
  }
  encrypt(password: string): string {
    const iv = randomBytes(16);
    const cipher = createCipheriv('aes-256-cbc', this.key, iv);
    return (
      iv.toString('hex') +
      ':' +
      Buffer.concat([
        cipher.update(password.toLowerCase(), 'utf8'),
        cipher.final(),
      ]).toString('hex')
    );
  }
  matches(password: string, stored: string): boolean {
    const [iv, encrypted] = stored.split(':');
    const decipher = createDecipheriv(
      'aes-256-cbc',
      this.key,
      Buffer.from(iv, 'hex'),
    );
    const actual = Buffer.concat([
      decipher.update(Buffer.from(encrypted, 'hex')),
      decipher.final(),
    ]);
    const expected = Buffer.from(password.toLowerCase(), 'utf8');
    return (
      actual.length === expected.length && timingSafeEqual(actual, expected)
    );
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
