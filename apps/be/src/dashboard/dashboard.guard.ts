import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { IdentityService } from '../auth/identity.service';
import { UserRole, UserStatus } from '../user/user.entity';
import { DashboardRepository } from './dashboard.repository';

@Injectable()
export class DashboardGuard implements CanActivate {
  constructor(
    private readonly identity: IdentityService,
    private readonly repository: DashboardRepository,
  ) {}

  async canActivate(context: ExecutionContext) {
    const http = context.switchToHttp();
    const session = await this.identity.identity(
      http.getRequest<Request>().headers.authorization,
    );
    const actor = await this.repository.actor(session.userId);
    if (actor?.status !== UserStatus.ACTIVE)
      throw new UnauthorizedException('권한이 없습니다.');
    await this.identity.revalidate(session);
    if (actor.role !== UserRole.ADMIN)
      throw new ForbiddenException('권한이 없습니다.');
    http.getResponse<Response>().setHeader('Cache-Control', 'no-store');
    return true;
  }
}
