import { UserCreationService } from './user-creation.service';
import { SessionModule } from '../session/session.module';
import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { UserDataModule } from '../user/user-data.module';
import { AuthCryptoService } from './auth-crypto.service';
import { IdentityService } from './identity.service';

@Module({
  imports: [SessionModule, JwtModule.register({}), UserDataModule],
  providers: [UserCreationService, AuthCryptoService, IdentityService],
  exports: [
    SessionModule,
    UserCreationService,
    AuthCryptoService,
    IdentityService,
    UserDataModule,
  ],
})
export class IdentityModule {}
