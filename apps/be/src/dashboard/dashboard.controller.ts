import {
  Controller,
  Get,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { DashboardDemoInterceptor } from './dashboard-demo.interceptor';
import { DashboardGuard } from './dashboard.guard';
import { DashboardService } from './dashboard.service';
import { daysOf, limitOf, validateQuery } from './dto/dashboard-query.dto';

@Controller('api/dashboard')
@UseGuards(DashboardGuard)
@UseInterceptors(DashboardDemoInterceptor)
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get('summary')
  async summary(@Query() query: Record<string, unknown>) {
    validateQuery(query);
    return this.ok(await this.dashboard.summary());
  }
  @Get('user-status')
  async userStatus(@Query() query: Record<string, unknown>) {
    validateQuery(query);
    return this.ok(await this.dashboard.userStatus());
  }
  @Get('registrations')
  async registrations(@Query() query: Record<string, unknown>) {
    return this.ok(await this.dashboard.registrations(daysOf(query)));
  }
  @Get('recent-users')
  async recentUsers(@Query() query: Record<string, unknown>) {
    return this.ok(await this.dashboard.recentUsers(limitOf(query)));
  }
  @Get('recent-logins')
  async recentLogins(@Query() query: Record<string, unknown>) {
    return this.ok(await this.dashboard.recentLogins(limitOf(query)));
  }
  private ok(data: unknown) {
    return { status: 200, data, error: null };
  }
}
