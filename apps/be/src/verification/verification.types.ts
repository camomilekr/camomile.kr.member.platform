export enum VerificationPurpose {
  PASSWORD_RESET = 'PASSWORD_RESET',
  ACCOUNT_ACTIVATION = 'ACCOUNT_ACTIVATION',
}

export interface VerificationRecord {
  verificationId: string;
  userId: number;
  // Reset requests use the same opaque address key for eligible and unknown users.
  subject?: string;
  purpose: VerificationPurpose;
  credentialBinding: string;
  codeHash: string;
  attempts: number;
  createdAt: number;
  expiresAt: number;
  resendAvailableAt: number;
}

export interface ResetGrant {
  purpose: VerificationPurpose.PASSWORD_RESET;
  userId: number;
  credentialBinding: string;
  expiresAt: number;
}
