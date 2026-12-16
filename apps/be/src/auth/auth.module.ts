import { VerificationModule } from '../verification/verification.module';
import { Module } from '@nestjs/common';
import { IdentityModule } from './identity.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

@Module({
  imports: [IdentityModule, VerificationModule],
  controllers: [AuthController],
  providers: [AuthService],
})
export class AuthModule {}
