import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { timingSafeEqual } from 'node:crypto';
import type { EnvironmentVariables } from '../config/environment';
import { RateLimitService } from '../session/rate-limit.service';

@Injectable()
export class OpsApiKeyGuard implements CanActivate {
  constructor(
    private readonly config: ConfigService<EnvironmentVariables>,
    private readonly rates: RateLimitService,
  ) {}

  async canActivate(context: ExecutionContext) {
    const { key } = this.config.getOrThrow('opsPolicy', { infer: true });
    if (!key) throw new NotFoundException();
    const request = context.switchToHttp().getRequest<Request>();
    await this.rates.consume('OPS', request.ip);
    const supplied = /^ApiKey ([a-f0-9]{64})$/i.exec(
      request.headers.authorization ?? '',
    )?.[1];
    if (!supplied || !timingSafeEqual(Buffer.from(key), Buffer.from(supplied)))
      throw new UnauthorizedException('권한이 없습니다.');
    return true;
  }
}
