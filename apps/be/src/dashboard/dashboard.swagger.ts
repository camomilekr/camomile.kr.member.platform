import { ApiQuery, type ParameterObject } from '@nestjs/swagger';
import { integer, list, object, text, time } from '../common/swagger/schema';
import { member } from '../user/user.swagger';

const days = {
  ...integer('오늘을 포함한 조회 일수', 7),
  enum: [7, 14, 30, 90],
};
const daily = [1, 0, 2, 0, 3, 1, 2].map((count, index) => ({
  date: '2026-12-' + (11 + index),
  count,
}));
const recentUser = object({ ...member, createdAt: time('가입 시각') });
const recentLogin = object({
  ...member,
  lastLoginAt: time('마지막 로그인 시각'),
});
export const dashboardModels = {
  DashboardSummary: object({
    totalUsers: integer(
      '탈퇴하지 않은 전체 회원 수입니다. 인증 대기·활성·정지 상태를 모두 포함합니다.',
      120,
    ),
    todayRegistrations: integer('오늘 가입 수', 2),
    yesterdayRegistrations: integer('어제 가입 수', 1),
    monthlyRegistrations: integer('이번 달 가입 수', 27),
    todayLoginUsers: integer(
      '마지막 로그인 날짜가 오늘인 회원 수입니다. 한 명이 여러 번 로그인해도 한 명으로 셉니다.',
      16,
    ),
    totalAdmins: integer(
      '탈퇴하지 않은 관리자 수입니다. 인증 대기·활성·정지 상태를 모두 포함합니다.',
      3,
    ),
  }),
  StatusCount: object({
    status: member.status,
    count: integer('해당 상태 회원 수', 100),
  }),
  StatusDistribution: object({
    total: integer('인증 대기·활성·정지 회원 수를 모두 더한 값입니다.', 120),
    items: {
      ...list(
        'CREATED, ACTIVE, PAUSED 순서로 항상 세 항목을 반환합니다.',
        'StatusCount',
        [
          { status: 'CREATED', count: 12 },
          { status: 'ACTIVE', count: 100 },
          { status: 'PAUSED', count: 8 },
        ],
      ),
      minItems: 3,
      maxItems: 3,
    },
  }),
  DailyCount: object({
    date: text('한국 시간(Asia/Seoul) 기준 가입 날짜입니다.', '2026-12-11', {
      format: 'date',
    }),
    count: integer('당일 가입 수', 1),
  }),
  Registrations: object({
    days,
    startDate: text('시작일 (포함)', '2026-12-11', { format: 'date' }),
    endDate: text('종료일 (오늘 포함)', '2026-12-17', { format: 'date' }),
    total: integer('기간 내 가입 수 합계', 9),
    items: list(
      '시작일부터 오늘까지 날짜별 가입자 수를 오래된 날짜부터 보여줍니다.',
      'DailyCount',
      daily,
    ),
  }),
  RecentUser: recentUser,
  RecentLogin: recentLogin,
  RecentUsers: object({
    items: list('최근 가입 회원', 'RecentUser', [recentUser.example]),
  }),
  RecentLogins: object({
    items: list('최근 로그인 회원', 'RecentLogin', [recentLogin.example]),
  }),
};

export const DaysQuery = () =>
  ApiQuery({
    name: 'days',
    required: false,
    description: days.description,
    schema: { ...days, default: 7 },
  });
export const RecentLimit = () =>
  ApiQuery({
    name: 'limit',
    required: false,
    description: '최대 반환 건수',
    schema: { ...integer('최대 반환 건수', 5, 1, 20), default: 5 },
  });
export const demoHeaders: ParameterObject[] = [
  {
    in: 'header',
    name: 'X-Demo-Mode',
    required: false,
    description:
      '화면의 오류·로딩 처리를 연습하는 옵션입니다. error는 즉시 500 오류, delay는 기다린 뒤 정상 조회, delay-error는 기다린 뒤 500 오류를 반환합니다. 생략하면 정상 조회합니다.',
    schema: { type: 'string', enum: ['error', 'delay', 'delay-error'] },
  },
  {
    in: 'header',
    name: 'X-Demo-Delay',
    required: false,
    description:
      '기다릴 시간입니다. 단위는 밀리초이며 1000은 1초입니다. 기본 2000, 허용 범위는 100~10000입니다. X-Demo-Mode를 생략해도 입력한 값의 범위는 검사합니다.',
    schema: { type: 'integer', minimum: 100, maximum: 10000, default: 2000 },
  },
];
