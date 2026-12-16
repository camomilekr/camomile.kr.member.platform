import type { ActiveSession } from '../src/session/session-data';

// E2E override only. No in-memory fallback in the application.
export function createSessionStoreStub() {
  const records = new Map<number, ActiveSession>();
  const windows = new Map<string, { expires: number; slots: Set<string> }>();
  return {
    resetRates: () => windows.clear(),
    reset: () => {
      records.clear();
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
    async replace(session: ActiveSession, previousHash: string | null) {
      if ((records.get(session.userId)?.sessionHash ?? null) !== previousHash)
        return false;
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
