import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { refresh } from '@/api/auth/api';
import { useMeQuery } from '@/api/auth/query';
import { SessionContext, type SessionState } from '@/contexts/session';
import type { AuthenticatedResponse, Token } from '@/types/auth';
import { ApiError } from '@/types/error';

export function SessionProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [token, setToken] = useState<string>();
  const [failure, setFailure] = useState<Error>();
  const initial = useRef<Promise<Token> | null>(null);
  const me = useMeQuery(token ?? '');

  useEffect(() => {
    // StrictMode에서 Effect를 다시 실행해도 최초 갱신 요청은 공유합니다.
    initial.current ??= refresh();
    let active = true;
    initial.current.then(
      ({ accessToken }) => {
        if (!active) return;
        initial.current = null;
        setToken(accessToken);
      },
      (error: unknown) => {
        if (!active) return;
        if (error instanceof ApiError && error.status === 401) setToken('');
        else
          setFailure(
            error instanceof Error ? error : new Error('인증 확인 실패'),
          );
      },
    );
    return () => {
      active = false;
    };
  }, []);

  function authenticate(result: AuthenticatedResponse) {
    setFailure(undefined);
    setToken(result.accessToken);
  }

  function endSession() {
    initial.current = null;
    client.clear();
    setFailure(undefined);
    setToken('');
    navigate('/login', { replace: true });
  }

  let state: SessionState;
  if (failure) state = { status: 'error', error: failure };
  else if (
    token === '' ||
    (me.error instanceof ApiError && me.error.status === 401)
  )
    state = { status: 'anonymous' };
  else if (me.error) state = { status: 'error', error: me.error };
  else if (token && me.data)
    state = { status: 'authenticated', accessToken: token, member: me.data };
  else state = { status: 'checking' };

  return (
    <SessionContext.Provider value={{ state, authenticate, endSession }}>
      {children}
    </SessionContext.Provider>
  );
}
