import {
  Module,
  RequestMethod,
  ServiceUnavailableException,
  type MiddlewareConsumer,
  type NestModule,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpAdapterHost } from '@nestjs/core';
import session from 'express-session';
import type { NextFunction, Request, Response } from 'express';
import { SessionRedisService } from './session-redis.service';
import { SessionService } from './session.service';
import { SessionAuthGuard } from './session-auth.guard';
import { getSessionOptions, SESSION_COOKIE_NAME } from './session.options';

@Module({
  providers: [SessionRedisService, SessionService, SessionAuthGuard],
  exports: [SessionService, SessionAuthGuard],
})
export class SessionModule implements NestModule {
  constructor(
    private readonly config: ConfigService,
    private readonly redis: SessionRedisService,
    private readonly adapterHost: HttpAdapterHost,
  ) {}

  configure(consumer: MiddlewareConsumer) {
    const options = getSessionOptions(this.config);
    this.adapterHost.httpAdapter
      .getInstance()
      .set('trust proxy', options.trustProxyHops);
    const middleware = session({
      store: this.redis.store,
      secret: options.secret,
      name: SESSION_COOKIE_NAME,
      resave: false,
      saveUninitialized: false,
      rolling: false,
      cookie: {
        path: '/',
        httpOnly: true,
        secure: options.secure,
        sameSite: 'lax',
      },
    });
    consumer
      .apply((req: Request, res: Response, next: NextFunction) => {
        middleware(req, res, (error: unknown) =>
          next(
            error
              ? new ServiceUnavailableException(
                  'Session storage is unavailable',
                )
              : undefined,
          ),
        );
      })
      .exclude({ path: 'health/{*path}', method: RequestMethod.ALL })
      .forRoutes('{*path}');
  }
}
