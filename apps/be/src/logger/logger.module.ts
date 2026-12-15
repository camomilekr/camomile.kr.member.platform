import {
  type MiddlewareConsumer,
  Module,
  type NestModule,
  RequestMethod,
} from '@nestjs/common';
import { LoggerModule as PinoLoggerModule, type Params } from 'nestjs-pino';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { loggerOptions } from './logger.config';
import { ResponseBodyMiddleware } from './response-body.middleware';
import { createConsoleLogStream } from './console-log.stream';

@Module({
  imports: [
    PinoLoggerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService): Params => ({
        pinoHttp: [
          {
            ...loggerOptions,
            level: config.get<string>('LOG_LEVEL', 'info'),
          },
          createConsoleLogStream(),
        ],
      }),
    }),
  ],
  exports: [PinoLoggerModule],
})
export class LoggerModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(ResponseBodyMiddleware)
      .forRoutes({ path: '{*path}', method: RequestMethod.ALL });
  }
}
