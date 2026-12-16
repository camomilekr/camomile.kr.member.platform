import { Injectable, UnauthorizedException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { User, UserStatus } from '../user/user.entity';
import { SessionService } from '../session/session.service';
import { AuthCryptoService } from './auth-crypto.service';

@Injectable()
export class IdentityService {
  constructor(
    private readonly sessions: SessionService,
    private readonly crypto: AuthCryptoService,
  ) {}
  async identity(authorization?: string) {
    const match = authorization?.match(/^Bearer ([^\s]+)$/i);
    if (!match) throw new UnauthorizedException('권한이 없습니다.');
    const claims = await this.crypto.verify(match[1]).catch(() => {
      throw new UnauthorizedException('권한이 없습니다.');
    });
    return this.sessions.requireActive(claims.userId, claims.sessionHash);
  }
  async authenticate(manager: EntityManager, authorization?: string) {
    const { userId } = await this.identity(authorization);
    const actor = await manager.findOneBy(User, { userId });
    if (actor?.status !== UserStatus.ACTIVE)
      throw new UnauthorizedException('권한이 없습니다.');
    return actor;
  }
}
