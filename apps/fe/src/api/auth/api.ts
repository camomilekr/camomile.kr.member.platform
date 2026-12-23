import { request } from '@/api/client';
import type { EmptyResponse } from '@/types/api';
import type {
  User,
  ResendVerificationResponse,
  ActivateRequest,
  ResendVerificationRequest,
  AuthenticatedResponse,
  LoginResponse,
  VerificationRequiredResponse,
  Token,
  LoginRequest,
  RegisterRequest,
} from '@/types/auth';

export const login = (input: LoginRequest): Promise<LoginResponse> =>
  request('/api/auth/login', { method: 'POST', body: JSON.stringify(input) });

export const logout = (): Promise<EmptyResponse> =>
  request('/api/auth/logout', { method: 'PUT' });

export const register = (
  input: RegisterRequest,
): Promise<VerificationRequiredResponse> =>
  request('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const me = (accessToken: string, signal?: AbortSignal): Promise<User> =>
  request('/api/auth/me', { accessToken, signal });

export const refresh = (): Promise<Token> =>
  request('/api/auth/refresh', { method: 'POST' });

export const activate = (
  input: ActivateRequest,
): Promise<AuthenticatedResponse> =>
  request('/api/auth/activate', {
    method: 'POST',
    body: JSON.stringify(input),
  });

// 활성화와 비밀번호 재설정에서 함께 사용하는 재발송 API입니다.
export const resendVerification = (
  input: ResendVerificationRequest,
): Promise<ResendVerificationResponse> =>
  request('/api/verification/resend', {
    method: 'POST',
    body: JSON.stringify(input),
  });
