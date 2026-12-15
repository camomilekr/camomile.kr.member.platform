import { MemoryStore } from 'express-session';

// Explicit test override only. Production always uses Redis, with no memory fallback.
export function createSessionStoreStub() {
  return { store: new MemoryStore() };
}
