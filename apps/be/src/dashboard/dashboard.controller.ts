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
    description:
      '전체 회원 수와 관리자 수, 오늘·어제·이번 달 가입자 수, 오늘 로그인한 회원 수를 확인합니다.',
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
    description:
      '인증 대기(CREATED), 활성(ACTIVE), 정지(PAUSED) 회원이 각각 몇 명인지 확인합니다. 회원이 없는 상태도 count: 0으로 표시됩니다.',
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
      '선택한 기간의 날짜별 가입자 수를 조회합니다. days가 7이면 오늘을 포함한 최근 7일을 보여줍니다. 가입자가 없는 날짜도 count: 0으로 포함됩니다.',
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
      '최근에 가입한 회원부터 보여줍니다. 가입 시각이 같으면 회원 번호가 큰 회원이 먼저 나옵니다. 조회 결과가 없으면 items는 빈 배열입니다.',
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
      '로그인 기록이 있는 회원을 마지막 로그인 시각이 최근인 순서로 보여줍니다. 회원마다 한 번씩만 나오며 로그인 시각이 같으면 회원 번호가 큰 회원이 먼저 나옵니다. 조회 결과가 없으면 items는 빈 배열입니다.',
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
