import { useMutation } from '@tanstack/react-query';
import { forgotPassword, verifyPassword, resetPassword } from './api';

export const useForgotPasswordMutation = () =>
  useMutation({ mutationFn: forgotPassword, retry: false, gcTime: 0 });
export const useVerifyPasswordMutation = () =>
  useMutation({ mutationFn: verifyPassword, retry: false, gcTime: 0 });
export const useResetPasswordMutation = () =>
  useMutation({ mutationFn: resetPassword, retry: false, gcTime: 0 });
