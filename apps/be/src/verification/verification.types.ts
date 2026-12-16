export enum VerificationPurpose {
  ACCOUNT_ACTIVATION = 'ACCOUNT_ACTIVATION',
}

export interface VerificationRecord {
  verificationId: string;
  userId: number;
  purpose: VerificationPurpose;
  credentialBinding: string;
  codeHash: string;
  attempts: number;
  createdAt: number;
  expiresAt: number;
  resendAvailableAt: number;
}
