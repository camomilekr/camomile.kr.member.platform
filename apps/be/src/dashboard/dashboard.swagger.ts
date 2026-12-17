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
    totalUsers: integer('전체 미탈퇴 회원 수', 120),
    todayRegistrations: integer('오늘 가입 수', 2),
    yesterdayRegistrations: integer('어제 가입 수', 1),
    monthlyRegistrations: integer('이번 달 가입 수', 27),
    todayLoginUsers: integer('마지막 로그인이 오늘인 회원 수 (회원별 1회)', 16),
    totalAdmins: integer('모든 상태의 관리자 수', 3),
  }),
  StatusCount: object({
    status: member.status,
    count: integer('해당 상태 회원 수', 100),
  }),
  StatusDistribution: object({
    total: integer('세 상태 회원 수 합계', 120),
    items: {
      ...list('인증 대기, 활성, 정지 순서로 항상 3개', 'StatusCount', [
        { status: 'CREATED', count: 12 },
        { status: 'ACTIVE', count: 100 },
        { status: 'PAUSED', count: 8 },
      ]),
      minItems: 3,
      maxItems: 3,
    },
  }),
  DailyCount: object({
    date: text('서울 기준 가입일', '2026-12-11', { format: 'date' }),
    count: integer('당일 가입 수', 1),
  }),
  Registrations: object({
    days,
    startDate: text('시작일 (포함)', '2026-12-11', { format: 'date' }),
    endDate: text('종료일 (오늘 포함)', '2026-12-17', { format: 'date' }),
    total: integer('기간 내 가입 수 합계', 9),
    items: list('시작일부터 하루에 한 항목씩 오름차순', 'DailyCount', daily),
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
      '즉시 500, 지연 후 조회, 지연 후 500 중 선택. 생략하면 정상 조회',
    schema: { type: 'string', enum: ['error', 'delay', 'delay-error'] },
  },
  {
    in: 'header',
    name: 'X-Demo-Delay',
    required: false,
    description: '지연 시간(ms). 모드와 무관하게 범위 검사',
    schema: { type: 'integer', minimum: 100, maximum: 10000, default: 2000 },
  },
];
