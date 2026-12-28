import { ChevronLeft, ChevronRight, Search, SearchX } from 'lucide-react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useUsersQuery } from '@/api/users/query';
import { CamoButton } from '@/components/camo/button';
import { CamoInput } from '@/components/camo/input';
import {
  CamoTable,
  CamoTableHeader,
  CamoTableBody,
  CamoTableRow,
  CamoTableHead,
  CamoTableCell,
} from '@/components/camo/table';
import { Avatar, Status } from './Profile';
import type { UserSession } from '@/types/session';
import { UserHeading } from './UserHeading';
import { EditUser } from './EditUser';
import { RequestError } from './RequestError';

const limit = 10;

export function UserList(session: UserSession) {
  const navigate = useNavigate();
  const { search } = useLocation();
  const [params, setParams] = useSearchParams();
  const raw = params.get('page') ?? '';
  const page =
    /^[1-9]\d*$/.test(raw) && Number(raw) <= 21474836 ? Number(raw) : 1;
  const keyword = params.get('keyword')?.trim() ?? '';
  const { data, error, refetch } = useUsersQuery(session.accessToken, {
    page,
    limit,
    keyword,
  });

  function show(nextPage: number, term = keyword) {
    const next = new URLSearchParams();
    if (term) next.set('keyword', term);
    if (nextPage > 1) next.set('page', String(nextPage));
    setParams(next);
  }

  return (
    <>
      <UserHeading
        title="사용자 관리"
        eyebrow="MEMBER DIRECTORY"
        description={
          session.actor.role === 'ADMIN'
            ? '모든 상태의 사용자를 조회하고 수정할 수 있습니다.'
            : '활성 사용자만 조회할 수 있습니다.'
        }
      />
      <section className="overflow-hidden rounded-2xl border bg-white">
        <div className="flex flex-wrap items-center gap-3 p-4 sm:p-5">
          <h2 className="font-semibold">
            {keyword ? '검색 결과' : '사용자 목록'}
          </h2>
          {data && (
            <span
              role="status"
              className="rounded-md bg-[#eaf0e8] px-2 py-1 text-xs font-semibold text-[#355b46]"
            >
              {data.total.toLocaleString()}명
            </span>
          )}
          {(keyword || page > 1) && (
            <CamoButton
              variant="link"
              className="ml-auto sm:ml-0"
              onClick={() => show(1, '')}
            >
              전체 보기
            </CamoButton>
          )}
          <form
            role="search"
            className="flex w-full gap-2 sm:ml-auto sm:w-auto"
            onSubmit={(event) => {
              event.preventDefault();
              show(
                1,
                String(new FormData(event.currentTarget).get('keyword')).trim(),
              );
            }}
          >
            <div className="relative flex-1">
              <Search className="absolute top-3.5 left-3 size-4 text-[#829284]" />
              <CamoInput
                key={search}
                name="keyword"
                type="search"
                defaultValue={keyword}
                maxLength={500}
                aria-label="이메일, 이름, 전화번호 검색"
                placeholder="이메일, 이름, 전화번호 검색"
                className="pl-9 sm:w-72"
              />
            </div>
            <CamoButton className="h-11 px-5">검색</CamoButton>
          </form>
        </div>
        <CamoTable aria-label="사용자 목록">
          <CamoTableHeader className="border-t bg-[#f5f7f1]">
            <CamoTableRow className="[&>th]:px-2 sm:[&>th]:px-5 [&>th]:text-xs [&>th]:text-[#445d4c]">
              <CamoTableHead>사용자</CamoTableHead>
              <CamoTableHead className="hidden sm:table-cell">
                전화번호
              </CamoTableHead>
              <CamoTableHead className="hidden md:table-cell">
                권한
              </CamoTableHead>
              <CamoTableHead>상태</CamoTableHead>
              <CamoTableHead className="hidden lg:table-cell">
                가입일
              </CamoTableHead>
              <CamoTableHead className="text-right">관리</CamoTableHead>
            </CamoTableRow>
          </CamoTableHeader>
          <CamoTableBody>
            {!error &&
              data?.items.map((user) => {
                const path = `/users/${user.userId}`;
                return (
                  <CamoTableRow
                    key={user.userId}
                    className="cursor-pointer border-[#edf0e9] text-[#445d4c] hover:bg-[#eaf0e8]/50 [&>td]:px-2 sm:[&>td]:px-5 [&>td]:py-3"
                    onClick={() => navigate(path, { state: { search } })}
                  >
                    <CamoTableCell>
                      <Link
                        to={path}
                        state={{ search }}
                        onClick={(event) => event.stopPropagation()}
                        className="flex items-center gap-3 hover:underline"
                      >
                        <span className="hidden sm:block">
                          <Avatar user={user} />
                        </span>
                        <span className="grid w-[calc(100vw-14rem)] min-w-24 max-w-52 gap-0.5 sm:w-44 lg:w-52 xl:w-72 xl:max-w-72">
                          <span className="truncate font-semibold text-foreground">
                            {user.name}
                          </span>
                          <span className="truncate text-xs text-[#657767]">
                            {user.loginId}
                          </span>
                        </span>
                      </Link>
                    </CamoTableCell>
                    <CamoTableCell className="hidden sm:table-cell">
                      {user.phone}
                    </CamoTableCell>
                    <CamoTableCell className="hidden text-xs font-medium md:table-cell">
                      {user.role}
                    </CamoTableCell>
                    <CamoTableCell>
                      <Status status={user.status} />
                    </CamoTableCell>
                    <CamoTableCell className="hidden lg:table-cell">
                      {new Date(user.createdAt).toLocaleDateString('ko-KR')}
                    </CamoTableCell>
                    <CamoTableCell
                      className="text-right"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <EditUser inList user={user} session={session} />
                    </CamoTableCell>
                  </CamoTableRow>
                );
              })}
          </CamoTableBody>
        </CamoTable>
        {error ? (
          <RequestError error={error} retry={refetch} />
        ) : !data ? (
          <p role="status" className="py-16 text-center text-sm">
            불러오는 중…
          </p>
        ) : !data.items.length ? (
          <div
            className="py-16 text-center text-sm text-[#657767]"
            role="status"
          >
            <SearchX className="mx-auto mb-3" />
            {data.total ? (
              <CamoButton variant="link" onClick={() => show(1)}>
                첫 페이지로 이동
              </CamoButton>
            ) : keyword ? (
              '검색 결과가 없습니다.'
            ) : (
              '사용자가 없습니다.'
            )}
          </div>
        ) : (
          <Pagination
            page={page}
            pages={Math.ceil(data.total / data.limit)}
            show={show}
          />
        )}
      </section>
    </>
  );
}

function Pagination({
  page,
  pages,
  show,
}: {
  page: number;
  pages: number;
  show: (page: number) => void;
}) {
  const start = Math.max(1, Math.min(page - 2, pages - 4));
  return (
    <nav
      aria-label="페이지 이동"
      className="flex items-center justify-center gap-1 border-t p-4"
    >
      <CamoButton
        variant="ghost"
        size="icon"
        aria-label="이전 페이지"
        disabled={page <= 1}
        onClick={() => show(page - 1)}
      >
        <ChevronLeft />
      </CamoButton>
      {Array.from(
        { length: Math.min(5, pages) },
        (_, index) => start + index,
      ).map((n) => (
        <CamoButton
          key={n}
          variant="ghost"
          size="icon"
          aria-current={page === n ? 'page' : undefined}
          className="aria-[current=page]:bg-primary aria-[current=page]:text-white"
          onClick={() => show(n)}
        >
          {n}
        </CamoButton>
      ))}
      <CamoButton
        variant="ghost"
        size="icon"
        aria-label="다음 페이지"
        disabled={page >= pages}
        onClick={() => show(page + 1)}
      >
        <ChevronRight />
      </CamoButton>
    </nav>
  );
}
