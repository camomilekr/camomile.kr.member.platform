import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { ArrowLeft, KeyRound } from 'lucide-react';
import { toast } from 'sonner';
import { useResendVerificationMutation } from '@/api/auth/query';
import {
  useForgotPasswordMutation,
  useResetPasswordMutation,
  useVerifyPasswordMutation,
} from '@/api/password/query';
import { Field, PasswordField } from '@/pages/auth/AuthFields';
import {
  CooldownButton,
  VerificationCountdown,
} from '@/pages/auth/AuthCountdown';
import { CamoInput } from '@/components/camo/input';
import type { Verification, VerifyPasswordResponse } from '@/types/auth';
import { ApiError } from '@/types/error';
import type { UserSession } from '@/types/session';

type Step =
  | { kind: 'request' }
  | { kind: 'verify'; request: Verification }
  | { kind: 'change'; grant: VerifyPasswordResponse };

type ChangePasswordValues = {
  code: string;
  password: string;
  'confirm-password': string;
};

export function ChangePassword({ actor, endSession }: UserSession) {
  const [step, setStep] = useState<Step>({ kind: 'request' });
  const [message, setMessage] = useState('');
  const {
    register,
    handleSubmit,
    reset: resetForm,
    formState: { errors },
  } = useForm<ChangePasswordValues>({
    defaultValues: { code: '', password: '', 'confirm-password': '' },
    shouldUnregister: true,
  });
  const [retryAt, setRetryAt] = useState(0);
  const forgot = useForgotPasswordMutation();
  const resend = useResendVerificationMutation();
  const verify = useVerifyPasswordMutation();
  const reset = useResetPasswordMutation();
  const pending =
    forgot.isPending || resend.isPending || verify.isPending || reset.isPending;
  const detail = `/users/${actor.userId}`;

  function fail(error: Error) {
    if (error instanceof ApiError) {
      if (
        error.code === 'VERIFICATION_EXPIRED' ||
        error.code === 'INVALID_RESET_TOKEN'
      ) {
        resetForm();
        setStep({ kind: 'request' });
        return setMessage(
          '인증이 만료되었습니다. 인증번호를 다시 요청해 주세요.',
        );
      }
      if (error.status === 429 && error.retryAfter) {
        setRetryAt(Date.now() + error.retryAfter * 1000);
        return setMessage('요청 횟수를 초과했습니다.');
      }
      if (error.status < 500) return setMessage(error.message);
    }
    if (step.kind === 'change') {
      resetForm();
      setStep({ kind: 'request' });
      return setMessage(
        '변경 결과를 확인할 수 없습니다. 새 비밀번호로 로그인해 보세요.',
      );
    }
    setMessage('요청에 실패했습니다. 잠시 후 다시 시도해 주세요.');
  }

  function sent(request: Verification) {
    resetForm();
    setStep({ kind: 'verify', request });
    setMessage('');
    toast.success('인증번호를 요청했습니다. 이메일을 확인해 주세요.');
  }

  function submit(values: ChangePasswordValues) {
    if (pending || retryAt > Date.now()) return;
    setMessage('');
    if (step.kind === 'request') {
      forgot.mutate(
        { loginId: actor.loginId },
        { onSuccess: sent, onError: fail },
      );
    } else if (step.kind === 'verify') {
      verify.mutate(
        {
          verificationId: step.request.verificationId,
          code: values.code,
        },
        {
          onSuccess: (grant) => {
            forgot.reset();
            resend.reset();
            resetForm();
            setStep({ kind: 'change', grant });
          },
          onError: fail,
          onSettled: () => verify.reset(),
        },
      );
    } else {
      const newPassword = values.password;
      reset.mutate(
        { resetToken: step.grant.resetToken, newPassword },
        {
          onSuccess: () => {
            endSession();
            toast.success(
              '비밀번호가 변경되었습니다. 새 비밀번호로 로그인해 주세요.',
            );
          },
          onError: fail,
          onSettled: () => reset.reset(),
        },
      );
    }
  }

  return (
    <div className="mx-auto max-w-lg">
      <Link className="back-link" to={detail}>
        <ArrowLeft size={15} />
        사용자 상세로 돌아가기
      </Link>
      <section className="rounded-2xl border bg-white px-6 py-9 sm:px-14 sm:py-12">
        <div className="form-icon">
          <KeyRound size={25} />
        </div>
        <div className="form-heading">
          <span className="eyebrow">ACCOUNT SECURITY</span>
          <h2>비밀번호 변경</h2>
          <p className="break-all">{actor.loginId}</p>
        </div>
        {message && (
          <p role="alert" className="form-error">
            {message}
          </p>
        )}
        <form
          noValidate
          onSubmit={(event) => void handleSubmit(submit)(event)}
          className="auth-form"
        >
          <fieldset disabled={pending}>
            {step.kind === 'request' && (
              <p className="text-sm leading-6">
                등록된 이메일로 6자리 인증번호를 받아 본인 확인을 진행합니다.
              </p>
            )}
            {step.kind === 'verify' && (
              <Field
                label="이메일 인증번호"
                id="code"
                hint="가장 최근에 받은 인증번호를 입력해 주세요."
                error={errors.code?.message}
              >
                <CamoInput
                  key={step.request.resendAvailableAt}
                  className="code-input"
                  id="code"
                  {...register('code', {
                    required: '인증번호를 입력해 주세요.',
                    pattern: {
                      value: /^[0-9]{6}$/,
                      message: '인증번호는 숫자 6자리로 입력해 주세요.',
                    },
                  })}
                  aria-invalid={!!errors.code}
                  aria-describedby={
                    errors.code ? 'code-hint code-error' : 'code-hint'
                  }
                  required
                  pattern="[0-9]{6}"
                  maxLength={6}
                  placeholder="000000"
                  autoComplete="one-time-code"
                  inputMode="numeric"
                />
              </Field>
            )}
            {step.kind === 'change' && (
              <>
                <PasswordField
                  fresh
                  label="새 비밀번호"
                  inputProps={register('password', {
                    required: '새 비밀번호를 입력해 주세요.',
                    validate: (value) => {
                      const length = Array.from(value).length;
                      return (
                        (length >= 15 && length <= 128) ||
                        '비밀번호를 15~128자로 입력해 주세요.'
                      );
                    },
                    deps: ['confirm-password'],
                  })}
                  error={errors.password?.message}
                />
                <PasswordField
                  id="confirm-password"
                  label="새 비밀번호 확인"
                  inputProps={register('confirm-password', {
                    required: '새 비밀번호 확인을 입력해 주세요.',
                    validate: (value, values) =>
                      value === values.password ||
                      '비밀번호가 일치하지 않습니다.',
                  })}
                  error={errors['confirm-password']?.message}
                />
                <p className="text-xs text-muted-foreground">
                  변경 후 새 비밀번호로 다시 로그인해야 합니다.
                </p>
              </>
            )}
            <CooldownButton
              key={retryAt}
              retryAt={retryAt}
              className="auth-submit"
              type="submit"
            >
              {pending
                ? '처리 중…'
                : step.kind === 'request'
                  ? '인증번호 받기'
                  : step.kind === 'verify'
                    ? '인증번호 확인'
                    : '비밀번호 변경'}
            </CooldownButton>
          </fieldset>
          {step.kind === 'verify' && (
            <VerificationCountdown
              key={step.request.resendAvailableAt}
              verification={step.request}
              retryAt={retryAt}
              disabled={pending}
              onResend={() =>
                resend.mutate(
                  { verificationId: step.request.verificationId },
                  { onSuccess: sent, onError: fail },
                )
              }
            />
          )}
        </form>
      </section>
    </div>
  );
}
