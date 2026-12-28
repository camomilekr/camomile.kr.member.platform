import { useContext } from 'react';
import { SessionContext } from '@/contexts/session';

export function useSession() {
  const session = useContext(SessionContext);
  if (!session) throw new Error('SessionProvider 안에서 사용해야 합니다.');
  return session;
}
