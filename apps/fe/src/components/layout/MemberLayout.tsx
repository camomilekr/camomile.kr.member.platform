import { Link, NavLink, Outlet, useOutletContext } from 'react-router';
import { LayoutDashboard, LogOut, Flower2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { useLogoutMutation } from '@/api/auth/query';
import { CamoButton } from '@/components/camo/button';
import type { UserSession } from '@/types/session';
import '@/pages/users/users.css';

export function MemberLayout() {
  const session = useOutletContext<UserSession>();
  const { actor, endSession } = session;
  const logout = useLogoutMutation();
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
            to={`/users/${actor.userId}`}
          >
            {actor.name}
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
        <Outlet context={session} />
      </main>
      <footer className="mx-auto flex max-w-6xl justify-between px-4 pb-7 text-[11px] text-[#758572] sm:px-8">
        <span>© {new Date().getFullYear()} Camomile</span>
        <span>작은 연결이 만드는 더 나은 일상</span>
      </footer>
    </div>
  );
}
