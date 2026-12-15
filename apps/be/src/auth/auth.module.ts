import { SessionModule } from '../session/session.module';
import { Module } from '@nestjs/common';
import { IdentityModule } from './identity.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

@Module({
  imports: [IdentityModule, SessionModule],
  controllers: [AuthController],
  providers: [AuthService],
})
export class AuthModule {}
