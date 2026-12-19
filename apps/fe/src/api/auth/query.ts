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
import type {
  ActivateRequest,
  ResendVerificationRequest,
  RegisterRequest,
  LoginRequest,
} from '@/types/auth';

export const useMeQuery = () => {
  return useQuery({
    queryKey: ['me'],
    queryFn: () => me(),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
};

export const useRefreshQuery = () => {
  return useQuery({
    queryKey: ['refresh'],
    queryFn: () => refresh(),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
};

export const useLoginMutation = () =>
  useMutation({
    mutationFn: ({ loginId, password }: LoginRequest) =>
      login({ loginId, password }),
  });

export const useLogoutMutation = () =>
  useMutation({
    mutationFn: logout,
  });

export const useActivateMutation = () =>
  useMutation({
    mutationFn: ({ verificationId, code }: ActivateRequest) =>
      activate({ verificationId, code }),
  });

export const useResendVerificationMutation = () =>
  useMutation({
    mutationFn: ({ verificationId }: ResendVerificationRequest) =>
      resendVerification({ verificationId }),
  });

export const useRegisterMutation = () => {
  return useMutation({
    mutationFn: ({ loginId, password, name, phone, role }: RegisterRequest) =>
      register({ loginId, password, name, phone, role }),
  });
};
