import { createHash } from 'node:crypto';
import { mkdir, open, readFile, rename, unlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';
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
async function loadJournal(
  path: string,
  target: string,
): Promise<Journal | undefined> {
  let data: string;
  try {
    data = await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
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
  // DB에 저장하기 전에 이 도구가 만들 데이터의 식별값을 파일에 기록합니다. 저장이 취소되면 파일에만 기록이 남아도 안전합니다.
  // 초기화나 커밋 도중 종료되어도 기존 값과 새 값으로 이 도구가 만든 행인지 확인할 수 있게 합니다.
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
  legacyTarget?: string,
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
  let legacyLock;
  let legacyPath: string | undefined;
  try {
    let journal = await loadJournal(journalPath, target);
    if (legacyTarget !== undefined) {
      if (
        !/^[a-f0-9]{64}$/.test(legacyTarget) ||
        legacyTarget === target ||
        journal
      )
        throw new Error(
          'Seed 이전 설정이 잘못되었거나 새 소유 기록이 이미 있습니다.',
        );
      legacyPath = join(dirname(journalPath), legacyTarget + '.json');
      try {
        legacyLock = await open(legacyPath + '.lock', 'wx', 0o600);
      } catch {
        throw new Error('Seed 이전 소유 기록이 잠겨 있습니다.');
      }
      const legacy = await loadJournal(legacyPath, legacyTarget);
      if (!legacy) throw new Error('Seed 이전 소유 기록을 찾을 수 없습니다.');
      journal = { ...legacy, target };
    }
    const record = journal ?? { version: 1, target, entries: [] };
    // DB 트랜잭션을 열기 전에 새로 추가할 회원의 비밀번호만 해시로 만듭니다.
    const snapshot = record.entries.length
      ? await db.manager.find(User, {
          where: {
            loginId: In([...new Set(record.entries.map((e) => e.loginId))]),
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
      // 탈퇴 행까지 포함해 정확히 일치하는 대상만 잠급니다. 다른 회원이 섞이지 않도록 LIKE 검색은 사용하지 않습니다.
      const requested = new Set(
        Array.from({ length: command === 'clear' ? 0 : count }, (_, i) =>
          seedLogin(i),
        ),
      );
      const emails = [
        ...new Set([...record.entries.map((e) => e.loginId), ...requested]),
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
        record.entries.some((e) => e.loginId === row.loginId),
      );
      if (claimed.some((row) => !owned(row, record.entries)))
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
      // 초기화를 요청해도 관리자로 변경된 회원이나 이 도구가 만들었다고 확인할 수 없는 행은 삭제하지 않습니다.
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
        skipped:
          command === 'seed'
            ? claimed.filter((row) => requested.has(row.loginId)).length
            : 0,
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
    if (legacyLock) {
      await legacyLock.close();
      await unlink(legacyPath + '.lock');
    }
    await lock.close();
    await unlink(journalPath + '.lock');
  }
}
