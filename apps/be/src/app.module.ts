import { OpsModule } from './ops/ops.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { APP_FILTER } from '@nestjs/core';
import { ApiResponseFilter } from './common/api-response.filter';
import { AuthModule } from './auth/auth.module';
import { UserModule } from './user/user.module';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { LoggerModule } from './logger/logger.module';
import { HealthModule } from './health/health.module';
import { DatabaseModule } from './database/database.module';
import { SessionModule } from './session/session.module';
import { MailModule } from './mail/mail.module';
import {
  getEnvironmentFilePath,
  validateEnvironment,
} from './config/environment';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: getEnvironmentFilePath(),
      validate: validateEnvironment,
    }),
    LoggerModule,
    DatabaseModule,
    SessionModule,
    MailModule,
    HealthModule,
    AuthModule,
    UserModule,
    OpsModule,
    DashboardModule,
  ],
  controllers: [AppController],
  providers: [AppService, { provide: APP_FILTER, useClass: ApiResponseFilter }],
})
export class AppModule {}
