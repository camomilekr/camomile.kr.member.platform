import { applyDecorators } from '@nestjs/common';
import {
  ApiBody,
  ApiOperation,
  ApiResponse,
  ApiSecurity,
  ApiTags,
  type SchemaObject,
} from '@nestjs/swagger';
import { authModels, credentials } from '../../auth/auth.swagger';
import { dashboardModels } from '../../dashboard/dashboard.swagger';
import { userModels } from '../../user/user.swagger';
import { object, ref, text } from './schema';

export const tags = {
  auth: '01. 회원가입과 로그인',
  verification: '02. 인증번호 재발송',
  password: '03. 비밀번호 찾기',
  users: '04. 회원 관리',
  dashboard: '05. 회원 통계',
  ops: '06. 운영자용 관리자 계정 관리',
  health: '07. 서버 상태 확인',
};

const models = {
  ...authModels,
  ...userModels,
  ...dashboardModels,
  CreateAdmin: object(credentials),
  Empty: object({}),
};
type Model = keyof typeof models;
type RequestModel =
  | 'Login'
  | 'Register'
  | 'ForgotPassword'
  | 'Resend'
  | 'VerifyCode'
  | 'ResetPassword'
  | 'UpdateUser'
  | 'WithdrawUser'
  | 'CreateAdmin';
export function schemas(ops: boolean) {
  const { CreateAdmin, ...rest } = models;
  return ops ? { ...rest, CreateAdmin } : rest;
}

const errors = {
  BAD_REQUEST: [400, '입력한 정보가 잘못되었습니다.'],
  INVALID_VERIFICATION_CODE: [400, '인증번호가 올바르지 않습니다.'],
  VERIFICATION_EXPIRED: [400, '인증 절차를 다시 시작해 주세요.'],
  INVALID_RESET_TOKEN: [400, '비밀번호 재설정 권한이 유효하지 않습니다.'],
  UNAUTHORIZED: [401, '권한이 없습니다.'],
  FORBIDDEN: [403, '권한이 없습니다.'],
  PASSWORD_LOCKED: [
    403,
    '비밀번호를 5회 연속 잘못 입력하여 로그인이 제한되었습니다. 비밀번호를 재설정해 주세요.',
  ],
  ACCOUNT_PAUSED: [403, '이용이 정지된 계정입니다.'],
  NOT_FOUND: [404, '사용자가 존재하지 않습니다.'],
  CONFLICT: [409, '이미 존재하는 회원입니다.'],
  INVALID_ADMIN_TARGET: [409, '활성 회원만 관리자로 승급할 수 있습니다.'],
  INVALID_STATUS_TRANSITION: [409, '허용되지 않은 회원 상태 변경입니다.'],
  TOO_MANY_REQUESTS: [
    429,
    '요청 횟수를 초과했습니다. 잠시 후 다시 시도해 주세요.',
  ],
  INTERNAL_SERVER_ERROR: [500, '서버에서 오류가 발생했습니다.'],
  SERVICE_UNAVAILABLE: [503, 'Session storage is unavailable'],
} as const;
type Code = keyof typeof errors;
const onlyNull = {
  type: 'object',
  nullable: true,
  enum: [null],
  example: null,
};
function envelope(status: number, data: SchemaObject, error: SchemaObject) {
  return object({
    status: {
      type: 'integer',
      enum: [status],
      description: 'HTTP 응답 상태 코드',
      example: status,
    },
    data: {
      description: '성공한 요청의 결과입니다. 실패한 경우 null입니다.',
      ...data,
    },
    error: {
      description: '실패 이유입니다. 성공한 경우 null입니다.',
      ...error,
    },
  });
}

function success(model: Model | 'LoginResult', admin: boolean) {
  const login = model === 'LoginResult';
  const variants: Model[] = login
    ? ['Authenticated', 'VerificationRequired']
    : [model];
  const data = login
    ? {
        oneOf: variants.map(ref),
        discriminator: {
          propertyName: 'result',
          mapping: {
            AUTHENTICATED: ref('Authenticated').$ref,
            EMAIL_VERIFICATION_REQUIRED: ref('VerificationRequired').$ref,
          },
        },
      }
    : { allOf: [ref(model)] };
  const examples: Record<string, { value: unknown }> = {};
  for (const variant of variants) {
    const example = models[variant].example;
    const value = admin ? { ...example, role: 'ADMIN' } : example;
    examples[login ? value.result : variant] = {
      value: { status: 200, data: value, error: null },
    };
  }
  if (model === 'RecentUsers' || model === 'RecentLogins')
    examples['조회 결과 없음'] = {
      value: { status: 200, data: { items: [] }, error: null },
    };
  const schema = envelope(200, data, onlyNull);
  delete schema.example;
  return ApiResponse({
    status: 200,
    description: '성공',
    content: { 'application/json': { schema, examples } },
  });
}

function failures(
  codes: Code[],
  csrf: boolean,
  body: RequestModel | undefined,
  logout: boolean,
) {
  const login = body === 'Login';
  const groups = new Map<number, Code[]>();
  for (const code of codes) {
    const [status] = errors[code];
    groups.set(status, [...(groups.get(status) ?? []), code]);
  }
  return Array.from(groups, ([status, group]) => {
    const example = (code: Code, message: string) => ({
      value: { status, data: null, error: { code, message } },
    });
    const examples: Record<string, ReturnType<typeof example>> = {};
    for (const code of group) {
      let message: string = errors[code][1];
      if (login && (code === 'BAD_REQUEST' || code === 'UNAUTHORIZED'))
        message = '로그인 정보가 잘못되었습니다.';
      if (csrf && code === 'FORBIDDEN')
        message = '요청 출처 또는 Content-Type이 올바르지 않습니다.';
      examples[code] = example(code, message);
    }
    if (status === 503 && !logout)
      examples.DATABASE = example(
        'SERVICE_UNAVAILABLE',
        '인증 저장소에 연결할 수 없습니다.',
      );
    if (
      status === 503 &&
      (body === 'Register' || body === 'Login' || body === 'Resend')
    )
      examples.MAIL = example(
        'SERVICE_UNAVAILABLE',
        '이메일을 발송하지 못했습니다. 잠시 후 다시 시도해 주세요.',
      );
    const schema = envelope(
      status,
      onlyNull,
      object({
        code: text(
          '실패 원인을 구분하는 코드입니다. 화면 처리는 message 문구 대신 이 값을 기준으로 해 주세요.',
          group[0],
          { enum: group },
        ),
        message: text('오류 안내 문구', examples[group[0]].value.error.message),
      }),
    );
    delete schema.example;
    return ApiResponse({
      status,
      description: {
        400: '입력값이 잘못되었거나 인증번호·재설정 토큰을 사용할 수 없습니다. error.code로 원인을 확인해 주세요.',
        401: '로그인 정보가 잘못되었거나 인증이 만료되었습니다. 운영자 API라면 운영자 키를 확인해 주세요.',
        403: '요청 출처·접근 권한·계정 상태를 확인해 주세요. error.code로 원인을 구분할 수 있습니다.',
        404: '대상을 찾을 수 없거나 조회할 수 없는 회원입니다.',
        409: '이미 가입한 이메일이거나 현재 회원 상태에서 허용되지 않는 변경입니다.',
        429: '요청이 너무 많습니다. Retry-After에 표시된 초만큼 기다린 뒤 다시 요청해 주세요.',
        500: '서버 내부에서 오류가 발생했습니다.',
        503: 'DB·Redis·메일 등 요청 처리에 필요한 서비스에 문제가 있습니다. 잠시 후 다시 시도해 주세요.',
      }[status],
      content: { 'application/json': { schema, examples } },
      ...(status === 429 && {
        headers: {
          'Retry-After': {
            description: '다시 요청하기 전에 기다려야 하는 시간(초)입니다.',
            schema: { type: 'integer', minimum: 1, example: 60 },
          },
        },
      }),
    });
  });
}

interface Endpoint {
  tag: Exclude<keyof typeof tags, 'health'>;
  summary: string;
  description: string;
  body?: RequestModel;
  data: Exclude<Model, RequestModel> | 'LoginResult';
  errors?: Code[];
  security?: 'bearer' | 'session' | 'operator';
}
export function ApiEndpoint({
  tag,
  summary,
  description,
  body,
  data,
  errors = [],
  security,
}: Endpoint) {
  const csrf =
    ['auth', 'verification', 'password'].includes(tag) && security !== 'bearer';
  const codes: Code[] = [
    ...errors,
    'INTERNAL_SERVER_ERROR',
    'SERVICE_UNAVAILABLE',
  ];
  if (csrf) {
    codes.push('FORBIDDEN');
    description +=
      ' 요청의 Origin은 APP_ORIGIN 또는 CORS 허용 목록에 있어야 합니다. Origin이 없거나 null이거나 허용되지 않은 주소이면 403을 반환합니다. 본문을 보낼 때는 Content-Type: application/json을 사용하세요.';
  }
  if ((csrf && security !== 'session') || tag === 'ops')
    codes.push('TOO_MANY_REQUESTS');
  if (security === 'bearer' || security === 'operator')
    codes.push('UNAUTHORIZED');
  if (body || ['dashboard', 'users', 'ops'].includes(tag))
    codes.push('BAD_REQUEST');
  if (tag === 'dashboard') {
    description +=
      '\n\n활성 상태의 MEMBER와 ADMIN이 모두 조회할 수 있습니다. 통계에는 탈퇴하지 않은 일반 회원과 관리자를 모두 포함하며 인증 대기·활성·정지 상태를 구분 없이 집계합니다. 날짜는 한국 시간(Asia/Seoul) 기준입니다. 아래 안내된 쿼리 항목만 사용할 수 있습니다.';
  }
  return applyDecorators(
    ApiTags(tags[tag]),
    ApiOperation({ summary, description }),
    ...(body ? [ApiBody({ schema: ref(body), required: true })] : []),
    ...(security ? [ApiSecurity(security)] : []),
    success(data, tag === 'ops'),
    ...failures(codes, csrf, body, security === 'session' && data === 'Empty'),
  );
}
