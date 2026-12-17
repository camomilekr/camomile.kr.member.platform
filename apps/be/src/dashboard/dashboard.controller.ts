import { ApiEndpoint } from '../common/swagger/api';
import { DaysQuery, RecentLimit } from './dashboard.swagger';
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

  @ApiEndpoint({
    tag: 'dashboard',
    summary: '회원 요약 통계',
    description: '오늘·어제·이번 달 가입과 오늘 로그인한 회원을 집계합니다.',
    data: 'DashboardSummary',
    security: 'bearer',
  })
  @Get('summary')
  async summary(@Query() query: Record<string, unknown>) {
    validateQuery(query);
    return this.ok(await this.dashboard.summary());
  }
  @ApiEndpoint({
    tag: 'dashboard',
    summary: '회원 상태 분포',
    description: '해당 회원이 없는 상태도 0으로 반환합니다.',
    data: 'StatusDistribution',
    security: 'bearer',
  })
  @Get('user-status')
  async userStatus(@Query() query: Record<string, unknown>) {
    validateQuery(query);
    return this.ok(await this.dashboard.userStatus());
  }
  @ApiEndpoint({
    tag: 'dashboard',
    summary: '일별 가입 추이',
    description:
      '오늘부터 days−1일 전까지 양 끝을 포함하며 가입자가 없는 날짜는 count가 0입니다.',
    data: 'Registrations',
    security: 'bearer',
  })
  @DaysQuery()
  @Get('registrations')
  async registrations(@Query() query: Record<string, unknown>) {
    return this.ok(await this.dashboard.registrations(daysOf(query)));
  }
  @ApiEndpoint({
    tag: 'dashboard',
    summary: '최근 가입 회원',
    description:
      '가입 시각 내림차순입니다. 동률은 회원 번호 내림차순이며 결과가 없으면 items는 빈 배열입니다.',
    data: 'RecentUsers',
    security: 'bearer',
  })
  @RecentLimit()
  @Get('recent-users')
  async recentUsers(@Query() query: Record<string, unknown>) {
    return this.ok(await this.dashboard.recentUsers(limitOf(query)));
  }
  @ApiEndpoint({
    tag: 'dashboard',
    summary: '최근 로그인 회원',
    description:
      '로그인 기록이 있는 회원별 마지막 시각 내림차순입니다. 동률은 회원 번호 내림차순이며 결과가 없으면 items는 빈 배열입니다.',
    data: 'RecentLogins',
    security: 'bearer',
  })
  @RecentLimit()
  @Get('recent-logins')
  async recentLogins(@Query() query: Record<string, unknown>) {
    return this.ok(await this.dashboard.recentLogins(limitOf(query)));
  }
  private ok(data: unknown) {
    return { status: 200, data, error: null };
  }
}
