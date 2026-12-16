import { VerificationModule } from '../verification/verification.module';
import { Module } from '@nestjs/common';
import { IdentityModule } from '../auth/identity.module';
import { UserController } from './user.controller';
import { UserService } from './user.service';

@Module({
  imports: [IdentityModule, VerificationModule],
  controllers: [UserController],
  providers: [UserService],
})
export class UserModule {}
