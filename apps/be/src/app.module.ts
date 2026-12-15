import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { LoggerModule } from './logger/logger.module';
import { HealthModule } from './health/health.module';
import { DatabaseModule } from './database/database.module';
import { SessionModule } from './session/session.module';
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
    HealthModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
