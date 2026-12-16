import {
  Module,
  type MiddlewareConsumer,
  type NestModule,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpAdapterHost } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import { LoginFailureService } from './login-failure.service';
import { SessionRedisService } from './session-redis.service';
import { RateLimitService } from './rate-limit.service';
import { SessionService } from './session.service';
import { getSessionOptions } from './session.options';

@Module({
  providers: [
    SessionRedisService,
    SessionService,
    RateLimitService,
    LoginFailureService,
  ],
  exports: [
    SessionRedisService,
    SessionService,
    RateLimitService,
    LoginFailureService,
  ],
})
export class SessionModule implements NestModule {
  constructor(
    private readonly config: ConfigService,
    private readonly adapterHost: HttpAdapterHost,
  ) {}
  configure(consumer: MiddlewareConsumer) {
    const options = getSessionOptions(this.config);
    this.adapterHost.httpAdapter
      .getInstance()
      .set('trust proxy', options.trustProxyHops);
    consumer.apply(cookieParser(options.secret)).forRoutes('api/auth/{*path}');
  }
}
