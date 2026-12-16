import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import type { BrowserPolicy } from '../config/browser-policy';

@Injectable()
export class CsrfGuard implements CanActivate {
  private readonly trusted: Set<string>;

  constructor(config: ConfigService) {
    const { app, cors } = config.getOrThrow<BrowserPolicy>('browserPolicy');
    this.trusted = new Set([app, ...cors]);
  }

  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<Request>();
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return true;
    const hasBody =
      req.headers['transfer-encoding'] !== undefined ||
      Number(req.headers['content-length'] ?? 0) > 0;
    if (
      !this.trusted.has(req.headers.origin ?? '') ||
      req.get('X-Requested-With') !== 'XMLHttpRequest' ||
      (hasBody && !req.is('application/json'))
    ) {
      throw new ForbiddenException(
        '요청 출처 또는 보안 헤더가 올바르지 않습니다.',
      );
    }
    return true;
  }
}
