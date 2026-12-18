import type { LoginPolicy } from '../src/session/session-redis.service';
import type { ActiveSession } from '../src/session/session-data';

// E2E 테스트에서만 Redis 대신 사용합니다. 실제 앱은 Redis 장애 시 메모리 저장소로 전환하지 않습니다.
export function createSessionStoreStub() {
  const records = new Map<number, ActiveSession>();
  const failures = new Map<number, number>();
  const windows = new Map<string, { expires: number; slots: Set<string> }>();
  return {
    failures,
    async loginFailures(
      userId: number,
      limit: number,
      action: 'check' | 'mismatch' | 'success',
    ) {
      const count = failures.get(userId) ?? 0;
      if (count >= limit || action === 'check') return count;
      if (action === 'success') {
        failures.delete(userId);
        return 0;
      }
      failures.set(userId, count + 1);
      return count + 1;
    },
    async clearLoginFailures(userId: number) {
      failures.delete(userId);
    },
    countReservations(prefix: string) {
      let count = 0;
      for (const [key, window] of windows)
        if (key.startsWith(prefix) && window.expires > Date.now())
          count += window.slots.size;
      return count;
    },
    resetRates: () => windows.clear(),
    reset: () => {
      records.clear();
      failures.clear();
      windows.clear();
    },
    async consume(key: string, limit: number, seconds: number, ticket: string) {
      const now = Date.now();
      let window = windows.get(key);
      if (!window || window.expires <= now) {
        window = { expires: now + seconds * 1000, slots: new Set() };
        windows.set(key, window);
      }
      if (window.slots.size >= limit) return window.expires - now;
      window.slots.add(ticket || String(window.slots.size));
      return 0;
    },
    async release(key: string, ticket: string) {
      const window = windows.get(key);
      if (window?.slots.delete(ticket) && window.slots.size === 0)
        windows.delete(key);
    },
    async read(userId: number) {
      return records.get(userId) ?? null;
    },
    async replace(
      session: ActiveSession,
      previousHash: string | null,
      policy?: LoginPolicy,
    ) {
      if (policy && (failures.get(session.userId) ?? 0) >= policy.limit)
        return 'locked';
      if ((records.get(session.userId)?.sessionHash ?? null) !== previousHash)
        return false;
      if (policy?.clearFailures) failures.delete(session.userId);
      records.set(session.userId, session);
      return true;
    },
    async revoke(userId: number, hash: string) {
      const current = records.get(userId);
      if (current && current.sessionHash !== hash) return false;
      records.delete(userId);
      return true;
    },
  };
}
