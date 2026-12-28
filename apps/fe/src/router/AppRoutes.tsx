import { lazy, Suspense, type ComponentType } from 'react';
import { Navigate, Route, Routes, useOutletContext } from 'react-router';
import { MainLayout } from '@/components/layout/MainLayout';
import { MemberLayout } from '@/components/layout/MemberLayout';
import { AuthPages, AuthFormRoute } from '@/pages/auth/AuthPages';
import { UserList } from '@/pages/users/UserList';
import { UserDetail } from '@/pages/users/UserDetail';
import { ChangePassword } from '@/pages/users/ChangePassword';
import { Withdraw } from '@/pages/users/Withdraw';
import type { UserSession } from '@/types/session';
import { AnonymousGuard, AuthenticatedGuard } from './guards';

const Dashboard = lazy(() =>
  import('@/pages/dashboard/Dashboard').then((module) => ({
    default: module.Dashboard,
  })),
);

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<MainLayout />}>
        <Route element={<AnonymousGuard />}>
          <Route element={<AuthPages />}>
            <Route path="/login" element={<AuthFormRoute />} />
            <Route path="/signup" element={<AuthFormRoute />} />
            <Route path="/forgot-password" element={<AuthFormRoute />} />
            <Route path="/verify-email" element={<AuthFormRoute />} />
            <Route path="/reset-password" element={<AuthFormRoute />} />
          </Route>
        </Route>
        <Route element={<AuthenticatedGuard />}>
          <Route element={<AuthPages />}>
            <Route path="/account" element={<AuthFormRoute />} />
          </Route>
          <Route element={<MemberLayout />}>
            <Route path="/" element={<HomeRedirect />} />
            <Route
              path="/dashboard"
              element={
                <Suspense
                  fallback={<p role="status">대시보드를 불러오고 있습니다…</p>}
                >
                  <SessionPage component={Dashboard} />
                </Suspense>
              }
            />
            <Route
              path="/users"
              element={<SessionPage component={UserList} />}
            />
            <Route
              path="/users/:userId"
              element={<SessionPage component={UserDetail} />}
            />
            <Route
              path="/users/me/password"
              element={<SessionPage component={ChangePassword} />}
            />
            <Route
              path="/users/me/withdraw"
              element={<SessionPage component={Withdraw} />}
            />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

function SessionPage({
  component: Component,
}: {
  component: ComponentType<UserSession>;
}) {
  const session = useOutletContext<UserSession>();
  return <Component {...session} />;
}

function HomeRedirect() {
  const { actor } = useOutletContext<UserSession>();
  return (
    <Navigate replace to={actor.role === 'ADMIN' ? '/dashboard' : '/users'} />
  );
}
