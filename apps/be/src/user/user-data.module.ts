import { SessionModule } from '../session/session.module';
import { Module } from '@nestjs/common';
import { UserRepository } from './user.repository';

@Module({
  imports: [SessionModule],
  providers: [UserRepository],
  exports: [UserRepository],
})
export class UserDataModule {}
