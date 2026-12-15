import {
  type MiddlewareConsumer,
  Module,
  type NestModule,
  RequestMethod,
} from '@nestjs/common';
import { LoggerModule as PinoLoggerModule } from 'nestjs-pino';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { loggerOptions } from './logger.config';
import { ResponseBodyMiddleware } from './response-body.middleware';

@Module({
  imports: [
    PinoLoggerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        pinoHttp: {
          ...loggerOptions,
          level: config.get<string>('LOG_LEVEL', 'info'),
        },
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
