import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { User, UserRole, UserStatus } from '../user/user.entity';
import type { DashboardSummary } from './dto/dashboard-response.dto';

@Injectable()
export class DashboardRepository {
  constructor(private readonly db: DataSource) {}

  actor(userId: number) {
    return this.db.manager.findOne(User, {
      where: { userId },
      select: { role: true, status: true },
    });
  }

  async summary(now: Date) {
    const [row] = await this.db.sql<Record<keyof DashboardSummary, string>[]>`
      WITH calendar AS (
        SELECT date_trunc('day', ${now}::timestamptz AT TIME ZONE 'Asia/Seoul') AS today
      ), bounds AS (
        SELECT (today - interval '1 day') AT TIME ZONE 'Asia/Seoul' AS yesterday,
               today AT TIME ZONE 'Asia/Seoul' AS start_day,
               (today + interval '1 day') AT TIME ZONE 'Asia/Seoul' AS tomorrow,
               date_trunc('month', today) AT TIME ZONE 'Asia/Seoul' AS start_month,
               (date_trunc('month', today) + interval '1 month') AT TIME ZONE 'Asia/Seoul' AS next_month
        FROM calendar
      )
      SELECT count(*) AS "totalUsers",
             count(*) FILTER (WHERE created_at >= start_day AND created_at < tomorrow) AS "todayRegistrations",
             count(*) FILTER (WHERE created_at >= yesterday AND created_at < start_day) AS "yesterdayRegistrations",
             count(*) FILTER (WHERE created_at >= start_month AND created_at < next_month) AS "monthlyRegistrations",
             count(*) FILTER (WHERE last_login_at >= start_day AND last_login_at < tomorrow) AS "todayLoginUsers",
             count(*) FILTER (WHERE role = ${UserRole.ADMIN}) AS "totalAdmins"
      FROM users CROSS JOIN bounds WHERE deleted_at IS NULL
    `;
    return row;
  }

  userStatus() {
    return this.db.sql<{ status: UserStatus; count: string }[]>`
      SELECT status, count(*) AS count FROM users WHERE deleted_at IS NULL GROUP BY status
    `;
  }

  registrations(now: Date, days: number) {
    return this.db.sql<{ date: string; count: string }[]>`
      WITH period AS (
        SELECT (${now}::timestamptz AT TIME ZONE 'Asia/Seoul')::date AS today, ${days}::int AS days
      ), counts AS (
        SELECT (created_at AT TIME ZONE 'Asia/Seoul')::date AS day, count(*) AS count
        FROM users CROSS JOIN period
        WHERE deleted_at IS NULL
          AND created_at >= (today - days + 1)::timestamp AT TIME ZONE 'Asia/Seoul'
          AND created_at < (today + 1)::timestamp AT TIME ZONE 'Asia/Seoul'
        GROUP BY 1
      )
      SELECT to_char(today - n, 'YYYY-MM-DD') AS date, coalesce(count, 0) AS count
      FROM period CROSS JOIN generate_series(0, days - 1) AS n
      LEFT JOIN counts ON day = today - n
      ORDER BY n DESC
    `;
  }

  recentUsers(limit: number) {
    return this.db.sql<
      Pick<
        User,
        'userId' | 'loginId' | 'name' | 'role' | 'status' | 'createdAt'
      >[]
    >`
      SELECT user_id AS "userId", login_id AS "loginId", name, role, status, created_at AS "createdAt"
      FROM users WHERE deleted_at IS NULL
      ORDER BY created_at DESC, user_id DESC LIMIT ${limit}
    `;
  }

  recentLogins(limit: number) {
    return this.db.sql<
      (Pick<User, 'userId' | 'loginId' | 'name' | 'role' | 'status'> & {
        lastLoginAt: Date;
      })[]
    >`
      SELECT user_id AS "userId", login_id AS "loginId", name, role, status, last_login_at AS "lastLoginAt"
      FROM users WHERE deleted_at IS NULL AND last_login_at IS NOT NULL
      ORDER BY last_login_at DESC, user_id DESC LIMIT ${limit}
    `;
  }
}
