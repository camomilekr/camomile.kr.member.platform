import { ApiParam, ApiQuery } from '@nestjs/swagger';
import { UserRole, UserStatus } from './user.entity';
import {
  integer,
  list,
  object,
  ref,
  text,
  time,
} from '../common/swagger/schema';

export const loginId = text(
  '로그인에 사용하는 이메일입니다. 앞뒤 공백은 제거하고 소문자로 저장합니다. 변환 후 최대 500자입니다.',
  'member@example.com',
  {
    format: 'email',
    maxLength: 500,
    pattern: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$',
  },
);
export const password = text(
  '비밀번호는 15~128자이며 공백과 대소문자를 그대로 구분합니다. 글자 수는 유니코드 코드 포인트 기준으로 세며, 잘못된 유니코드 문자는 허용하지 않습니다. 로그인에서는 1자 이상 입력할 수 있습니다.',
  'Example password 2026',
  { format: 'password', minLength: 15, maxLength: 128, writeOnly: true },
);
export const name = text('이름. 공백만 입력할 수 없습니다.', '김하늘', {
  minLength: 1,
  maxLength: 200,
  pattern: '\\S',
});
export const phone = text(
  '하이픈(-) 없이 숫자만 입력한 전화번호입니다.',
  '01012345678',
  {
    minLength: 1,
    maxLength: 12,
    pattern: '^[0-9]{1,12}$',
  },
);
const userId = integer(
  '1 이상의 회원 번호입니다. 042처럼 앞에 0을 붙이지 마세요.',
  42,
  1,
  2147483647,
);
const role = {
  description: '회원 권한',
  allOf: [ref('UserRole')],
  example: 'MEMBER',
};
const status = {
  description: '회원 이용 상태',
  allOf: [ref('UserStatus')],
  example: 'ACTIVE',
};
export const member = { userId, loginId, name, role, status };
export const profile = {
  ...member,
  phone,
  createdAt: time('가입 시각'),
  updatedAt: time('최종 수정 시각'),
  deletedAt: {
    ...time(
      '탈퇴한 시각입니다. 이 API는 탈퇴 회원을 제외하므로 조회 결과에서는 항상 null입니다.',
    ),
    nullable: true,
    example: null,
  },
};
const page = integer('페이지 번호', 1, 1, 21474836);
const limit = integer(
  '한 페이지에 조회할 회원 수입니다. 기본 20명, 최대 100명입니다.',
  20,
  1,
  100,
);

export const userModels = {
  WithdrawUser: object({
    reason: text(
      '직접 입력한 탈퇴 사유입니다. 앞뒤 공백 제거 후 유니코드 코드 포인트 1~1000자이며 공백만 입력할 수 없습니다.',
      '서비스를 더 이상 이용하지 않습니다.',
      { minLength: 1, maxLength: 1000, writeOnly: true },
    ),
  }),
  UserRole: text('MEMBER는 일반 회원, ADMIN은 관리자입니다.', 'MEMBER', {
    enum: Object.values(UserRole),
  }),
  UserStatus: text(
    'CREATED는 이메일 인증 대기, ACTIVE는 이용 가능, PAUSED는 이용 정지 상태입니다.',
    'ACTIVE',
    {
      enum: Object.values(UserStatus),
    },
  ),
  UserProfile: object(profile),
  UserPage: object({
    items: list(
      '회원 번호가 작은 순서의 목록입니다. 결과가 없으면 빈 배열입니다.',
      'UserProfile',
      [object(profile).example],
    ),
    total: integer(
      '현재 요청자가 조회할 수 있는 전체 회원 수입니다. 현재 페이지의 인원수와는 다릅니다.',
      1,
    ),
    page,
    limit,
  }),
  UpdateUser: {
    ...object({
      name,
      phone,
      role: {
        ...role,
        description: '관리자만 회원 권한을 변경할 수 있습니다.',
      },
      status: text(
        '관리자만 활성(ACTIVE) 또는 정지(PAUSED)로 변경할 수 있습니다.',
        'ACTIVE',
        {
          enum: [UserStatus.ACTIVE, UserStatus.PAUSED],
        },
      ),
    }),
    required: undefined,
    minProperties: 1,
    example: { name: '이하늘' },
  },
};
export const UserIdParam = () =>
  ApiParam({ name: 'userId', schema: userId, description: userId.description });
export const PageQuery = () =>
  ApiQuery({
    name: 'page',
    required: false,
    schema: { ...page, default: 1 },
    description: page.description,
  });
export const LimitQuery = () =>
  ApiQuery({
    name: 'limit',
    required: false,
    schema: { ...limit, default: 20 },
    description: limit.description,
  });
export const KeywordQuery = () =>
  ApiQuery({
    name: 'keyword',
    required: false,
    schema: { type: 'string', maxLength: 500 },
    description:
      '이메일·이름·전화번호의 대소문자 구분 없는 부분 검색입니다. 앞뒤 공백을 제거하며 빈 값이면 전체를 조회합니다.',
  });
