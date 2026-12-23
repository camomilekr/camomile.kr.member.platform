import { useMutation, useQuery } from '@tanstack/react-query';
import {
  me,
  refresh,
  login,
  logout,
  activate,
  resendVerification,
  register,
} from './api';

export const authKeys = {
  all: ['auth'] as const,
  me: (accessToken: string) => ['auth', 'me', accessToken] as const,
};

export const useMeQuery = (accessToken: string) =>
  useQuery({
    queryKey: authKeys.me(accessToken),
    queryFn: ({ signal }) => me(accessToken, signal),
    enabled: Boolean(accessToken),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });

// POST 갱신은 명시적으로 실행합니다. 마운트나 포커스 시 자동 호출하지 않습니다.
export const useRefreshMutation = () =>
  useMutation({ mutationFn: refresh, retry: false, gcTime: 0 });

export const useLoginMutation = () =>
  useMutation({ mutationFn: login, retry: false, gcTime: 0 });
export const useLogoutMutation = () =>
  useMutation({ mutationFn: logout, retry: false, gcTime: 0 });
export const useActivateMutation = () =>
  useMutation({ mutationFn: activate, retry: false, gcTime: 0 });
export const useResendVerificationMutation = () =>
  useMutation({ mutationFn: resendVerification, retry: false, gcTime: 0 });
export const useRegisterMutation = () =>
  useMutation({ mutationFn: register, retry: false, gcTime: 0 });
