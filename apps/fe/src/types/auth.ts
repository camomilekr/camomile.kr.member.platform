export type UserStatus = 'CREATED' | 'ACTIVE' | 'PAUSED';
export type UserRole = 'ADMIN' | 'MEMBER';

export interface User {
  userId: number;
  loginId: string;
  name: string;
  role: UserRole;
  status: UserStatus;
  phone: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface Token {
  accessToken: string;
  accessTokenExpiresAt: string;
}

export interface Verification {
  verificationId: string;
  expiresAt: string;
  resendAvailableAt: string;
}

export interface LoginRequest {
  loginId: string;
  password: string;
}

export interface AuthenticatedResponse extends User, Token {
  result: 'AUTHENTICATED';
  status: 'ACTIVE';
}

export interface VerificationRequiredResponse extends Verification {
  result: 'EMAIL_VERIFICATION_REQUIRED';
  status: 'CREATED';
}

export type LoginResponse =
  AuthenticatedResponse | VerificationRequiredResponse;

export interface ActivateRequest {
  verificationId: string;
  code: string;
}

export interface ResendVerificationRequest {
  verificationId: string;
}

export type ResendVerificationResponse = Verification;

export interface RegisterRequest {
  loginId: string;
  password: string;
  name: string;
  phone: string;
  role: 'MEMBER';
}

export interface ForgotPasswordRequest {
  loginId: string;
}
export type ForgotPasswordResponse = Verification;
export type VerifyPasswordRequest = ActivateRequest;
export interface VerifyPasswordResponse {
  resetToken: string;
  expiresAt: string;
}
export interface ResetPasswordRequest {
  resetToken: string;
  newPassword: string;
}
