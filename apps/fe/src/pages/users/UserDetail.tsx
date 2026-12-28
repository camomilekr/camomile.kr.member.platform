import { UserHeading } from './UserHeading';
import { ArrowLeft } from 'lucide-react';
import { Link, useLocation, useParams } from 'react-router';
import { useUserQuery } from '@/api/users/query';
import { CamoButton } from '@/components/camo/button';
import { Avatar, Status } from './Profile';
import type { UserSession } from '@/types/session';
import { EditUser } from './EditUser';
import { RequestError } from './RequestError';

function date(value: string | null) {
  return value ? new Date(value).toLocaleString('ko-KR') : '해당 없음';
}

export function UserDetail(session: UserSession) {
  const { userId = '' } = useParams();
  const { state } = useLocation();
  const id =
    /^[1-9]\d*$/.test(userId) && Number(userId) <= 2147483647
      ? Number(userId)
      : 0;
  const { data: user, error, refetch } = useUserQuery(session.accessToken, id);
  const search = typeof state?.search === 'string' ? state.search : '';
  return (
    <div className="mx-auto max-w-3xl">
      <Link
        to={{ pathname: '/users', search }}
        className="mb-5 inline-flex items-center gap-2 text-sm text-[#445d4c] hover:underline"
      >
        <ArrowLeft size={16} />
        사용자 목록
      </Link>
      <UserHeading title="사용자 상세" eyebrow="MEMBER PROFILE" />
      {!id ? (
        <p role="alert">잘못된 사용자 번호입니다.</p>
      ) : error ? (
        <RequestError error={error} retry={refetch} />
      ) : !user ? (
        <p role="status">불러오는 중…</p>
      ) : (
        <section className="rounded-2xl border bg-white">
          <div className="flex flex-wrap items-center gap-3 border-b p-6">
            <Avatar user={user} />
            <h2 className="mr-auto text-lg font-bold break-all">{user.name}</h2>
            {user.userId === session.actor.userId && (
              <CamoButton variant="outline" asChild>
                <Link to="/users/me/password">비밀번호 변경</Link>
              </CamoButton>
            )}
            <EditUser key={user.userId} session={session} user={user} />
          </div>
          <dl className="grid gap-6 p-6 text-sm sm:grid-cols-2">
            {Object.entries({
              '사용자 번호': user.userId,
              상태: <Status status={user.status} />,
              이메일: user.loginId,
              전화번호: user.phone,
              권한: user.role,
              '가입 일시': date(user.createdAt),
              '수정 일시': date(user.updatedAt),
              '탈퇴 일시': date(user.deletedAt),
            }).map(([label, value]) => (
              <div key={label}>
                <dt className="mb-1.5 text-[#657767]">{label}</dt>
                <dd className="font-medium break-all">{value}</dd>
              </div>
            ))}
          </dl>
          {user.userId === session.actor.userId && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t p-6 text-sm">
              <p className="text-[#657767]">
                더 이상 서비스를 이용하지 않으시나요?
              </p>
              <CamoButton variant="link" className="text-rose-800" asChild>
                <Link to="/users/me/withdraw">회원탈퇴</Link>
              </CamoButton>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
