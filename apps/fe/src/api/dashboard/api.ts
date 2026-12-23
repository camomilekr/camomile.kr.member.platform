import { request } from '@/api/client';
import type {
  DashboardSummary,
  DashboardUserStatus,
  DashboardRegistrationQuery,
  DashboardListQuery,
  DashboardRegistrations,
  DashboardRecentUsers,
  DashboardRecentLogins,
  DashboardRequestOptions,
} from '@/types/dashboard';

const dashboardOptions = (
  accessToken: string,
  { signal, demoMode, demoDelay }: DashboardRequestOptions = {},
) => {
  const headers = new Headers();
  if (demoMode !== undefined) headers.set('X-Demo-Mode', demoMode);
  if (demoDelay !== undefined) headers.set('X-Demo-Delay', String(demoDelay));
  return { accessToken, signal, headers };
};

export const getDashboardSummary = (
  accessToken: string,
  options?: DashboardRequestOptions,
): Promise<DashboardSummary> =>
  request('/api/dashboard/summary', dashboardOptions(accessToken, options));
export const getDashboardUserStatus = (
  accessToken: string,
  options?: DashboardRequestOptions,
): Promise<DashboardUserStatus> =>
  request('/api/dashboard/user-status', dashboardOptions(accessToken, options));
export const getDashboardRegistrations = (
  accessToken: string,
  { days = 7 }: DashboardRegistrationQuery = {},
  options?: DashboardRequestOptions,
): Promise<DashboardRegistrations> => {
  const query = new URLSearchParams({ days: String(days) });
  return request(
    `/api/dashboard/registrations?${query}`,
    dashboardOptions(accessToken, options),
  );
};
export const getDashboardRecentUsers = (
  accessToken: string,
  { limit = 5 }: DashboardListQuery = {},
  options?: DashboardRequestOptions,
): Promise<DashboardRecentUsers> => {
  const query = new URLSearchParams({ limit: String(limit) });
  return request(
    `/api/dashboard/recent-users?${query}`,
    dashboardOptions(accessToken, options),
  );
};
export const getDashboardRecentLogins = (
  accessToken: string,
  { limit = 5 }: DashboardListQuery = {},
  options?: DashboardRequestOptions,
): Promise<DashboardRecentLogins> => {
  const query = new URLSearchParams({ limit: String(limit) });
  return request(
    `/api/dashboard/recent-logins?${query}`,
    dashboardOptions(accessToken, options),
  );
};
