import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { createDatabaseOptions } from './database.options';

@Module({
  imports: [
    // TypeORM은 HTTP 요청 처리가 끝난 뒤 onApplicationShutdown에서 DataSource.destroy() 완료를 기다립니다.
    // 그보다 이른 onModuleDestroy에서 닫으면 처리 중인 요청이 DB를 사용할 수 없게 됩니다.
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: createDatabaseOptions,
    }),
  ],
})
export class DatabaseModule {}
