import { configureSwagger } from './config/swagger';
import { configureCors } from './config/browser-policy';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import { Logger, LoggerErrorInterceptor } from 'nestjs-pino';
import { AppModule } from './app.module';
import type { EnvironmentVariables } from './config/environment';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
    // Let active HTTP requests finish before TypeORM closes its connection pool.
    forceCloseConnections: false,
  });
  app.disable('x-powered-by');
  configureCors(app);
  configureSwagger(app);
  app.useLogger(app.get(Logger));
  app.useGlobalInterceptors(new LoggerErrorInterceptor());
  const config =
    app.get<ConfigService<EnvironmentVariables, true>>(ConfigService);
  app.enableShutdownHooks(['SIGINT', 'SIGTERM']);
  await app.listen(config.get('PORT', { infer: true }));
}
void bootstrap();
