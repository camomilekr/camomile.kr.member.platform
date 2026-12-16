import { UserRole, UserStatus } from '../user/user.entity';
import { DashboardRepository } from './dashboard.repository';
import { DashboardService } from './dashboard.service';

describe('DashboardService', () => {
  const repository = {
    userStatus: jest.fn(),
    recentUsers: jest.fn(),
    recentLogins: jest.fn(),
    registrations: jest.fn(),
  };
  const service = new DashboardService(
    repository as unknown as DashboardRepository,
  );

  it('fills missing states in display order and converts counts', async () => {
    repository.userStatus.mockResolvedValue([
      { status: UserStatus.PAUSED, count: '2' },
      { status: UserStatus.CREATED, count: '1' },
    ]);
    expect(await service.userStatus()).toEqual({
      total: 3,
      items: [
        { status: 'CREATED', count: 1 },
        { status: 'ACTIVE', count: 0 },
        { status: 'PAUSED', count: 2 },
      ],
    });
  });

  it('uses the requested window and sums numeric counts', async () => {
    const now = new Date('2026-12-31T15:00:00Z');
    const items = Array.from({ length: 7 }, (_, i) => ({
      date: i === 6 ? '2027-01-01' : `2026-12-${26 + i}`,
      count: i,
    }));
    repository.registrations.mockResolvedValue(
      items.map(({ date, count }) => ({ date, count: String(count) })),
    );
    expect(await service.registrations(7, now)).toEqual({
      days: 7,
      startDate: '2026-12-26',
      endDate: '2027-01-01',
      total: 21,
      items,
    });
    expect(repository.registrations).toHaveBeenCalledWith(now, 7);
  });

  it('maps only the allowed member fields even when extra columns are present', async () => {
    const member = {
      userId: 1,
      name: '회원',
      loginId: 'member@example.org',
      role: UserRole.MEMBER,
      status: UserStatus.ACTIVE,
    };
    const createdAt = new Date('2026-01-01T00:00:00Z');
    const lastLoginAt = new Date('2026-12-16T11:00:00Z');
    const row = {
      ...member,
      createdAt,
      lastLoginAt,
      phone: '123',
      password: 'hidden',
    };
    repository.recentUsers.mockResolvedValue([row]);
    repository.recentLogins.mockResolvedValue([row]);
    expect(await service.recentUsers(1)).toEqual({
      items: [{ ...member, createdAt: createdAt.toISOString() }],
    });
    expect(await service.recentLogins(1)).toEqual({
      items: [{ ...member, lastLoginAt: lastLoginAt.toISOString() }],
    });
  });
});
