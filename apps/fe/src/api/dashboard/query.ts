import { useQuery } from '@tanstack/react-query';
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
  staleTime: 0,
  gcTime: 0,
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

export const useDashboardSummaryQuery = (
  accessToken: string,
  demo: DemoOptions = {},
) =>
  useQuery({
    ...queryDefaults,
    queryKey: dashboardKeys.summary(accessToken, demo),
    queryFn: ({ signal }) =>
      getDashboardSummary(accessToken, { ...demo, signal }),
    enabled: Boolean(accessToken),
  });
export const useDashboardUserStatusQuery = (
  accessToken: string,
  demo: DemoOptions = {},
) =>
  useQuery({
    ...queryDefaults,
    queryKey: dashboardKeys.userStatus(accessToken, demo),
    queryFn: ({ signal }) =>
      getDashboardUserStatus(accessToken, { ...demo, signal }),
    enabled: Boolean(accessToken),
  });
export const useDashboardRegistrationsQuery = (
  accessToken: string,
  query: DashboardRegistrationQuery = {},
  demo: DemoOptions = {},
) =>
  useQuery({
    ...queryDefaults,
    queryKey: dashboardKeys.registrations(accessToken, query, demo),
    queryFn: ({ signal }) =>
      getDashboardRegistrations(accessToken, query, { ...demo, signal }),
    enabled: Boolean(accessToken),
  });
export const useDashboardRecentUsersQuery = (
  accessToken: string,
  query: DashboardListQuery = {},
  demo: DemoOptions = {},
) =>
  useQuery({
    ...queryDefaults,
    queryKey: dashboardKeys.recentUsers(accessToken, query, demo),
    queryFn: ({ signal }) =>
      getDashboardRecentUsers(accessToken, query, { ...demo, signal }),
    enabled: Boolean(accessToken),
  });
export const useDashboardRecentLoginsQuery = (
  accessToken: string,
  query: DashboardListQuery = {},
  demo: DemoOptions = {},
) =>
  useQuery({
    ...queryDefaults,
    queryKey: dashboardKeys.recentLogins(accessToken, query, demo),
    queryFn: ({ signal }) =>
      getDashboardRecentLogins(accessToken, query, { ...demo, signal }),
    enabled: Boolean(accessToken),
  });
