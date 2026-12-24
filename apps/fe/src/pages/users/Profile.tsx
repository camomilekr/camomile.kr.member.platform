import type { User, UserStatus } from '@/types/auth';

export interface UserSession {
  accessToken: string;
  actor: User;
  endSession: () => void;
}

const statusLabels = {
  ACTIVE: ['활성', 'bg-emerald-50 text-emerald-800'],
  PAUSED: ['정지', 'bg-rose-50 text-rose-800'],
  CREATED: ['인증 대기', 'bg-amber-50 text-amber-800'],
};

export function Status({ status }: { status: UserStatus }) {
  const [label, color] = statusLabels[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${color}`}
    >
      <span className="size-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}

export function Avatar({ user }: { user: User }) {
  return (
    <span
      aria-hidden
      className={`grid size-9 shrink-0 place-items-center rounded-full font-semibold ${user.role === 'ADMIN' ? 'bg-[#e1ecda] text-[#355b46]' : 'bg-[#eef2eb] text-[#445d4c]'}`}
    >
      {Array.from(user.name.trim())[0]}
    </span>
  );
}
