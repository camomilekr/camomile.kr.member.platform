import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { createTestDatabase } from './helpers/test-database';
import { User, UserRole, UserStatus } from '../src/user/user.entity';
import { seedTarget } from '../src/seed/seed-target';
import { fingerprint, runSeed } from '../src/seed/seed-runner';
import { seedLogin, seoulDay } from '../src/seed/seed-data';
import { DashboardRepository } from '../src/dashboard/dashboard.repository';
import { DashboardService } from '../src/dashboard/dashboard.service';

jest.setTimeout(180000);
const now = new Date('2026-12-17T04:30:00.000Z');
describe('Seed CLI isolated PostgreSQL (PGlite)', () => {
  let db: DataSource;
  let directory: string;
  let path: string;
  beforeAll(async () => {
    db = createTestDatabase();
    await db.initialize();
    await db.runMigrations();
    directory = await mkdtemp(join(tmpdir(), 'member-seed-'));
    path = join(directory, 'ownership.json');
  });
  afterAll(async () => {
    if (db?.isInitialized) await db.destroy();
    if (directory) await rm(directory, { recursive: true, force: true });
  });
  const run = (command: 'seed' | 'clear' | 'reset', count = 20) =>
    runSeed(db, command, count, path, 'isolated', now);

  it('creates 1000 with real Argon2id, preserves existing users and feeds all Dashboard queries', async () => {
    const preserved = await db.manager.save(
      User,
      [UserRole.ADMIN, UserRole.MEMBER].map((role, i) =>
        db.manager.create(User, {
          loginId: `existing-${i}@example.invalid`,
          password: 'existing-not-for-login',
          role,
          status: UserStatus.ACTIVE,
          name: '기존회원',
          phone: '00000000000',
          createdAt: now,
          updatedAt: now,
        }),
      ),
    );
    const result = await run('seed', 1000);
    expect(result).toMatchObject({
      requested: 1000,
      created: 1000,
      existingSeed: 0,
      ACTIVE: 800,
      CREATED: 150,
      PAUSED: 50,
    });
    expect(result.todayRegistrations).toBeGreaterThan(0);
    expect(result.yesterdayRegistrations).toBeGreaterThan(0);
    expect(result.todayLogins).toBeGreaterThan(0);
    const seeds = (await db.manager.find(User)).filter((r) =>
      r.loginId.endsWith('@member.invalid'),
    );
    expect(new Set(seeds.map((r) => r.loginId)).size).toBe(1000);
    expect(new Set(seeds.map((r) => r.password)).size).toBe(1000);
    for (const row of seeds) {
      expect(row.role).toBe(UserRole.MEMBER);
      expect(row.password).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
      expect(row.phone).toMatch(/^000\d{8}$/);
      expect(row.deletedAt).toBeNull();
      expect(seoulDay(row.createdAt) >= '2026-09-19').toBe(true);
      for (const date of [
        row.createdAt,
        row.updatedAt,
        row.passwordChangedAt,
        row.lastLoginAt,
      ].filter((x): x is Date => x !== null)) {
        expect(date.getTime()).toBeGreaterThanOrEqual(row.createdAt.getTime());
        expect(date.getTime()).toBeLessThanOrEqual(now.getTime());
      }
      if (row.status === UserStatus.CREATED) expect(row.lastLoginAt).toBeNull();
    }
    const dashboard = new DashboardService(new DashboardRepository(db));
    expect(await dashboard.summary(now)).toMatchObject({
      totalUsers: 1002,
      totalAdmins: 1,
      todayRegistrations: result.todayRegistrations + 2,
      todayLoginUsers: result.todayLogins,
    });
    expect(await dashboard.userStatus()).toMatchObject({
      total: 1002,
      items: expect.arrayContaining([
        { status: UserStatus.CREATED, count: 150 },
        { status: UserStatus.PAUSED, count: 50 },
        { status: UserStatus.ACTIVE, count: 802 },
      ]),
    });
    const periods = [];
    for (const days of [7, 14, 30, 90]) {
      const series = await dashboard.registrations(days, now);
      expect(series.items).toHaveLength(days);
      expect(series.total).toBeGreaterThan(2);
      periods.push({ days, total: series.total });
    }
    const series = await dashboard.registrations(90, now);
    expect(series.total).toBe(1002);
    expect(series.items.some((r) => r.count === 0)).toBe(true);
    expect((await dashboard.recentUsers(10)).items).toHaveLength(10);
    const logins = (await dashboard.recentLogins(10)).items;
    expect(new Set(logins.map((r) => r.lastLoginAt)).size).toBeGreaterThan(1);
    console.log(
      'Seed isolated distribution',
      JSON.stringify({
        ...result,
        periods,
        zeroDays: series.items.filter((r) => r.count === 0).length,
      }),
    );
    expect(await run('seed', 1000)).toMatchObject({
      created: 0,
      existingSeed: 1000,
      skipped: 1000,
    });
    expect(await run('seed', 500)).toMatchObject({
      requested: 500,
      created: 0,
      existingSeed: 1000,
      skipped: 500,
    });
    expect(await run('clear')).toMatchObject({ deleted: 1000, created: 0 });
    expect(
      await db.manager
        .createQueryBuilder(User, 'user')
        .addSelect('user.withdrawalReason')
        .orderBy('user.userId', 'ASC')
        .getMany(),
    ).toEqual(preserved);
    expect(await run('clear')).toMatchObject({ deleted: 0 });
    expect(await run('seed', 20)).toMatchObject({
      created: 20,
      ACTIVE: 16,
      CREATED: 3,
      PAUSED: 1,
    });
    const oldIds = (await db.manager.find(User)).map((r) => r.userId);
    expect(await run('reset', 40)).toMatchObject({
      created: 40,
      deleted: 20,
      ACTIVE: 32,
      CREATED: 6,
      PAUSED: 2,
    });
    const newSeeds = (await db.manager.find(User)).filter((r) =>
      r.loginId.endsWith('@member.invalid'),
    );
    expect(newSeeds.every((r) => !oldIds.includes(r.userId))).toBe(true);
    await run('clear');
    expect(
      await db.manager
        .createQueryBuilder(User, 'user')
        .addSelect('user.withdrawalReason')
        .orderBy('user.userId', 'ASC')
        .getMany(),
    ).toEqual(preserved);
  });

  it('refuses unowned, soft-deleted email collisions without altering any existing account', async () => {
    const row = await db.manager.save(
      User,
      db.manager.create(User, {
        loginId: seedLogin(0),
        password: 'unowned',
        name: '충돌회원',
        phone: '000',
        role: UserRole.MEMBER,
        status: UserStatus.CREATED,
      }),
    );
    await db.manager.softDelete(User, row.userId);
    const before = await db.manager.find(User, { withDeleted: true });
    const unownedPath = join(directory, 'unowned.json');
    await expect(
      runSeed(db, 'seed', 2, unownedPath, 'isolated', now),
    ).rejects.toThrow('충돌 1건');
    await runSeed(db, 'clear', 2, unownedPath, 'isolated', now);
    expect(await db.manager.find(User, { withDeleted: true })).toEqual(before);
    await db.manager.delete(User, row.userId);
  });

  it('fails closed for modified passwords, promoted admins and missing ownership; rollback journals remain usable', async () => {
    await run('seed', 2);
    const original = await db.manager.findOneByOrFail(User, {
      loginId: seedLogin(0),
    });
    await db.manager.update(User, original.userId, { role: UserRole.ADMIN });
    await expect(run('clear')).rejects.toThrow('소유 검증 실패');
    await expect(run('reset', 2)).rejects.toThrow('소유 검증 실패');
    expect(await db.manager.count(User)).toBe(4);
    await db.manager.update(User, original.userId, {
      role: UserRole.MEMBER,
      password: 'changed',
    });
    await expect(run('clear')).rejects.toThrow('소유 검증 실패');
    await db.manager.update(User, original.userId, {
      password: original.password,
    });
    const record = await readFile(path, 'utf8');
    await rm(path);
    await expect(run('seed', 2)).rejects.toThrow('충돌');
    expect(await run('clear')).toMatchObject({ deleted: 0 });
    await writeFile(path, record);
    // 생성 대상 기록 파일이 저장된 뒤 DB 추가를 일부러 실패시켜 중단 상황을 검사합니다.
    const insert = jest.spyOn(db.driver, 'preparePersistentValue');
    insert.mockImplementationOnce(() => {
      throw new Error('injected secret');
    });
    await expect(run('reset', 2)).rejects.toThrow('injected secret');
    insert.mockRestore();
    expect(await db.manager.count(User)).toBe(4);
    expect(await run('clear')).toMatchObject({ deleted: 2 });
  });

  it('migrates an explicitly selected legacy journal without weakening ownership and survives password rotation', async () => {
    const url = 'postgresql://user:old-password@example.invalid/demo';
    const legacy = fingerprint(url);
    const legacyPath = join(directory, legacy + '.json');
    await runSeed(db, 'seed', 3, legacyPath, legacy, now);
    const before = await readFile(legacyPath, 'utf8');
    const target = seedTarget({
      DB_CONNECTION_STRING: url.replace('old-password', 'new-password'),
      SEED_DB_HOST: 'example.invalid',
      SEED_DB_USER: 'user',
      SEED_DB_NAME: 'demo',
    });
    const migratedPath = join(directory, target + '.json');
    const original = await db.manager.findOneByOrFail(User, {
      loginId: seedLogin(0),
    });
    await db.manager.update(User, original.userId, { role: UserRole.ADMIN });
    await expect(
      runSeed(db, 'clear', 3, migratedPath, target, now, legacy),
    ).rejects.toThrow('소유 검증');
    await expect(readFile(migratedPath)).rejects.toMatchObject({
      code: 'ENOENT',
    });
    await db.manager.update(User, original.userId, {
      role: UserRole.MEMBER,
      password: 'changed',
    });
    await expect(
      runSeed(db, 'clear', 3, migratedPath, target, now, legacy),
    ).rejects.toThrow('소유 검증');
    await db.manager.update(User, original.userId, {
      password: original.password,
    });
    expect(await readFile(legacyPath, 'utf8')).toBe(before);
    await writeFile(legacyPath + '.lock', '');
    await expect(
      runSeed(db, 'clear', 3, migratedPath, target, now, legacy),
    ).rejects.toThrow('잠겨');
    await rm(legacyPath + '.lock');
    await expect(
      runSeed(db, 'clear', 3, migratedPath, target, now, '../invalid'),
    ).rejects.toThrow('이전 설정');
    await expect(
      runSeed(db, 'clear', 3, migratedPath, target, now, 'f'.repeat(64)),
    ).rejects.toThrow('찾을 수');
    await writeFile(legacyPath, before.replace(legacy, 'wrong-target'));
    await expect(
      runSeed(db, 'clear', 3, migratedPath, target, now, legacy),
    ).rejects.toThrow('소유 기록');
    await writeFile(legacyPath, before);
    expect(
      await runSeed(db, 'seed', 3, migratedPath, target, now, legacy),
    ).toMatchObject({ created: 0, existingSeed: 3, skipped: 3 });
    const migrated = JSON.parse(await readFile(migratedPath, 'utf8'));
    expect(migrated.target).toBe(target);
    expect(migrated.entries).toHaveLength(JSON.parse(before).entries.length);
    expect(migrated.entries).toEqual(
      expect.arrayContaining(JSON.parse(before).entries),
    );
    expect(await readFile(legacyPath, 'utf8')).toBe(before);
    await expect(
      runSeed(db, 'clear', 3, migratedPath, target, now, legacy),
    ).rejects.toThrow('이미');
    expect(
      await runSeed(db, 'clear', 3, migratedPath, target, now),
    ).toMatchObject({ deleted: 3 });
    expect(await db.manager.count(User)).toBe(2);
  });

  it('rejects corrupt/wrong-target records and simultaneous CLI processes', async () => {
    const record = await readFile(path, 'utf8');
    await writeFile(path, '{}');
    await expect(run('clear')).rejects.toThrow('소유 기록');
    await writeFile(path, record.replace('isolated', 'other'));
    await expect(run('clear')).rejects.toThrow('소유 기록');
    await writeFile(path, record);
    await writeFile(path + '.lock', '');
    await expect(run('clear')).rejects.toThrow('잠겨');
    await rm(path + '.lock');
  });
});
