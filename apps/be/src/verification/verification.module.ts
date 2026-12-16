import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module';
import { SessionModule } from '../session/session.module';
import { UserDataModule } from '../user/user-data.module';
import { VerificationController } from './verification.controller';
import { VerificationRepository } from './verification.repository';
import { VerificationService } from './verification.service';

@Module({
  imports: [MailModule, SessionModule, UserDataModule],
  controllers: [VerificationController],
  providers: [VerificationService, VerificationRepository],
  exports: [VerificationService],
})
export class VerificationModule {}
