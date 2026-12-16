import { Injectable } from '@nestjs/common';
import { UserStatus } from '../user/user.entity';
import { DashboardRepository } from './dashboard.repository';
import type {
  DashboardSummary,
  DashboardUserStatus,
  DashboardRegistrations,
  DashboardRecentUser,
  DashboardRecentLogin,
} from './dto/dashboard-response.dto';

@Injectable()
export class DashboardService {
  constructor(private readonly repository: DashboardRepository) {}

  async summary(now = new Date()): Promise<DashboardSummary> {
    const row = await this.repository.summary(now);
    return {
      totalUsers: Number(row.totalUsers),
      todayRegistrations: Number(row.todayRegistrations),
      yesterdayRegistrations: Number(row.yesterdayRegistrations),
      monthlyRegistrations: Number(row.monthlyRegistrations),
      todayLoginUsers: Number(row.todayLoginUsers),
      totalAdmins: Number(row.totalAdmins),
    };
  }

  async userStatus(): Promise<DashboardUserStatus> {
    const rows = await this.repository.userStatus();
    const items = [
      UserStatus.CREATED,
      UserStatus.ACTIVE,
      UserStatus.PAUSED,
    ].map((status) => ({
      status,
      count: Number(rows.find((row) => row.status === status)?.count ?? 0),
    }));
    return { total: items.reduce((sum, item) => sum + item.count, 0), items };
  }

  async registrations(
    days: number,
    now = new Date(),
  ): Promise<DashboardRegistrations> {
    const rows = await this.repository.registrations(now, days);
    const items = rows.map(({ date, count }) => ({
      date,
      count: Number(count),
    }));
    return {
      days,
      startDate: items[0].date,
      endDate: items[items.length - 1].date,
      total: items.reduce((sum, item) => sum + item.count, 0),
      items,
    };
  }

  async recentUsers(limit: number): Promise<{ items: DashboardRecentUser[] }> {
    const rows = await this.repository.recentUsers(limit);
    return {
      items: rows.map(({ userId, loginId, name, role, status, createdAt }) => ({
        userId,
        loginId,
        name,
        role,
        status,
        createdAt: createdAt.toISOString(),
      })),
    };
  }

  async recentLogins(
    limit: number,
  ): Promise<{ items: DashboardRecentLogin[] }> {
    const rows = await this.repository.recentLogins(limit);
    return {
      items: rows.map(
        ({ userId, loginId, name, role, status, lastLoginAt }) => ({
          userId,
          loginId,
          name,
          role,
          status,
          lastLoginAt: lastLoginAt.toISOString(),
        }),
      ),
    };
  }
}
