import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { UserDataModule } from '../user/user-data.module';
import { AuthCryptoService } from './auth-crypto.service';
import { IdentityService } from './identity.service';

@Module({
  imports: [JwtModule.register({}), UserDataModule],
  providers: [AuthCryptoService, IdentityService],
  exports: [AuthCryptoService, IdentityService, UserDataModule],
})
export class IdentityModule {}
