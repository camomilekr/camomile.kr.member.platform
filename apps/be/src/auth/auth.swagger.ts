import { object, text, time } from '../common/swagger/schema';
import { loginId, name, password, phone, profile } from '../user/user.swagger';

const verificationId = text(
  '가장 최근 발급한 인증 요청 ID (소문자 UUID v4)',
  '12345678-1234-4234-8234-123456789abc',
  {
    format: 'uuid',
    pattern:
      '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$',
  },
);
const verification = {
  verificationId,
  expiresAt: time('인증 만료 시각', '2026-12-17T02:00:00.000Z'),
  resendAvailableAt: time('재발송 가능 시각', '2026-12-17T01:01:00.000Z'),
};
const resetToken = text(
  '일회용 비밀번호 재설정 권한. 일반 인증에 사용할 수 없습니다.',
  'A'.repeat(43),
  { pattern: '^[A-Za-z0-9_-]{43}$', minLength: 43, maxLength: 43 },
);
const tokens = {
  accessToken: text('Bearer 인증용 JWT', 'example.jwt.placeholder'),
  accessTokenExpiresAt: time(
    '토큰 만료 시각 (최대 15분)',
    '2026-12-17T01:15:00.000Z',
  ),
};
const result = (value: string) =>
  text('화면 분기 기준', value, { enum: [value] });
export const credentials = { loginId, password, name, phone };
export const authModels = {
  Register: object({
    ...credentials,
    role: text('공개 가입은 일반 회원만 허용', 'MEMBER', { enum: ['MEMBER'] }),
  }),
  Login: object({ loginId, password: { ...password, minLength: 1 } }),
  ForgotPassword: object({ loginId }),
  Resend: object({ verificationId }),
  VerifyCode: object({
    verificationId,
    code: text('이메일 인증번호. 앞자리 0을 유지한 문자열', '012345', {
      pattern: '^[0-9]{6}$',
      minLength: 6,
      maxLength: 6,
    }),
  }),
  ResetPassword: object({
    resetToken,
    newPassword: {
      ...password,
      description: '새 비밀번호. ' + password.description,
    },
  }),
  Verification: object(verification),
  VerificationRequired: object({
    result: result('EMAIL_VERIFICATION_REQUIRED'),
    status: text('이메일 인증 대기 상태', 'CREATED', { enum: ['CREATED'] }),
    ...verification,
  }),
  Authenticated: object({
    result: result('AUTHENTICATED'),
    ...profile,
    status: text('인증된 회원 상태', 'ACTIVE', { enum: ['ACTIVE'] }),
    ...tokens,
  }),
  AccessToken: object(tokens),
  ResetGrant: object({
    resetToken,
    expiresAt: time('재설정 권한 만료 시각', '2026-12-17T01:10:00.000Z'),
  }),
};
