import { Injectable, UnauthorizedException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { User, UserStatus } from '../user/user.entity';
import { SessionService } from '../session/session.service';
import type { ActiveSession } from '../session/session-data';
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
    const session = await this.identity(authorization);
    const actor = await manager.findOneBy(User, { userId: session.userId });
    if (actor?.status !== UserStatus.ACTIVE)
      throw new UnauthorizedException('권한이 없습니다.');
    await this.revalidate(session);
    return actor;
  }
  revalidate({ userId, sessionHash }: ActiveSession) {
    // 회원 정보를 조회하는 동안 세션이 바뀌었을 수 있으므로 요청의 원래 세션을 다시 확인합니다.
    // 현재 세션으로 바꿔 검사하거나 새 로그인 세션을 지우면 안 됩니다.
    return this.sessions.requireActive(userId, sessionHash);
  }
}
