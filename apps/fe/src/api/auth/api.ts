import { request } from '@/api/client';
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

export const login = async ({
  loginId,
  password,
}: LoginRequest): Promise<LoginResponse> => {
  return await request<LoginResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ loginId, password }),
    headers: {
      'Content-Type': 'application/json',
    },
  });
};

export const logout = async (): Promise<void> => {
  return await request<void>('/api/auth/logout', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
    },
  });
};

export const register = async ({
  loginId,
  password,
  name,
  phone,
  role,
}: RegisterRequest): Promise<VerificationRequiredResponse> => {
  return await request<VerificationRequiredResponse>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ loginId, password, name, phone, role }),
    headers: {
      'Content-Type': 'application/json',
    },
  });
};

export const me = async (): Promise<User> => {
  return await request<User>('/api/auth/me', {
    method: 'GET',
  });
};

export const refresh = async (): Promise<Token> => {
  return await request<Token>('/api/auth/refresh', {
    method: 'POST',
  });
};

export const activate = async ({
  verificationId,
  code,
}: ActivateRequest): Promise<AuthenticatedResponse> => {
  return await request<AuthenticatedResponse>('/api/auth/activate', {
    method: 'POST',
    body: JSON.stringify({ verificationId, code }),
    headers: {
      'Content-Type': 'application/json',
    },
  });
};

export const resendVerification = async ({
  verificationId,
}: ResendVerificationRequest): Promise<ResendVerificationResponse> => {
  return await request<ResendVerificationResponse>('/api/verification/resend', {
    method: 'POST',
    body: JSON.stringify({ verificationId }),
    headers: {
      'Content-Type': 'application/json',
    },
  });
};
