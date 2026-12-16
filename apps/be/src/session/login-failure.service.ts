import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DomainException } from '../common/api-response.filter';
import { SessionRedisService } from './session-redis.service';

export function passwordLocked(limit: number) {
  return new DomainException(
    'PASSWORD_LOCKED',
    `비밀번호를 ${limit}회 연속 잘못 입력하여 로그인이 제한되었습니다. 비밀번호를 재설정해 주세요.`,
    403,
  );
}

@Injectable()
export class LoginFailureService {
  readonly limit: number;
  constructor(
    config: ConfigService,
    private readonly redis: SessionRedisService,
  ) {
    this.limit = config.getOrThrow<number>('LOGIN_MAX_FAILED_ATTEMPTS');
  }

  // ACTIVE logins check and clear in the atomic session replacement instead.
  async check(
    userId: number,
    action: 'check' | 'mismatch' | 'success' = 'check',
  ) {
    const count = await this.redis.loginFailures(userId, this.limit, action);
    if (count >= this.limit) throw passwordLocked(this.limit);
  }

  async reset(userId: number) {
    await this.redis.clearLoginFailures(userId);
  }
}
