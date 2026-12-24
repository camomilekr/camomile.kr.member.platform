import {
  QueryClient,
  QueryClientProvider,
  useQueryClient,
} from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  BrowserRouter,
  Link,
  Navigate,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router';
import { LayoutDashboard, LogOut, Flower2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { refresh } from '@/api/auth/api';
import { useLogoutMutation, useMeQuery } from '@/api/auth/query';
import { CamoButton } from '@/components/camo/button';
import { AuthPages } from '@/pages/auth/AuthPages';
import '@/pages/users/users.css';
import { CamoToaster } from '@/components/camo/sonner';
import { UserList } from '@/pages/users/UserList';
import { ChangePassword } from '@/pages/users/ChangePassword';
import { Withdraw } from '@/pages/users/Withdraw';
import { UserDetail } from '@/pages/users/UserDetail';
import { RequestError } from '@/pages/users/RequestError';
import { ApiError } from '@/types/error';
import type { Token } from '@/types/auth';

const Dashboard = lazy(() =>
  import('@/pages/dashboard/Dashboard').then((module) => ({
    default: module.Dashboard,
  })),
);

export default function App() {
  const [queryClient] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <div className="min-h-screen bg-[#fdfdfb] text-[#273d36]">
          <Session />
          <CamoToaster theme="light" />
        </div>
      </BrowserRouter>
    </QueryClientProvider>
  );
}

function Session() {
  const client = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const [destination, setDestination] = useState(() =>
    location.pathname === '/dashboard' ||
    location.pathname === '/users' ||
    location.pathname.startsWith('/users/')
      ? location.pathname + location.search
      : '/users',
  );
  const [token, setToken] = useState<string>();
  const [failure, setFailure] = useState<Error>();
  const initial = useRef<Promise<Token> | null>(null);
  const me = useMeQuery(token ?? '');
  const logout = useLogoutMutation();

  useEffect(() => {
    // StrictMode에서도 페이지 진입 시 갱신 요청은 한 번만 보냅니다.
    initial.current ??= refresh();
    let active = true;
    initial.current.then(
      ({ accessToken }) => {
        if (!active) return;
        initial.current = null;
        setToken(accessToken);
      },
      (error) => {
        if (!active) return;
        if (error instanceof ApiError && error.status === 401) setToken('');
        else setFailure(error);
      },
    );
    return () => {
      active = false;
    };
  }, []);

  function endSession() {
    client.clear();
    setDestination('/users');
    navigate('/login', { replace: true });
    setToken('');
  }

  if (failure) return <RequestError error={failure} />;
  if (me.error) return <RequestError error={me.error} />;
  if (token === '' || (me.data && location.pathname === '/account'))
    return (
      <AuthPages
        destination={destination}
        member={token ? (me.data ?? null) : null}
        setMember={(user) => {
          if (user) setToken(user.accessToken);
          else endSession();
        }}
      />
    );
  if (!token || !me.data)
    return (
      <p className="py-24 text-center" role="status">
        로그인 정보를 확인하고 있습니다.
      </p>
    );
  const session = { accessToken: token, actor: me.data, endSession };
  return (
    <div className="users-theme">
      <title>사용자 관리 · 카모마일</title>
      <header className="border-b bg-white">
        <div className="mx-auto flex h-[76px] max-w-6xl items-center gap-3 px-4 sm:px-8">
          <Link to="/" className="brand" aria-label="카모마일 홈">
            <Flower2 size={29} strokeWidth={1.5} />
            <span>
              camomile<span className="brand-dot">.</span>
            </span>
          </Link>
          <Link to="/account" className="ml-auto shrink-0 text-xs">
            내 계정
          </Link>
          <Link
            className="truncate text-sm font-medium hover:underline"
            to={`/users/${me.data.userId}`}
          >
            {me.data.name}
          </Link>
          <CamoButton
            variant="ghost"
            disabled={logout.isPending}
            aria-label="로그아웃"
            onClick={() =>
              logout.mutate(undefined, {
                onSuccess: endSession,
                onError: () =>
                  toast.error('로그아웃하지 못했습니다. 다시 시도해 주세요.'),
              })
            }
          >
            <LogOut />
            <span className="hidden sm:inline">로그아웃</span>
          </CamoButton>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-9">
        <nav className="member-navigation" aria-label="회원 관리 메뉴">
          <NavLink to="/dashboard">
            <LayoutDashboard size={16} aria-hidden /> 대시보드
          </NavLink>
          <NavLink to="/users">
            <Users size={16} aria-hidden /> 사용자 관리
          </NavLink>
        </nav>
        <Routes>
          <Route
            path="/"
            element={
              <Navigate
                replace
                to={me.data.role === 'ADMIN' ? '/dashboard' : '/users'}
              />
            }
          />
          <Route
            path="/dashboard"
            element={
              <Suspense
                fallback={<p role="status">대시보드를 불러오고 있습니다…</p>}
              >
                <Dashboard {...session} />
              </Suspense>
            }
          />
          <Route
            path="/users/me/withdraw"
            element={<Withdraw {...session} />}
          />
          <Route path="/users" element={<UserList {...session} />} />
          <Route path="/users/:userId" element={<UserDetail {...session} />} />
          <Route
            path="/users/me/password"
            element={<ChangePassword {...session} />}
          />
          <Route path="*" element={<Navigate replace to="/users" />} />
        </Routes>
      </main>
      <footer className="mx-auto flex max-w-6xl justify-between px-4 pb-7 text-[11px] text-[#758572] sm:px-8">
        <span>© {new Date().getFullYear()} Camomile</span>
        <span>작은 연결이 만드는 더 나은 일상</span>
      </footer>
    </div>
  );
}
