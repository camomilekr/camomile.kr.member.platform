import { Module } from '@nestjs/common';
import { IdentityModule } from '../auth/identity.module';
import { OpsApiKeyGuard } from './ops-api-key.guard';
import { OpsController } from './ops.controller';
import { OpsService } from './ops.service';

@Module({
  imports: [IdentityModule],
  controllers: [OpsController],
  providers: [OpsService, OpsApiKeyGuard],
})
export class OpsModule {}
