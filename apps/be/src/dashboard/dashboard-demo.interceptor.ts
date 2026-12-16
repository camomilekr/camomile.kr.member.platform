import {
  BadRequestException,
  CallHandler,
  ExecutionContext,
  Injectable,
  InternalServerErrorException,
  NestInterceptor,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { setTimeout } from 'node:timers/promises';
import type { EnvironmentVariables } from '../config/environment';

@Injectable()
export class DashboardDemoInterceptor implements NestInterceptor {
  constructor(
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler) {
    const request = context.switchToHttp().getRequest<Request>();
    if (
      request.method !== 'GET' ||
      !this.config.get('DEMO_MODE_ENABLED', { infer: true })
    )
      return next.handle();

    const mode = request.get('X-Demo-Mode');
    const rawDelay = request.get('X-Demo-Delay') ?? '2000';
    const delay = Number(rawDelay);
    if (!/^\d+$/.test(rawDelay) || delay < 100 || delay > 10000)
      throw new BadRequestException();

    if (mode === undefined) return next.handle();
    if (mode === 'error') throw new InternalServerErrorException();
    if (mode !== 'delay' && mode !== 'delay-error')
      throw new BadRequestException();

    await setTimeout(delay);
    if (mode === 'delay-error') throw new InternalServerErrorException();
    return next.handle();
  }
}
