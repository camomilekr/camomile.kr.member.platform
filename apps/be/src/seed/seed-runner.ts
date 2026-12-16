import { createHash } from 'node:crypto';
import { mkdir, open, readFile, rename, unlink } from 'node:fs/promises';
import { dirname } from 'node:path';
import { DataSource, In } from 'typeorm';
import { User, UserRole, UserStatus } from '../user/user.entity';
import {
  generateSeedData,
  seedLogin,
  seedPasswords,
  seoulDay,
} from './seed-data';

export const fingerprint = (value: string) =>
  createHash('sha256').update(value).digest('hex');
interface Ownership {
  loginId: string;
  createdAt: string;
  passwordFingerprint: string;
}
interface Journal {
  version: 1;
  target: string;
  entries: Ownership[];
}
const ownership = (row: Omit<User, 'userId'>): Ownership => ({
  loginId: row.loginId,
  createdAt: row.createdAt.toISOString(),
  passwordFingerprint: fingerprint(row.password),
});
function owned(row: User, entries: Ownership[]) {
  const value = ownership(row);
  return (
    row.role === UserRole.MEMBER &&
    entries.some(
      (e) =>
        e.loginId === value.loginId &&
        e.createdAt === value.createdAt &&
        e.passwordFingerprint === value.passwordFingerprint,
    )
  );
}
async function loadJournal(path: string, target: string): Promise<Journal> {
  let data: string;
  try {
    data = await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT')
      return { version: 1, target, entries: [] };
    throw new Error('Seed 소유 기록을 읽을 수 없습니다.', { cause: error });
  }
  try {
    const journal = JSON.parse(data) as Journal;
    if (
      journal.version !== 1 ||
      journal.target !== target ||
      !Array.isArray(journal.entries) ||
      journal.entries.some(
        (e) =>
          !/^seed-user-\d{5}@member\.invalid$/.test(e.loginId) ||
          !/^\d{4}-\d\d-\d\dT.*Z$/.test(e.createdAt) ||
          !/^[a-f0-9]{64}$/.test(e.passwordFingerprint),
      )
    )
      throw new Error();
    return journal;
  } catch {
    throw new Error('Seed 소유 기록이 손상되었거나 대상 DB가 다릅니다.');
  }
}
async function persist(path: string, journal: Journal) {
  // Write-ahead ownership: a rollback leaves harmless absent entries. Both old
  // and new fingerprints remain valid if the process dies during reset/commit.
  const temp = path + '.tmp';
  const file = await open(temp, 'w', 0o600);
  try {
    await file.writeFile(JSON.stringify(journal));
    await file.sync();
  } finally {
    await file.close();
  }
  await rename(temp, path);
  const directory = await open(dirname(path), 'r');
  try {
    await directory.sync();
  } finally {
    await directory.close();
  }
}

export async function runSeed(
  db: DataSource,
  command: 'seed' | 'clear' | 'reset',
  count: number,
  journalPath: string,
  target: string,
  now = new Date(),
) {
  const started = performance.now();
  await mkdir(dirname(journalPath), { recursive: true, mode: 0o700 });
  let lock;
  try {
    lock = await open(journalPath + '.lock', 'wx', 0o600);
  } catch {
    throw new Error(
      'Seed 소유 기록이 잠겨 있습니다. 실행 중인 Seed CLI를 확인해주세요.',
    );
  }
  try {
    const journal = await loadJournal(journalPath, target);
    // Hash before opening the transaction. Only missing slots need hashing.
    const snapshot = journal.entries.length
      ? await db.manager.find(User, {
          where: {
            loginId: In([...new Set(journal.entries.map((e) => e.loginId))]),
          },
          withDeleted: true,
        })
      : [];
    const planned =
      command === 'clear'
        ? []
        : generateSeedData(count, now).filter(
            (row) =>
              command === 'reset' ||
              !snapshot.some((e) => e.loginId === row.loginId),
          );
    const rows = await seedPasswords(planned);
    const result = await db.transaction(async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock(1797600000)');
      // Lock exact candidates, including soft-deleted rows. Never use LIKE.
      const emails = [
        ...new Set([
          ...journal.entries.map((e) => e.loginId),
          ...Array.from({ length: command === 'clear' ? 0 : count }, (_, i) =>
            seedLogin(i),
          ),
        ]),
      ];
      const existing = emails.length
        ? await manager
            .createQueryBuilder(User, 'u')
            .withDeleted()
            .where('u.loginId IN (:...emails)', { emails })
            .setLock('pessimistic_write')
            .getMany()
        : [];
      const claimed = existing.filter((row) =>
        journal.entries.some((e) => e.loginId === row.loginId),
      );
      if (claimed.some((row) => !owned(row, journal.entries)))
        throw new Error(
          'Seed 소유 검증 실패: 변경된 회원 또는 ADMIN을 보존하고 전체 작업을 취소했습니다.',
        );
      const collisions = existing.filter((row) => !claimed.includes(row));
      if (collisions.length)
        throw new Error(
          `Seed 이메일 충돌 ${collisions.length}건: 기존 계정을 보존하고 전체 작업을 취소했습니다.`,
        );
      if (
        command === 'seed' &&
        rows.some((row) => existing.some((e) => e.loginId === row.loginId))
      )
        throw new Error(
          '동시 실행으로 대상이 변경되었습니다. 다시 실행해주세요.',
        );
      // Never delete a promoted ADMIN or an unproven row, even on reset.
      if (command !== 'seed' && claimed.length)
        await manager.delete(
          User,
          claimed.map((row) => row.userId),
        );
      const insert =
        command === 'seed'
          ? rows.filter(
              (row) => !existing.some((e) => e.loginId === row.loginId),
            )
          : rows;
      await persist(journalPath, {
        version: 1,
        target,
        entries: [...claimed.map(ownership), ...insert.map(ownership)],
      });
      for (let i = 0; i < insert.length; i += 200)
        await manager.insert(User, insert.slice(i, i + 200));
      const finalRows =
        command === 'clear'
          ? []
          : [...(command === 'seed' ? claimed : []), ...insert];
      const today = seoulDay(now);
      const yesterday = seoulDay(new Date(now.getTime() - 86400000));
      return {
        command,
        requested: command === 'clear' ? 0 : count,
        created: insert.length,
        existingSeed: claimed.length,
        skipped: command === 'seed' ? claimed.length : 0,
        deleted: command === 'seed' ? 0 : claimed.length,
        ACTIVE: finalRows.filter(
          (r) => !r.deletedAt && r.status === UserStatus.ACTIVE,
        ).length,
        CREATED: finalRows.filter(
          (r) => !r.deletedAt && r.status === UserStatus.CREATED,
        ).length,
        PAUSED: finalRows.filter(
          (r) => !r.deletedAt && r.status === UserStatus.PAUSED,
        ).length,
        todayRegistrations: finalRows.filter(
          (r) => !r.deletedAt && seoulDay(r.createdAt) === today,
        ).length,
        yesterdayRegistrations: finalRows.filter(
          (r) => !r.deletedAt && seoulDay(r.createdAt) === yesterday,
        ).length,
        todayLogins: finalRows.filter(
          (r) =>
            !r.deletedAt && r.lastLoginAt && seoulDay(r.lastLoginAt) === today,
        ).length,
        elapsedMs: Math.round(performance.now() - started),
      };
    });
    return { ...result, elapsedMs: Math.round(performance.now() - started) };
  } finally {
    await lock.close();
    await unlink(journalPath + '.lock');
  }
}
