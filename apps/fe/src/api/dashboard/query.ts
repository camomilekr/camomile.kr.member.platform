import { useSuspenseQuery } from '@tanstack/react-query';
import {
  getDashboardSummary,
  getDashboardUserStatus,
  getDashboardRegistrations,
  getDashboardRecentUsers,
  getDashboardRecentLogins,
} from './api';
import type {
  DashboardRegistrationQuery,
  DashboardListQuery,
  DashboardRequestOptions,
} from '@/types/dashboard';

type DemoOptions = Omit<DashboardRequestOptions, 'signal'>;
const queryDefaults = {
  retry: false,
  // Suspense가 다시 렌더링될 때 진행 중이거나 막 완료된 요청을 재사용합니다.
  staleTime: 1000,
  gcTime: 1000,
  refetchOnWindowFocus: false,
} as const;

export const dashboardKeys = {
  all: ['dashboard'] as const,
  summary: (accessToken: string, demo: DemoOptions = {}) =>
    ['dashboard', accessToken, 'summary', demo] as const,
  userStatus: (accessToken: string, demo: DemoOptions = {}) =>
    ['dashboard', accessToken, 'user-status', demo] as const,
  registrations: (
    accessToken: string,
    { days = 7 }: DashboardRegistrationQuery = {},
    demo: DemoOptions = {},
  ) => ['dashboard', accessToken, 'registrations', { days }, demo] as const,
  recentUsers: (
    accessToken: string,
    { limit = 5 }: DashboardListQuery = {},
    demo: DemoOptions = {},
  ) => ['dashboard', accessToken, 'recent-users', { limit }, demo] as const,
  recentLogins: (
    accessToken: string,
    { limit = 5 }: DashboardListQuery = {},
    demo: DemoOptions = {},
  ) => ['dashboard', accessToken, 'recent-logins', { limit }, demo] as const,
};

export const useDashboardSummarySuspenseQuery = (
  accessToken: string,
  demo: DemoOptions = {},
) =>
  useSuspenseQuery({
    ...queryDefaults,
    queryKey: dashboardKeys.summary(accessToken, demo),
    queryFn: ({ signal }) =>
      getDashboardSummary(accessToken, { ...demo, signal }),
  });
export const useDashboardUserStatusSuspenseQuery = (
  accessToken: string,
  demo: DemoOptions = {},
) =>
  useSuspenseQuery({
    ...queryDefaults,
    queryKey: dashboardKeys.userStatus(accessToken, demo),
    queryFn: ({ signal }) =>
      getDashboardUserStatus(accessToken, { ...demo, signal }),
  });
export const useDashboardRegistrationsSuspenseQuery = (
  accessToken: string,
  query: DashboardRegistrationQuery = {},
  demo: DemoOptions = {},
) =>
  useSuspenseQuery({
    ...queryDefaults,
    queryKey: dashboardKeys.registrations(accessToken, query, demo),
    queryFn: ({ signal }) =>
      getDashboardRegistrations(accessToken, query, { ...demo, signal }),
  });
export const useDashboardRecentUsersSuspenseQuery = (
  accessToken: string,
  query: DashboardListQuery = {},
  demo: DemoOptions = {},
) =>
  useSuspenseQuery({
    ...queryDefaults,
    queryKey: dashboardKeys.recentUsers(accessToken, query, demo),
    queryFn: ({ signal }) =>
      getDashboardRecentUsers(accessToken, query, { ...demo, signal }),
  });
export const useDashboardRecentLoginsSuspenseQuery = (
  accessToken: string,
  query: DashboardListQuery = {},
  demo: DemoOptions = {},
) =>
  useSuspenseQuery({
    ...queryDefaults,
    queryKey: dashboardKeys.recentLogins(accessToken, query, demo),
    queryFn: ({ signal }) =>
      getDashboardRecentLogins(accessToken, query, { ...demo, signal }),
  });
