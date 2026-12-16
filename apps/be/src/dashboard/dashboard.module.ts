import { Module } from '@nestjs/common';
import { IdentityModule } from '../auth/identity.module';
import { DashboardGuard } from './dashboard.guard';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';
import { DashboardRepository } from './dashboard.repository';

@Module({
  imports: [IdentityModule],
  controllers: [DashboardController],
  providers: [DashboardGuard, DashboardService, DashboardRepository],
})
export class DashboardModule {}
