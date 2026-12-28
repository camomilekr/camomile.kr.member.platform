import { createContext } from 'react';
import type { AuthenticatedResponse, User } from '@/types/auth';

export type SessionState =
  | { status: 'checking' }
  | { status: 'anonymous' }
  | { status: 'authenticated'; accessToken: string; member: User }
  | { status: 'error'; error: Error };

export interface SessionContextValue {
  state: SessionState;
  authenticate: (result: AuthenticatedResponse) => void;
  endSession: () => void;
}

export const SessionContext = createContext<SessionContextValue | null>(null);
