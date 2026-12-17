import { applyDecorators } from '@nestjs/common';
import {
  ApiBody,
  ApiHeader,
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
  auth: '01. Authentication',
  verification: '02. Verification',
  password: '03. Password',
  users: '04. Users',
  dashboard: '05. Dashboard',
  ops: '06. Operations',
  health: '07. Health',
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
    data: { description: '업무 결과. 실패 시 null', ...data },
    error: { description: '오류 정보. 성공 시 null', ...error },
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
        message = '요청 출처 또는 보안 헤더가 올바르지 않습니다.';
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
        code: text('화면 분기용 오류 코드', group[0], { enum: group }),
        message: text('오류 안내 문구', examples[group[0]].value.error.message),
      }),
    );
    delete schema.example;
    return ApiResponse({
      status,
      description: group.join(' / '),
      content: { 'application/json': { schema, examples } },
      ...(status === 429 && {
        headers: {
          'Retry-After': {
            description: '재시도까지 기다릴 초',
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
      ' 신뢰된 Origin과 X-Requested-With: XMLHttpRequest가 필요합니다.';
  }
  if ((csrf && security !== 'session') || tag === 'ops')
    codes.push('TOO_MANY_REQUESTS');
  if (security === 'bearer' || security === 'operator')
    codes.push('UNAUTHORIZED');
  if (body || ['dashboard', 'users', 'ops'].includes(tag))
    codes.push('BAD_REQUEST');
  if (tag === 'dashboard') {
    codes.push('FORBIDDEN');
    description +=
      ' ACTIVE ADMIN 전용입니다. 탈퇴 회원을 제외한 모든 권한·상태를 포함합니다. 날짜는 Asia/Seoul 기준입니다. 명시한 쿼리만 허용합니다.';
  }
  return applyDecorators(
    ApiTags(tags[tag]),
    ApiOperation({ summary, description }),
    ...(body ? [ApiBody({ schema: ref(body), required: true })] : []),
    ...(security ? [ApiSecurity(security)] : []),
    ...(csrf
      ? [
          ApiHeader({
            name: 'X-Requested-With',
            required: true,
            description:
              '브라우저 요청 보호 헤더. Swagger UI에서 자동 설정합니다.',
            schema: {
              type: 'string',
              enum: ['XMLHttpRequest'],
              default: 'XMLHttpRequest',
            },
          }),
        ]
      : []),
    success(data, tag === 'ops'),
    ...failures(codes, csrf, body, security === 'session' && data === 'Empty'),
  );
}
