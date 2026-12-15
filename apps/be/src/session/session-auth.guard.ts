import {
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import { SessionService } from './session.service';

@Injectable()
export class SessionAuthGuard implements CanActivate {
  constructor(private readonly sessions: SessionService) {}

  canActivate(context: ExecutionContext): boolean {
    if (
      !this.sessions.getUserId(context.switchToHttp().getRequest<Request>())
    ) {
      throw new UnauthorizedException();
    }
    return true;
  }
}
