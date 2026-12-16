import { DataSource } from 'typeorm';
import { DashboardRepository } from '../src/dashboard/dashboard.repository';
import { DashboardService } from '../src/dashboard/dashboard.service';
import { createTestDatabase } from './helpers/test-database';

describe('Dashboard reads with PostgreSQL', () => {
  let db: DataSource;
  let service: DashboardService;
  const now = new Date('2026-12-31T15:00:00Z');

  beforeAll(async () => {
    db = await createTestDatabase().initialize();
    await db.runMigrations();
    await db.query("SET TIME ZONE 'America/New_York'");
    service = new DashboardService(new DashboardRepository(db));
  }, 30000);
  afterAll(async () => {
    if (db?.isInitialized) await db.destroy();
  });

  it('returns zeros and empty lists when there are no users', async () => {
    expect(await service.summary(now)).toEqual({
      totalUsers: 0,
      totalAdmins: 0,
      todayRegistrations: 0,
      yesterdayRegistrations: 0,
      monthlyRegistrations: 0,
      todayLoginUsers: 0,
    });
    expect(
      (await service.userStatus()).items.map((item) => item.count),
    ).toEqual([0, 0, 0]);
    expect(
      (await service.registrations(7, now)).items.map((item) => item.count),
    ).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(await service.recentUsers(20)).toEqual({ items: [] });
    expect(await service.recentLogins(20)).toEqual({ items: [] });
  });

  describe('Seoul midnight, month and year boundaries', () => {
    beforeAll(async () => {
      await db.query(`
        INSERT INTO users (login_id,name,phone,password,role,status,created_at,last_login_at,deleted_at)
        SELECT id || '@example.org', '회원', '123', 'unused', role::user_role, status::user_status,
               created::timestamptz, login::timestamptz, CASE WHEN removed THEN now() END
        FROM (VALUES
          (1,'MEMBER','CREATED','2026-12-25 14:59:59.999Z',NULL,false),
          (2,'ADMIN','ACTIVE','2026-12-25 15:00Z','2026-12-31 15:00Z',false),
          (3,'MEMBER','PAUSED','2026-12-30 15:00Z','2026-12-31 14:59:59.999Z',false),
          (4,'MEMBER','ACTIVE','2026-12-31 14:59:59.999Z','2026-12-31 15:00Z',false),
          (5,'MEMBER','CREATED','2026-12-31 15:00Z',NULL,false),
          (6,'ADMIN','PAUSED','2026-12-31 15:00Z','2027-01-01 14:59:59.999Z',false),
          (7,'ADMIN','ACTIVE','2027-01-01 14:59:59.999Z','2027-01-01 14:59:59.999Z',true),
          (8,'MEMBER','ACTIVE','2027-01-01 15:00Z','2027-01-01 15:00Z',false),
          (9,'MEMBER','ACTIVE','2027-01-31 15:00Z',NULL,false)
        ) AS fixtures(id,role,status,created,login,removed)
      `);
    });

    it('counts non-deleted users of both roles and all statuses within half-open windows', async () => {
      expect(await service.summary(now)).toEqual({
        totalUsers: 8,
        totalAdmins: 2,
        todayRegistrations: 2,
        yesterdayRegistrations: 2,
        monthlyRegistrations: 3,
        todayLoginUsers: 3,
      });
      expect(await service.userStatus()).toEqual({
        total: 8,
        items: [
          { status: 'CREATED', count: 2 },
          { status: 'ACTIVE', count: 4 },
          { status: 'PAUSED', count: 2 },
        ],
      });
    });
    it.each([7, 14, 30, 90])(
      'fills and orders exactly %i dates',
      async (days) => {
        const result = await service.registrations(days, now);
        const dates = Array.from({ length: days }, (_, i) =>
          new Date(Date.UTC(2027, 0, 2 - days + i)).toISOString().slice(0, 10),
        );
        expect(result.items.map((item) => item.date)).toEqual(dates);
        expect(result.startDate).toBe(dates[0]);
        expect(result.endDate).toBe('2027-01-01');
        expect(result.items.slice(-7).map((item) => item.count)).toEqual([
          1, 0, 0, 0, 0, 2, 2,
        ]);
        expect(result.total).toBe(days === 7 ? 5 : 6);
      },
    );
    it('orders by timestamp then id, omits missing logins and limits rows', async () => {
      const users = await service.recentUsers(20);
      const logins = await service.recentLogins(20);
      expect(users.items.map((u) => u.userId)).toEqual([
        9, 8, 6, 5, 4, 3, 2, 1,
      ]);
      expect(logins.items.map((u) => u.userId)).toEqual([8, 6, 4, 2, 3]);
      expect(users.items[2].createdAt).toBe(now.toISOString());
      expect(logins.items[2].lastLoginAt).toBe(now.toISOString());
      expect((await service.recentUsers(1)).items).toEqual(
        users.items.slice(0, 1),
      );
      expect((await service.recentLogins(1)).items).toEqual(
        logins.items.slice(0, 1),
      );
    });
  });
});
