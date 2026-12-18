import { object, text, time } from '../common/swagger/schema';
import { loginId, name, password, phone, profile } from '../user/user.swagger';

const verificationId = text(
  '가입·로그인·비밀번호 찾기·재발송 응답으로 받은 verificationId입니다. 가장 최근 값을 소문자 UUID v4 형식 그대로 보내 주세요.',
  '12345678-1234-4234-8234-123456789abc',
  {
    format: 'uuid',
    pattern:
      '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$',
  },
);
const verification = {
  verificationId,
  expiresAt: time(
    '이 시각이 지나면 인증번호를 사용할 수 없습니다.',
    '2026-12-17T02:00:00.000Z',
  ),
  resendAvailableAt: time(
    '이 시각부터 인증번호를 다시 요청할 수 있습니다.',
    '2026-12-17T01:01:00.000Z',
  ),
};
const resetToken = text(
  '인증번호 확인 후 받은 비밀번호 재설정용 토큰입니다. 한 번만 사용할 수 있으며 로그인 토큰으로는 사용할 수 없습니다.',
  'A'.repeat(43),
  { pattern: '^[A-Za-z0-9_-]{43}$', minLength: 43, maxLength: 43 },
);
const tokens = {
  accessToken: text(
    '로그인이 필요한 API에 보내는 토큰입니다. Swagger 상단 Authorize에 이 값만 입력하세요.',
    'example.jwt.placeholder',
  ),
  accessTokenExpiresAt: time(
    'accessToken을 사용할 수 있는 마지막 시각입니다. 유효기간은 최대 15분입니다.',
    '2026-12-17T01:15:00.000Z',
  ),
};
const result = (value: string) =>
  text(
    '이 값을 보고 로그인 완료 화면과 이메일 인증 화면 중 어디로 이동할지 결정합니다.',
    value,
    { enum: [value] },
  );
export const credentials = { loginId, password, name, phone };
export const authModels = {
  Register: object({
    ...credentials,
    role: text(
      '회원가입에서는 일반 회원(MEMBER)만 지정할 수 있습니다.',
      'MEMBER',
      { enum: ['MEMBER'] },
    ),
  }),
  Login: object({ loginId, password: { ...password, minLength: 1 } }),
  ForgotPassword: object({ loginId }),
  Resend: object({ verificationId }),
  VerifyCode: object({
    verificationId,
    code: text(
      '메일로 받은 6자리 숫자입니다. 012345처럼 첫 자리가 0이어도 지우지 말고 문자열로 보내 주세요.',
      '012345',
      {
        pattern: '^[0-9]{6}$',
        minLength: 6,
        maxLength: 6,
      },
    ),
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
    status: text('아직 이메일 인증을 마치지 않은 회원입니다.', 'CREATED', {
      enum: ['CREATED'],
    }),
    ...verification,
  }),
  Authenticated: object({
    result: result('AUTHENTICATED'),
    ...profile,
    status: text('이메일 인증을 마친 활성 회원입니다.', 'ACTIVE', {
      enum: ['ACTIVE'],
    }),
    ...tokens,
  }),
  AccessToken: object(tokens),
  ResetGrant: object({
    resetToken,
    expiresAt: time(
      '이 시각이 지나면 resetToken을 사용할 수 없습니다.',
      '2026-12-17T01:10:00.000Z',
    ),
  }),
};
