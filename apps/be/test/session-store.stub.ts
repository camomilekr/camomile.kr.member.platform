import type { ActiveSession } from '../src/session/session-data';

// E2E override only. No in-memory fallback in the application.
export function createSessionStoreStub() {
  const records = new Map<number, ActiveSession>();
  return {
    reset: () => records.clear(),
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
