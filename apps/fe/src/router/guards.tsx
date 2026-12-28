import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router';
import { useSession } from '@/hooks/useSession';
import { RequestError } from '@/pages/users/RequestError';
import { getSafeRedirect, withRedirect } from './redirect';

export function AuthenticatedGuard() {
  const { state, endSession } = useSession();
  const location = useLocation();
  if (state.status === 'checking') return <CheckingSession />;
  if (state.status === 'error') return <RequestError error={state.error} />;
  if (state.status === 'anonymous')
    return (
      <Navigate
        replace
        to={withRedirect(
          '/login',
          location.pathname + location.search + location.hash,
        )}
      />
    );
  return (
    <Outlet
      context={{
        accessToken: state.accessToken,
        actor: state.member,
        endSession,
      }}
    />
  );
}

export function AnonymousGuard() {
  const { state } = useSession();
  const [params] = useSearchParams();
  if (state.status === 'checking') return <CheckingSession />;
  if (state.status === 'error') return <RequestError error={state.error} />;
  if (state.status === 'authenticated')
    return <Navigate replace to={getSafeRedirect(params.get('redirect'))} />;
  return <Outlet />;
}

function CheckingSession() {
  return (
    <p className="py-24 text-center" role="status">
      로그인 정보를 확인하고 있습니다.
    </p>
  );
}
