import type { User, UserStatus } from '../../user/user.entity';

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
export interface DashboardRegistrations {
  days: number;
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
