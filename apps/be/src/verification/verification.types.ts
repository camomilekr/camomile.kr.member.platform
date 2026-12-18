export enum VerificationPurpose {
  PASSWORD_RESET = 'PASSWORD_RESET',
  ACCOUNT_ACTIVATION = 'ACCOUNT_ACTIVATION',
}

export interface VerificationRecord {
  verificationId: string;
  userId: number;
  // 비밀번호 찾기는 가입 여부가 드러나지 않게, 발송 가능한 주소와 미가입 주소 모두 같은 방식으로 주소 키를 만듭니다.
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
