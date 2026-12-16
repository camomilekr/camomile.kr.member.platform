import { HttpException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomUUID } from 'node:crypto';
import { SessionRedisService } from './session-redis.service';
import { getSessionOptions } from './session.options';
import type { Action, RatePolicy } from '../config/rate-policy';

export class RateLimitException extends HttpException {
  constructor(readonly retryAfter: number) {
    super('요청 횟수를 초과했습니다. 잠시 후 다시 시도해 주세요.', 429);
  }
}

@Injectable()
export class RateLimitService {
  private readonly rules: RatePolicy;
  private readonly secret: string;
  constructor(
    config: ConfigService,
    private readonly redis: SessionRedisService,
  ) {
    this.secret = getSessionOptions(config).secret;
    this.rules = config.getOrThrow<RatePolicy>('ratePolicy');
  }

  async consume(
    action: Exclude<Action, 'FAILURE' | 'VERIFICATION_FAILURE'>,
    identity: string | number | undefined,
  ) {
    await this.take(action, identity, '');
  }

  reserveLogin(loginId: string) {
    return this.reserve('FAILURE', loginId);
  }
  reserveVerification(identity: string) {
    return this.reserve('VERIFICATION_FAILURE', identity);
  }
  private async reserve(
    action: 'FAILURE' | 'VERIFICATION_FAILURE',
    identity: string,
  ) {
    const ticket = randomUUID();
    const key = await this.take(action, identity, ticket);
    return () => this.redis.release(key, ticket);
  }

  private async take(
    action: Action,
    identity: string | number | undefined,
    ticket: string,
  ) {
    const digest = createHmac('sha256', this.secret)
      .update('rate:' + action + ':' + (identity ?? 'unknown'))
      .digest('hex');
    const key = action + ':' + digest;
    const { limit, seconds } = this.rules[action];
    const wait = await this.redis.consume(key, limit, seconds, ticket);
    if (wait > 0) throw new RateLimitException(Math.ceil(wait / 1000));
    return key;
  }
}
