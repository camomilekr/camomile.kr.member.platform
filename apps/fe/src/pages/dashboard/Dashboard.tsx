import { useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { ArrowUpRight, RefreshCw } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from 'recharts';
import {
  useDashboardSummaryQuery,
  useDashboardUserStatusQuery,
  useDashboardRegistrationsQuery,
  useDashboardRecentUsersQuery,
  useDashboardRecentLoginsQuery,
} from '@/api/dashboard/query';
import { CamoButton } from '@/components/camo/button';
import {
  CamoChartContainer,
  CamoChartTooltip,
  CamoChartTooltipContent,
} from '@/components/camo/chart';
import type {
  DashboardRegistrationQuery,
  DashboardRecentUser,
  DashboardRecentLogin,
} from '@/types/dashboard';
import { type UserSession } from '@/pages/users/Profile';
import { RequestError } from '@/pages/users/RequestError';
import { UserHeading } from '@/pages/users/UserHeading';
import './dashboard.css';

const number = (value: number) => value.toLocaleString('ko-KR');
const labels = { CREATED: '인증 대기', ACTIVE: '활성', PAUSED: '정지' };
const colors = { CREATED: '#c19a4c', ACTIVE: '#355b46', PAUSED: '#a57778' };
const dateTime = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const dayKey = (value: string) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(value));

export function Dashboard({ accessToken }: UserSession) {
  return (
    <div className="dashboard">
      <title>대시보드 · 카모마일</title>
      <UserHeading
        title="회원 대시보드"
        eyebrow="MEMBER INSIGHTS"
        description="함께하는 회원들의 흐름을 한눈에 살펴보세요."
      />
      <div className="dashboard-intro">
        <span className="dashboard-live-dot" />
        서울 시간 기준 · 탈퇴 회원 제외
        <span>영역별로 새로고침할 수 있습니다</span>
      </div>
      <div className="dashboard-grid">
        <Summary accessToken={accessToken} />
        <Registrations accessToken={accessToken} />
        <UserStatus accessToken={accessToken} />
        <Recent accessToken={accessToken} kind="users" />
        <Recent accessToken={accessToken} kind="logins" />
      </div>
    </div>
  );
}

type QueryState = {
  isPending: boolean;
  isFetching: boolean;
  error: Error | null;
  refetch: () => unknown;
};
function Panel({
  title,
  subtitle,
  query,
  controls,
  children,
  wide = false,
}: {
  title: string;
  subtitle: string;
  query: QueryState;
  controls?: ReactNode;
  children: ReactNode;
  wide?: boolean;
}) {
  const heading = useId();
  return (
    <section
      className={`dashboard-panel${wide ? ' dashboard-wide' : ''}`}
      aria-labelledby={heading}
    >
      <header className="dashboard-panel-heading">
        <div>
          <h2 id={heading}>{title}</h2>
          <p>{subtitle}</p>
        </div>
        <div className="dashboard-controls">
          {controls}
          <CamoButton
            variant="ghost"
            size="icon"
            aria-label={`${title} 새로고침`}
            disabled={query.isFetching}
            onClick={() => {
              void query.refetch();
            }}
          >
            <RefreshCw
              className={query.isFetching ? 'dashboard-spinning' : ''}
              size={15}
            />
          </CamoButton>
        </div>
      </header>
      <div aria-busy={query.isFetching}>
        {query.error ? (
          <RequestError
            error={query.error}
            retry={() => {
              void query.refetch();
            }}
          />
        ) : query.isPending ? (
          <div className="dashboard-loading" role="status">
            <div />
            <div />
            <div />
            <span>통계를 불러오고 있습니다…</span>
          </div>
        ) : (
          children
        )}
      </div>
    </section>
  );
}

function Summary({ accessToken }: { accessToken: string }) {
  const query = useDashboardSummaryQuery(accessToken);
  const data = query.data;
  const roles = data
    ? [
        {
          name: '일반 회원',
          count: data.totalUsers - data.totalAdmins,
          fill: '#355b46',
        },
        { name: '관리자', count: data.totalAdmins, fill: '#c19a4c' },
      ]
    : [];
  return (
    <Panel
      wide
      title="회원 요약"
      subtitle="전체 회원과 오늘의 활동"
      query={query}
    >
      {data && (
        <div className="dashboard-summary">
          <div className="dashboard-role-chart">
            {data.totalUsers > 0 ? (
              <CamoChartContainer
                className="dashboard-donut"
                config={{ count: { label: '회원 수' } }}
                aria-label="전체 회원의 권한별 분포"
              >
                <PieChart>
                  <Pie
                    data={roles}
                    dataKey="count"
                    nameKey="name"
                    innerRadius="65%"
                    outerRadius="90%"
                    paddingAngle={3}
                    isAnimationActive={false}
                  />
                  <CamoChartTooltip
                    content={<CamoChartTooltipContent nameKey="name" />}
                  />
                </PieChart>
              </CamoChartContainer>
            ) : (
              <div className="dashboard-zero-ring" />
            )}
            <div className="dashboard-donut-label">
              <span>전체 회원</span>
              <strong>
                {number(data.totalUsers)}
                <small>명</small>
              </strong>
            </div>
          </div>
          <div className="dashboard-summary-content">
            <dl className="dashboard-role-legend">
              {roles.map((role) => (
                <div key={role.name}>
                  <dt>
                    <i style={{ background: role.fill }} />
                    {role.name}
                  </dt>
                  <dd>{number(role.count)}명</dd>
                </div>
              ))}
            </dl>
            <dl className="dashboard-metrics">
              {[
                ['오늘 가입', data.todayRegistrations],
                ['어제 가입', data.yesterdayRegistrations],
                ['이번 달 가입', data.monthlyRegistrations],
                ['오늘 로그인', data.todayLoginUsers],
              ].map(([label, count]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>
                    {number(Number(count))}
                    <small>명</small>
                  </dd>
                </div>
              ))}
            </dl>
            <p className="dashboard-note">
              로그인은 회원별 마지막 로그인 시각을 기준으로 한 번만 집계합니다.
            </p>
          </div>
        </div>
      )}
    </Panel>
  );
}

function Registrations({ accessToken }: { accessToken: string }) {
  const [days, setDays] =
    useState<NonNullable<DashboardRegistrationQuery['days']>>(7);
  const query = useDashboardRegistrationsQuery(accessToken, { days });
  const data = query.data;
  const gradient = useId().replace(/:/g, '');
  return (
    <Panel
      title="가입 추이"
      subtitle="날짜별 신규 회원 수"
      query={query}
      controls={
        <label className="dashboard-select-label">
          <span className="sr-only">가입 추이 조회 기간</span>
          <select
            value={days}
            onChange={(event) =>
              setDays(Number(event.target.value) as typeof days)
            }
          >
            {[7, 14, 30, 90].map((n) => (
              <option key={n} value={n}>
                최근 {n}일
              </option>
            ))}
          </select>
        </label>
      }
    >
      {data && (
        <>
          <div className="dashboard-chart-caption">
            <strong>
              {number(data.total)}
              <small>명 가입</small>
            </strong>
            <span>
              {data.startDate} — {data.endDate}
            </span>
          </div>
          <CamoChartContainer
            className="dashboard-chart"
            config={{ count: { label: '가입 회원', color: '#355b46' } }}
            aria-label={`최근 ${days}일 가입 추이`}
          >
            <AreaChart
              data={data.items}
              margin={{ top: 12, right: 12, bottom: 0, left: -24 }}
            >
              <defs>
                <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#6b8b71" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="#6b8b71" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} strokeDasharray="3 5" />
              <XAxis
                dataKey="date"
                tickFormatter={(value: string) =>
                  value.slice(5).replace('-', '/')
                }
                minTickGap={24}
                tickLine={false}
                axisLine={false}
              />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
              <CamoChartTooltip content={<CamoChartTooltipContent />} />
              <Area
                type="linear"
                dataKey="count"
                stroke="#355b46"
                strokeWidth={2.5}
                fill={`url(#${gradient})`}
                isAnimationActive={false}
              />
            </AreaChart>
          </CamoChartContainer>
          {data.total === 0 && (
            <p className="dashboard-note">이 기간에 가입한 회원이 없습니다.</p>
          )}
          <details className="dashboard-data">
            <summary>날짜별 수치 보기</summary>
            <dl>
              {data.items.map((item) => (
                <div key={item.date}>
                  <dt>{item.date}</dt>
                  <dd>{number(item.count)}명</dd>
                </div>
              ))}
            </dl>
          </details>
        </>
      )}
    </Panel>
  );
}

function UserStatus({ accessToken }: { accessToken: string }) {
  const query = useDashboardUserStatusQuery(accessToken);
  const data = query.data;
  const items = data?.items.map((item) => ({
    ...item,
    name: labels[item.status],
    fill: colors[item.status],
  }));
  return (
    <Panel
      title="회원 상태 분포"
      subtitle="인증 대기 · 활성 · 정지"
      query={query}
    >
      {data && (
        <>
          <div className="dashboard-chart-caption">
            <strong>
              {number(data.total)}
              <small>명</small>
            </strong>
            <span>전체 상태 포함</span>
          </div>
          <CamoChartContainer
            className="dashboard-chart"
            config={{ count: { label: '회원 수' } }}
            aria-label="회원 상태별 인원"
          >
            <BarChart
              data={items}
              layout="vertical"
              margin={{ top: 12, right: 24, bottom: 0, left: 0 }}
            >
              <CartesianGrid horizontal={false} strokeDasharray="3 5" />
              <XAxis
                type="number"
                allowDecimals={false}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                type="category"
                dataKey="name"
                width={65}
                tickLine={false}
                axisLine={false}
              />
              <CamoChartTooltip content={<CamoChartTooltipContent />} />
              <Bar
                dataKey="count"
                barSize={25}
                radius={[0, 5, 5, 0]}
                isAnimationActive={false}
              />
            </BarChart>
          </CamoChartContainer>
          <dl className="dashboard-status-legend">
            {items?.map((item) => (
              <div key={item.status}>
                <dt>
                  <i style={{ background: item.fill }} />
                  {item.name}
                </dt>
                <dd>
                  {number(item.count)}명{' '}
                  <span>
                    {data.total
                      ? Math.round((item.count / data.total) * 100)
                      : 0}
                    %
                  </span>
                </dd>
              </div>
            ))}
          </dl>
          {data.total === 0 && (
            <p className="dashboard-note">집계할 회원이 없습니다.</p>
          )}
        </>
      )}
    </Panel>
  );
}

function Recent({
  accessToken,
  kind,
}: {
  accessToken: string;
  kind: 'users' | 'logins';
}) {
  // 서로 다른 컴포넌트로 분리해 선택하지 않은 API는 호출하지 않습니다.
  return kind === 'users' ? (
    <RecentUsers accessToken={accessToken} />
  ) : (
    <RecentLogins accessToken={accessToken} />
  );
}
function RecentUsers({ accessToken }: { accessToken: string }) {
  const [limit, setLimit] = useState(5);
  const query = useDashboardRecentUsersQuery(accessToken, { limit });
  return (
    <RecentPanel
      query={query}
      items={query.data?.items}
      kind="users"
      limit={limit}
      setLimit={setLimit}
    />
  );
}
function RecentLogins({ accessToken }: { accessToken: string }) {
  const [limit, setLimit] = useState(5);
  const query = useDashboardRecentLoginsQuery(accessToken, { limit });
  return (
    <RecentPanel
      query={query}
      items={query.data?.items}
      kind="logins"
      limit={limit}
      setLimit={setLimit}
    />
  );
}
function RecentPanel({
  query,
  items,
  kind,
  limit,
  setLimit,
}: {
  query: QueryState;
  items?: (DashboardRecentUser | DashboardRecentLogin)[];
  kind: 'users' | 'logins';
  limit: number;
  setLimit: (value: number) => void;
}) {
  const title = kind === 'users' ? '최근 가입 회원' : '최근 로그인 회원';
  const timestamp = (user: DashboardRecentUser | DashboardRecentLogin) =>
    'createdAt' in user ? user.createdAt : user.lastLoginAt;
  const counts = new Map<string, number>();
  items?.forEach((user) => {
    const date = dayKey(timestamp(user));
    counts.set(date, (counts.get(date) ?? 0) + 1);
  });
  const chart = [...counts]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, count]) => ({ date, count }));
  return (
    <Panel
      title={title}
      subtitle={`최근 ${limit}명 목록의 날짜별 분포`}
      query={query}
      controls={
        <label className="dashboard-select-label">
          <span className="sr-only">{title} 표시 인원</span>
          <select
            value={limit}
            onChange={(event) => setLimit(Number(event.target.value))}
          >
            {[5, 10, 20].map((n) => (
              <option key={n} value={n}>
                {n}명
              </option>
            ))}
          </select>
        </label>
      }
    >
      {items?.length ? (
        <>
          <CamoChartContainer
            className="dashboard-chart dashboard-recent-chart"
            config={{ count: { label: '목록 내 회원 수', color: '#6b8b71' } }}
            aria-label={`${title} 목록의 날짜별 회원 수`}
          >
            <BarChart
              data={chart}
              margin={{ top: 12, right: 12, bottom: 0, left: -24 }}
            >
              <CartesianGrid vertical={false} strokeDasharray="3 5" />
              <XAxis
                dataKey="date"
                tickFormatter={(value: string) =>
                  value.slice(5).replace('-', '/')
                }
                minTickGap={20}
                tickLine={false}
                axisLine={false}
              />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
              <CamoChartTooltip content={<CamoChartTooltipContent />} />
              <Bar
                dataKey="count"
                fill="#6b8b71"
                maxBarSize={34}
                radius={[4, 4, 0, 0]}
                isAnimationActive={false}
              />
            </BarChart>
          </CamoChartContainer>
          <p className="dashboard-note">
            위 차트는 조회된 {items.length}명만 표시합니다.
            {kind === 'logins'
              ? ' 회원별 마지막 로그인 기준이며 접속 중인 인원이 아닙니다.'
              : ''}
          </p>
          <ol className="dashboard-members">
            {items.map((user) => (
              <li key={user.userId}>
                <Link to={`/users/${user.userId}`}>
                  <span className="dashboard-avatar" aria-hidden>
                    {Array.from(user.name.trim())[0]}
                  </span>
                  <span className="dashboard-member-name">
                    <strong>{user.name}</strong>
                    <span title={user.loginId}>{user.loginId}</span>
                  </span>
                  <span className="dashboard-member-time">
                    <time dateTime={timestamp(user)}>
                      {dateTime.format(new Date(timestamp(user)))}
                    </time>
                    <span>
                      {user.role === 'ADMIN' ? '관리자' : '일반 회원'} ·{' '}
                      {labels[user.status]}
                    </span>
                  </span>
                  <ArrowUpRight size={14} aria-hidden />
                </Link>
              </li>
            ))}
          </ol>
        </>
      ) : (
        items && (
          <p className="dashboard-empty" role="status">
            {kind === 'users'
              ? '가입한 회원이 없습니다.'
              : '로그인 기록이 있는 회원이 없습니다.'}
          </p>
        )
      )}
    </Panel>
  );
}
