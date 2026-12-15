import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { createDatabaseOptions } from './database.options';

@Module({
  imports: [
    // TypeORM awaits DataSource.destroy() in onApplicationShutdown, after HTTP drain.
    // Closing it in onModuleDestroy would interrupt active requests using the DB.
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: createDatabaseOptions,
    }),
  ],
})
export class DatabaseModule {}
