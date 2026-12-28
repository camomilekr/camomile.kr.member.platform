import { useRef, useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { ArrowLeft, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { deleteUser } from '@/api/users/api';
import { CamoButton } from '@/components/camo/button';
import { CamoInput } from '@/components/camo/input';
import { CamoLabel } from '@/components/camo/label';
import { CamoTextarea } from '@/components/camo/textarea';
import { ApiError } from '@/types/error';
import type { UserSession } from '@/types/session';

const confirmation = '회원탈퇴';

export function Withdraw({ actor, accessToken, endSession }: UserSession) {
  const navigate = useNavigate();
  const [agreed, setAgreed] = useState(false);
  const [input, setInput] = useState('');
  const [reason, setReason] = useState('');
  const reasonLength = Array.from(reason.trim()).length;
  const validReason =
    reasonLength > 0 &&
    reasonLength <= 1000 &&
    !/[\0\p{Surrogate}]/u.test(reason);
  const submitted = useRef(false);
  const detail = `/users/${actor.userId}`;
  // 본인 탈퇴는 목록·me를 재조회하지 않고 세션과 캐시를 함께 정리합니다.
  // 성공 콜백을 mutation에 두어 처리 중 다른 화면으로 이동해도 정리합니다.
  const withdrawal = useMutation({
    mutationFn: () =>
      deleteUser(accessToken, actor.userId, { reason: reason.trim() }),
    retry: false,
    gcTime: 0,
    onSuccess: () => {
      try {
        sessionStorage.removeItem('member-platform:verification');
      } catch {
        // 브라우저 저장소 사용이 제한돼도 현재 로그인은 종료합니다.
      }
      endSession();
      toast.success('회원탈퇴가 완료되었습니다.');
    },
    onSettled: () => {
      submitted.current = false;
    },
  });
  const error = withdrawal.error;
  const uncertain =
    !!error && (!(error instanceof ApiError) || error.status >= 500);
  const unauthorized = error instanceof ApiError && error.status === 401;
  const blocked = withdrawal.isPending || uncertain || unauthorized;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      submitted.current ||
      blocked ||
      !agreed ||
      input !== confirmation ||
      !validReason
    )
      return;
    submitted.current = true;
    withdrawal.mutate();
  }

  return (
    <div className="mx-auto max-w-xl">
      <title>회원탈퇴 · 카모마일</title>
      <Link
        className="mb-5 inline-flex items-center gap-2 text-sm hover:underline"
        to={detail}
      >
        <ArrowLeft size={16} aria-hidden /> 내 프로필로 돌아가기
      </Link>
      <section
        className="rounded-2xl border bg-white p-5 sm:p-9"
        aria-labelledby="withdraw-title"
      >
        <div className="mb-5 inline-flex rounded-full bg-rose-50 p-3 text-rose-800">
          <TriangleAlert size={24} aria-hidden />
        </div>
        <p className="mb-2 text-xs font-semibold tracking-widest text-[#657767]">
          CLOSE YOUR ACCOUNT
        </p>
        <h1 id="withdraw-title" className="text-2xl font-semibold">
          회원탈퇴
        </h1>
        <p className="mt-3 text-sm leading-6 text-[#657767]">
          탈퇴하시기 전에 아래 내용을 확인해 주세요.
        </p>
        <div className="my-6 rounded-xl bg-[#f5f7f1] p-4 text-sm">
          <p className="font-semibold">탈퇴할 계정</p>
          <p className="mt-2 break-all">
            {actor.name} · {actor.loginId}
          </p>
        </div>
        <ul className="mb-6 list-disc space-y-2 pl-5 text-sm leading-6 text-[#536756]">
          <li>탈퇴하면 로그인과 회원 서비스 이용이 중단됩니다.</li>
          <li>진행 중인 이메일 인증과 비밀번호 재설정도 사용할 수 없습니다.</li>
          <li>
            같은 이메일로 재가입할 수 있지만, 새 계정으로 생성되며 이메일 인증이
            필요합니다.
          </li>
          <li>재가입해도 이전 계정의 정보와 권한은 복구되지 않습니다.</li>
          <li>탈퇴한 계정을 복구하는 기능은 제공하지 않습니다.</li>
        </ul>
        {error && (
          <div
            role="alert"
            className="mb-5 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm leading-6 text-rose-900"
          >
            <p>
              {uncertain
                ? '탈퇴 요청의 처리 결과를 확인할 수 없습니다. 이미 탈퇴가 반영되었을 수 있습니다. 로그인 화면으로 이동해 계정 상태를 확인해 주세요.'
                : unauthorized
                  ? '로그인 세션이 만료되었습니다. 다시 로그인한 후 진행해 주세요.'
                  : error instanceof ApiError
                    ? error.message
                    : ''}
            </p>
            {(uncertain || unauthorized) && (
              <CamoButton
                className="mt-3"
                variant="outline"
                onClick={endSession}
              >
                로그인 화면으로 이동
              </CamoButton>
            )}
          </div>
        )}
        <form onSubmit={submit} aria-busy={withdrawal.isPending}>
          <fieldset disabled={blocked} className="space-y-5">
            <legend className="sr-only">회원탈퇴 최종 확인</legend>
            <div className="space-y-2">
              <CamoLabel htmlFor="withdraw-reason">
                탈퇴 사유 <span className="text-rose-800">(필수)</span>
              </CamoLabel>
              <CamoTextarea
                id="withdraw-reason"
                name="reason"
                rows={4}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                required
                placeholder="탈퇴하시는 이유를 직접 입력해 주세요."
                aria-describedby="withdraw-reason-hint"
                aria-invalid={reasonLength > 1000}
              />
              <p id="withdraw-reason-hint" className="text-xs text-[#657767]">
                앞뒤 공백을 제외한 1~1,000자 · {reasonLength.toLocaleString()} /
                1,000자
              </p>
            </div>
            <label className="flex cursor-pointer items-start gap-3 text-sm leading-6">
              <input
                className="withdraw-consent mt-1 shrink-0 accent-[#355b46]"
                type="checkbox"
                checked={agreed}
                onChange={(event) => setAgreed(event.target.checked)}
                required
              />
              <span>안내사항을 확인했으며, 본인 계정의 탈퇴에 동의합니다.</span>
            </label>
            <div className="space-y-2">
              <CamoLabel htmlFor="withdraw-confirmation">
                확인을 위해 ‘{confirmation}’를 입력해 주세요
              </CamoLabel>
              <CamoInput
                id="withdraw-confirmation"
                name="confirmation"
                autoComplete="off"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                required
                maxLength={20}
                aria-describedby="withdraw-hint"
              />
              <p id="withdraw-hint" className="text-xs text-[#657767]">
                공백 없이 회원탈퇴 네 글자를 입력해 주세요.
              </p>
            </div>
            <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row">
              <CamoButton
                type="button"
                variant="outline"
                className="h-11 shrink-0 sm:flex-1"
                onClick={() => navigate(detail)}
              >
                취소
              </CamoButton>
              <CamoButton
                type="submit"
                variant="destructive"
                className="h-11 shrink-0 sm:flex-1"
                disabled={!agreed || input !== confirmation || !validReason}
              >
                {withdrawal.isPending ? '탈퇴 처리 중…' : '회원탈퇴 확정'}
              </CamoButton>
            </div>
          </fieldset>
        </form>
      </section>
    </div>
  );
}
