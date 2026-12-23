import { request } from '@/api/client';
import type { EmptyResponse } from '@/types/api';
import type {
  ForgotPasswordRequest,
  ForgotPasswordResponse,
  VerifyPasswordRequest,
  VerifyPasswordResponse,
  ResetPasswordRequest,
} from '@/types/password';

export const forgotPassword = (
  input: ForgotPasswordRequest,
): Promise<ForgotPasswordResponse> =>
  request('/api/auth/password/forgot', {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const verifyPassword = (
  input: VerifyPasswordRequest,
): Promise<VerifyPasswordResponse> =>
  request('/api/auth/password/verify', {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const resetPassword = (
  input: ResetPasswordRequest,
): Promise<EmptyResponse> =>
  request('/api/auth/password/reset', {
    method: 'POST',
    body: JSON.stringify(input),
  });
