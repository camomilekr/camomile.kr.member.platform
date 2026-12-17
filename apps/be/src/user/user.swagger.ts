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
  '이메일. 앞뒤 공백 제거 및 소문자 변환 후 최대 500자',
  'member@example.com',
  {
    format: 'email',
    maxLength: 500,
    pattern: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$',
  },
);
export const password = text(
  '공백과 대소문자를 보존한 유니코드 코드 포인트 수 기준. 잘못된 서로게이트 제외',
  'Example password 2026',
  { format: 'password', minLength: 15, maxLength: 128, writeOnly: true },
);
export const name = text('이름. 공백만 입력할 수 없습니다.', '김하늘', {
  minLength: 1,
  maxLength: 200,
  pattern: '\\S',
});
export const phone = text('하이픈 없는 전화번호', '01012345678', {
  minLength: 1,
  maxLength: 12,
  pattern: '^[0-9]{1,12}$',
});
const userId = integer('회원 번호. 선행 0 없는 양의 정수', 42, 1, 2147483647);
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
    ...time('탈퇴 시각. 조회 대상은 항상 null'),
    nullable: true,
    example: null,
  },
};
const page = integer('페이지 번호', 1, 1, 21474836);
const limit = integer('페이지당 최대 회원 수', 20, 1, 100);

export const userModels = {
  UserRole: text('일반 회원 또는 관리자', 'MEMBER', {
    enum: Object.values(UserRole),
  }),
  UserStatus: text('인증 대기, 활성 또는 정지', 'ACTIVE', {
    enum: Object.values(UserStatus),
  }),
  UserProfile: object(profile),
  UserPage: object({
    items: list('회원 번호 오름차순. 결과가 없으면 빈 배열', 'UserProfile', [
      object(profile).example,
    ]),
    total: integer('조회 범위 내 전체 회원 수', 1),
    page,
    limit,
  }),
  UpdateUser: {
    ...object({
      name,
      phone,
      password,
      role: { ...role, description: 'ADMIN만 지정 가능' },
      status: text('ADMIN만 ACTIVE 또는 PAUSED 지정 가능', 'ACTIVE', {
        enum: [UserStatus.ACTIVE, UserStatus.PAUSED],
      }),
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
