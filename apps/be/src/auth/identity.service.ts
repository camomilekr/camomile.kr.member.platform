import { Injectable, UnauthorizedException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { User } from '../user/user.entity';
import { UserRepository } from '../user/user.repository';
import { AuthCryptoService } from './auth-crypto.service';

@Injectable()
export class IdentityService {
  constructor(
    private readonly users: UserRepository,
    private readonly crypto: AuthCryptoService,
  ) {}
  async identity(authorization?: string) {
    const match = authorization?.match(/^Bearer ([^\s]+)$/i);
    if (!match) throw new UnauthorizedException('권한이 없습니다.');
    try {
      return {
        userId: await this.crypto.verify(match[1], 'access'),
        token: match[1],
      };
    } catch {
      throw new UnauthorizedException('권한이 없습니다.');
    }
  }
  async authenticate(manager: EntityManager, authorization?: string) {
    const identity = await this.identity(authorization);
    const actor = await this.users.findById(manager, identity.userId);
    if (!actor || actor.accessToken !== identity.token)
      throw new UnauthorizedException('권한이 없습니다.');
    return actor;
  }
  async rotateTokens(user: User, refresh: boolean) {
    user.accessToken = await this.crypto.issue(user.userId, 'access');
    if (!refresh && user.refreshToken) {
      try {
        if (
          (await this.crypto.verify(user.refreshToken, 'refresh')) ===
          user.userId
        )
          return;
      } catch {
        /* Expired or invalid refresh tokens must be replaced. */
      }
    }
    user.refreshToken = await this.crypto.issue(user.userId, 'refresh');
  }
}
