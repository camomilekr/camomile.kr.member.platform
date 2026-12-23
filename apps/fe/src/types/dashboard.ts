import type { User, UserStatus } from './auth';

export interface DashboardSummary {
  totalUsers: number;
  todayRegistrations: number;
  yesterdayRegistrations: number;
  monthlyRegistrations: number;
  todayLoginUsers: number;
  totalAdmins: number;
}
export interface DashboardUserStatus {
  total: number;
  items: { status: UserStatus; count: number }[];
}
export interface DashboardRegistrationQuery {
  days?: 7 | 14 | 30 | 90;
}
export interface DashboardListQuery {
  limit?: number; // 1~20, 기본 5
}
export interface DashboardRegistrations {
  days: 7 | 14 | 30 | 90;
  startDate: string;
  endDate: string;
  total: number;
  items: { date: string; count: number }[];
}
type DashboardMember = Pick<
  User,
  'userId' | 'loginId' | 'name' | 'role' | 'status'
>;
export interface DashboardRecentUser extends DashboardMember {
  createdAt: string;
}
export interface DashboardRecentLogin extends DashboardMember {
  lastLoginAt: string;
}
export interface DashboardRecentUsers {
  items: DashboardRecentUser[];
}
export interface DashboardRecentLogins {
  items: DashboardRecentLogin[];
}
export interface DashboardRequestOptions {
  signal?: AbortSignal;
  demoMode?: 'error' | 'delay' | 'delay-error';
  demoDelay?: number; // 100~10000ms, BE의 DEMO_MODE_ENABLED=true에서만 적용
}
