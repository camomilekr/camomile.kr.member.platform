import { startTransition, useEffect, useRef, useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import {
  Link,
  Navigate,
  Outlet,
  useLocation,
  useNavigate,
  useOutletContext,
  useSearchParams,
} from 'react-router';
import { useSession } from '@/hooks/useSession';
import { getSafeRedirect, withRedirect } from '@/router/redirect';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Flower2,
  KeyRound,
  LoaderCircle,
  LockKeyhole,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { CamoInput } from '@/components/camo/input';
import { Botanical } from './Botanical';
import {
  DesktopCredentials,
  type DesktopCredentialsValues,
} from './DesktopCredentials';
import { Field, PasswordField } from './AuthFields';
import {
  activate,
  login,
  logout,
  register as registerAccount,
  resendVerification,
} from '@/api/auth/api';
import {
  forgotPassword,
  resetPassword,
  verifyPassword,
} from '@/api/password/api';
import { ApiError } from '@/types/error';
import type {
  AuthenticatedResponse,
  User,
  Verification,
  VerifyPasswordResponse,
} from '@/types/auth';
import { CooldownButton, VerificationCountdown } from './AuthCountdown';
import './auth.css';

type PendingVerification = Verification & {
  purpose: 'activation' | 'password';
};
const storageKey = 'member-platform:verification';
function restoreVerification(): PendingVerification | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null');
    if (
      value &&
      ['activation', 'password'].includes(value.purpose) &&
      typeof value.verificationId === 'string' &&
      typeof value.resendAvailableAt === 'string' &&
      Date.parse(value.expiresAt) > Date.now()
    )
      return value;
  } catch {
    /* Storage may be unavailable. The flow can still run in memory. */
  }
  return null;
}
const content: Record<
  string,
  { eyebrow: string; title: string; description: string }
> = {
  '/login': {
    eyebrow: 'WELCOME BACK',
    title: '다시 만나 반가워요',
    description: '나를 위한 작은 공간, 카모마일에 로그인하세요.',
  },
  '/signup': {
    eyebrow: 'YOUR NEW BEGINNING',
    title: '우리, 처음 만나요',
    description: '간단한 가입으로 카모마일과 함께 시작하세요.',
  },
  '/forgot-password': {
    eyebrow: 'LET’S FIND YOUR WAY',
    title: '비밀번호를 잊으셨나요?',
    description: '가입한 이메일로 비밀번호 재설정을 도와드릴게요.',
  },
  '/verify-email': {
    eyebrow: 'ONE MORE STEP',
    title: '이메일을 확인해 주세요',
    description: '이메일로 받은 6자리 인증번호를 입력해 주세요.',
  },
  '/reset-password': {
    eyebrow: 'A FRESH START',
    title: '새 비밀번호를 설정하세요',
    description: '다시 편안하게 시작할 수 있도록 도와드릴게요.',
  },
  '/account': {
    eyebrow: 'WELCOME HOME',
    title: '로그인되었습니다',
    description: '카모마일에 오신 것을 환영합니다.',
  },
};

export function AuthPages() {
  const { state, authenticate, endSession } = useSession();
  const member = state.status === 'authenticated' ? state.member : null;
  const setMember = (value: AuthenticatedResponse | null) => {
    if (value) authenticate(value);
    else endSession();
  };
  const location = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const redirect = getSafeRedirect(params.get('redirect'));
  const navigateAuth = (target: string) =>
    navigate(withRedirect(target, redirect));
  const [verification, setVerificationState] =
    useState<PendingVerification | null>(restoreVerification);
  const [reset, setReset] = useState<VerifyPasswordResponse | null>(null);
  const [notice, setNotice] = useState('');
  const path = location.pathname;
  const setVerification = (value: PendingVerification | null) => {
    setVerificationState(value);
    try {
      if (value)
        sessionStorage.setItem(
          storageKey,
          JSON.stringify({
            purpose: value.purpose,
            verificationId: value.verificationId,
            expiresAt: value.expiresAt,
            resendAvailableAt: value.resendAvailableAt,
          }),
        );
      else sessionStorage.removeItem(storageKey);
    } catch {
      /* Keep working without storage. */
    }
  };
  if (!content[path])
    return <Navigate to={withRedirect('/login', redirect)} replace />;
  if (path === '/verify-email' && !verification)
    return <Navigate to={withRedirect('/login', redirect)} replace />;
  if (path === '/reset-password' && !reset)
    return <Navigate to={withRedirect('/forgot-password', redirect)} replace />;
  if (path === '/account' && !member)
    return <Navigate to={withRedirect('/login', redirect)} replace />;
  const move = (target: string) =>
    startTransition(() => {
      setNotice('');
      setVerification(null);
      setReset(null);
      navigateAuth(target);
    });
  return (
    <div className="auth-shell">
      <title>{`${content[path].title} · 카모마일`}</title>
      <aside className="auth-story">
        <Link
          className="brand"
          to={withRedirect('/login', redirect)}
          onClick={(event) => {
            event.preventDefault();
            move('/login');
          }}
          aria-label="카모마일 로그인"
        >
          <Flower2 size={31} strokeWidth={1.5} />
          <span>
            camomile<span className="brand-dot">.</span>
          </span>
        </Link>
        <div className="story-copy">
          <span className="story-tag">
            <span /> A LITTLE SPACE FOR YOU
          </span>
          <h1>
            당신의 일상에,
            <br />
            조금 더 편안하게.
          </h1>
          <p>
            새로운 시작도, 다시 돌아오는 순간도.
            <br />
            카모마일에서 당신의 이야기를 이어가세요.
          </p>
        </div>
        <Botanical />
        <div className="story-footer">
          <span>작은 연결이 만드는 더 나은 일상</span>
          <span>EST. 2026</span>
        </div>
      </aside>
      <div className="auth-main">
        <header className="auth-top">
          <Link className="mobile-brand" to={withRedirect('/login', redirect)}>
            <Flower2 size={24} /> camomile.
          </Link>
          {member ? (
            <nav className="flex flex-wrap gap-4" aria-label="회원 화면 메뉴">
              <Link to="/dashboard">
                대시보드 <ArrowUpRight />
              </Link>
              <Link to="/users">
                사용자 관리 <ArrowUpRight />
              </Link>
            </nav>
          ) : (
            <>
              <span>
                {path === '/signup'
                  ? '이미 계정이 있으신가요?'
                  : '아직 회원이 아니신가요?'}
              </span>
              <Link
                to={withRedirect(
                  path === '/signup' ? '/login' : '/signup',
                  redirect,
                )}
                onClick={(event) => {
                  event.preventDefault();
                  move(path === '/signup' ? '/login' : '/signup');
                }}
              >
                {path === '/signup' ? '로그인' : '회원가입'}
                <ArrowUpRight />
              </Link>
            </>
          )}
        </header>
        <main className="auth-content">
          <Outlet
            context={
              {
                path,
                verification,
                reset,
                member,
                notice,
                setNotice,
                setVerification,
                setReset,
                setMember,
                move,
                navigate: navigateAuth,
              } satisfies FormProps
            }
          />
        </main>
        <footer className="auth-footer">
          <span>© {new Date().getFullYear()} Camomile</span>
          <span>
            <LockKeyhole size={12} /> 당신의 정보를 안전하게 보호합니다
          </span>
        </footer>
      </div>
    </div>
  );
}
function ArrowUpRight() {
  return <ArrowRight size={14} className="top-arrow" />;
}

type FormProps = {
  path: string;
  verification: PendingVerification | null;
  reset: VerifyPasswordResponse | null;
  member: User | null;
  notice: string;
  setNotice: (value: string) => void;
  setVerification: (value: PendingVerification | null) => void;
  setReset: (value: VerifyPasswordResponse | null) => void;
  setMember: (value: AuthenticatedResponse | null) => void;
  move: (path: string) => void;
  navigate: (path: string) => void;
};
export function AuthFormRoute() {
  const props = useOutletContext<FormProps>();
  return <AuthForm key={props.path} {...props} />;
}

type AuthFormValues = DesktopCredentialsValues & {
  name: string;
  phone: string;
  code: string;
  'confirm-password': string;
};

function AuthForm({
  path,
  verification,
  reset,
  member,
  notice,
  setNotice,
  setVerification,
  setReset,
  setMember,
  move,
  navigate,
}: FormProps) {
  const navigateAfterLogin = useNavigate();
  const [params] = useSearchParams();
  const redirect = getSafeRedirect(params.get('redirect'));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [expiredDeadline, setExpiredDeadline] = useState(0);
  const [retryAt, setRetryAt] = useState(0);
  const form = useForm<AuthFormValues>({
    defaultValues: {
      name: '',
      email: '',
      phone: '',
      password: '',
      'confirm-password': '',
      code: '',
      'remember-credentials': false,
      'desktop-credentials-ready': 'loading',
    },
    shouldUnregister: true,
  });
  const {
    register,
    handleSubmit,
    resetField,
    formState: { errors },
  } = form;
  const active = useRef(true);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    active.current = true;
    heading.current?.focus();
    return () => {
      active.current = false;
    };
  }, []);
  const isSignup = path === '/signup';
  const isLogin = path === '/login';
  const isVerify = path === '/verify-email';
  const isReset = path === '/reset-password';
  const isForgot = path === '/forgot-password';
  const codeField = isVerify
    ? register('code', {
        required: '인증번호를 입력해 주세요.',
        pattern: {
          value: /^[0-9]{6}$/,
          message: '인증번호는 숫자 6자리로 입력해 주세요.',
        },
      })
    : undefined;
  const deadline =
    isVerify && verification
      ? Date.parse(verification.expiresAt)
      : isReset && reset
        ? Date.parse(reset.expiresAt)
        : 0;
  const expired =
    deadline > 0 && (expiredDeadline === deadline || deadline <= Date.now());
  useEffect(() => {
    if (!deadline || deadline <= Date.now()) return;
    const timer = window.setTimeout(
      () => setExpiredDeadline(deadline),
      deadline - Date.now() + 10,
    );
    return () => clearTimeout(timer);
  }, [deadline]);
  const finish = (result: AuthenticatedResponse) =>
    startTransition(() => {
      setMember(result);
      setVerification(null);
      setReset(null);
      setNotice('');
      navigateAfterLogin(redirect, { replace: true });
    });
  const run = async (action: () => Promise<void>) => {
    if (busy || retryAt > Date.now()) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (cause) {
      if (!active.current) return;
      startTransition(() => {
        if (cause instanceof ApiError) {
          if (cause.retryAfter)
            setRetryAt(Date.now() + cause.retryAfter * 1000);
          if (cause.code === 'PASSWORD_LOCKED') {
            setVerification(null);
            setReset(null);
            navigate('/forgot-password');
            setNotice(
              isVerify
                ? '이메일 인증은 완료되었습니다. 로그인 잠금을 해제하려면 비밀번호를 재설정해 주세요.'
                : '비밀번호 오류로 로그인이 잠겼습니다. 비밀번호를 재설정해 주세요.',
            );
          } else if (
            cause.code === 'VERIFICATION_EXPIRED' ||
            cause.code === 'INVALID_RESET_TOKEN'
          ) {
            setVerification(null);
            setReset(null);
            navigate(
              verification?.purpose === 'activation'
                ? '/login'
                : '/forgot-password',
            );
            setNotice(
              '인증이 만료되었거나 이미 사용되었습니다. 처음부터 다시 진행해 주세요.',
            );
          } else if (isReset && cause.status >= 500) {
            setReset(null);
            navigate('/login');
            setNotice(
              '변경 결과를 확인할 수 없습니다. 새 비밀번호로 로그인해 보시고, 필요하면 비밀번호 찾기를 다시 진행해 주세요.',
            );
          } else setError(cause.message);
        } else if (isReset) {
          setReset(null);
          navigate('/login');
          setNotice(
            '변경 결과를 확인할 수 없습니다. 새 비밀번호로 로그인해 보시고, 필요하면 비밀번호 찾기를 다시 진행해 주세요.',
          );
        } else
          setError('서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.');
      });
    } finally {
      if (active.current) setBusy(false);
    }
  };
  const submit = (values: AuthFormValues) => {
    if (busy || expired || retryAt > Date.now()) return;
    if (
      isLogin &&
      window.desktopCredentials &&
      values['desktop-credentials-ready'] !== 'ready'
    ) {
      setError(
        '저장된 로그인 정보를 확인 중입니다. 잠시 후 다시 시도해 주세요.',
      );
      return;
    }
    const { password, code } = values;
    void run(async () => {
      if (isLogin || isSignup) {
        const input = {
          loginId: values.email.trim().toLowerCase(),
          password,
        };
        const result = isSignup
          ? await registerAccount({
              ...input,
              name: values.name.trim(),
              phone: values.phone,
              role: 'MEMBER',
            })
          : await login(input);
        if (!active.current) return;
        if (result.result === 'AUTHENTICATED') {
          if (isLogin && values['remember-credentials']) {
            // 저장 오류가 로그인 성공을 실패로 바꾸지 않도록 분리합니다.
            await window.desktopCredentials?.save(input).catch(() => false);
          }
          if (active.current) finish(result);
        } else {
          setVerification({ ...result, purpose: 'activation' });
          navigate('/verify-email');
        }
      } else if (isForgot) {
        const result = await forgotPassword({
          loginId: values.email.trim().toLowerCase(),
        });
        if (!active.current) return;
        setReset(null);
        setVerification({ ...result, purpose: 'password' });
        navigate('/verify-email');
        setNotice(
          '비밀번호를 재설정할 수 있는 계정이면 이메일로 인증번호를 보내드립니다.',
        );
      } else if (isVerify && verification) {
        if (verification.purpose === 'activation') {
          const result = await activate({
            verificationId: verification.verificationId,
            code,
          });
          if (active.current) finish(result);
        } else {
          const result = await verifyPassword({
            verificationId: verification.verificationId,
            code,
          });
          if (!active.current) return;
          startTransition(() => {
            setVerification(null);
            setReset(result);
            navigate('/reset-password');
          });
        }
      } else if (isReset && reset) {
        await resetPassword({
          resetToken: reset.resetToken,
          newPassword: password,
        });
        if (!active.current) return;
        startTransition(() => {
          setReset(null);
          setVerification(null);
          setMember(null);
          navigate('/login');
          setNotice(
            '비밀번호가 변경되었습니다. 새 비밀번호로 로그인해 주세요.',
          );
        });
      }
    });
  };
  const resend = () =>
    void run(async () => {
      if (!verification) return;
      const result = await resendVerification({
        verificationId: verification.verificationId,
      });
      if (!active.current) return;
      setVerification({ ...result, purpose: verification.purpose });
      resetField('code');
      setNotice(
        '인증번호를 다시 요청했습니다. 가장 최근에 받은 번호를 입력해 주세요.',
      );
    });
  const info = content[path];
  const steps =
    isForgot || isReset || (isVerify && verification?.purpose === 'password');
  return (
    <FormProvider {...form}>
      <section className="auth-form-wrap">
        {!isLogin && !isSignup && path !== '/account' && (
          <Link
            className="back-link"
            to={withRedirect('/login', redirect)}
            onClick={(event) => {
              event.preventDefault();
              move('/login');
            }}
          >
            <ArrowLeft size={15} /> 로그인으로 돌아가기
          </Link>
        )}
        {steps && (
          <div className="auth-steps" aria-label="비밀번호 재설정 단계">
            {['이메일 입력', '인증번호 확인', '비밀번호 재설정'].map(
              (label, index) => {
                const current = isForgot ? 0 : isVerify ? 1 : 2;
                return (
                  <div
                    key={label}
                    className={index <= current ? 'step is-active' : 'step'}
                    aria-current={index === current ? 'step' : undefined}
                  >
                    <span>
                      {index < current ? <Check size={12} /> : `0${index + 1}`}
                    </span>
                    <small>{label}</small>
                  </div>
                );
              },
            )}
          </div>
        )}
        {!isLogin && !isSignup && (
          <div className="form-icon">
            {isVerify ? (
              <Mail size={25} />
            ) : path === '/account' ? (
              <CheckCircle2 size={26} />
            ) : (
              <KeyRound size={25} />
            )}
          </div>
        )}
        <div className="form-heading">
          <span className="eyebrow">{info.eyebrow}</span>
          <h2 tabIndex={-1} ref={heading}>
            {info.title}
          </h2>
          <p>{info.description}</p>
        </div>
        {notice && (
          <div className="form-notice" role="status">
            <ShieldCheck size={18} />
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}
        {expired && (
          <div className="form-error" role="alert">
            인증 시간이 만료되었습니다.{' '}
            <button
              type="button"
              onClick={() =>
                move(
                  isReset || verification?.purpose === 'password'
                    ? '/forgot-password'
                    : '/login',
                )
              }
            >
              처음부터 다시 진행하기
            </button>
          </div>
        )}
        {path === '/account' ? (
          <div className="account-summary">
            <div className="member-avatar">{member?.name.slice(0, 1)}</div>
            <h3>{member?.name}님, 반갑습니다.</h3>
            <p>{member?.loginId}</p>
            <Link className="signup-link mb-6" to="/users">
              사용자 관리 <ArrowRight size={16} />
            </Link>
            <CooldownButton
              key={retryAt}
              retryAt={retryAt}
              className="auth-submit"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await logout();
                  if (!active.current) return;
                  setMember(null);
                  move('/login');
                })
              }
            >
              {busy ? '로그아웃 중…' : '로그아웃'}
            </CooldownButton>
            <Link
              className="mt-6 inline-block text-xs text-[#657767] underline underline-offset-4"
              to="/users/me/withdraw"
            >
              회원탈퇴
            </Link>
          </div>
        ) : (
          <form
            noValidate
            onSubmit={handleSubmit(submit)}
            className="auth-form"
            aria-busy={busy}
          >
            <fieldset disabled={busy || expired}>
              {isSignup && (
                <Field label="이름" id="name" error={errors.name?.message}>
                  <CamoInput
                    id="name"
                    {...register('name', {
                      validate: (value) =>
                        !!value.trim() || '이름을 입력해 주세요.',
                      maxLength: {
                        value: 200,
                        message: '이름은 200자 이하로 입력해 주세요.',
                      },
                    })}
                    aria-invalid={!!errors.name}
                    aria-describedby={errors.name ? 'name-error' : undefined}
                    autoComplete="name"
                    placeholder="이름을 입력해 주세요"
                    required
                    maxLength={200}
                    pattern=".*\S.*"
                  />
                </Field>
              )}
              {(isLogin || isSignup || isForgot) && (
                <Field label="이메일" id="email" error={errors.email?.message}>
                  <CamoInput
                    id="email"
                    {...register('email', {
                      required: '이메일을 입력해 주세요.',
                      maxLength: {
                        value: 500,
                        message: '이메일은 500자 이하로 입력해 주세요.',
                      },
                      validate: (value) => {
                        const input = document.createElement('input');
                        input.type = 'email';
                        input.value = value;
                        return (
                          input.validity.valid || '이메일 형식을 확인해 주세요.'
                        );
                      },
                    })}
                    aria-invalid={!!errors.email}
                    aria-describedby={errors.email ? 'email-error' : undefined}
                    type="email"
                    autoComplete="username"
                    placeholder="hello@example.com"
                    required
                    maxLength={500}
                  />
                </Field>
              )}
              {isSignup && (
                <Field
                  label="휴대폰 번호"
                  id="phone"
                  error={errors.phone?.message}
                >
                  <CamoInput
                    id="phone"
                    {...register('phone', {
                      required: '휴대폰 번호를 입력해 주세요.',
                      pattern: {
                        value: /^[0-9]{1,12}$/,
                        message: '휴대폰 번호는 숫자 1~12자리로 입력해 주세요.',
                      },
                    })}
                    aria-invalid={!!errors.phone}
                    aria-describedby={errors.phone ? 'phone-error' : undefined}
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    placeholder="01012345678"
                    pattern="[0-9]{1,12}"
                    title="하이픈 없이 숫자 1~12자리를 입력해 주세요."
                    required
                    maxLength={12}
                  />
                </Field>
              )}
              {(isLogin || isSignup || isReset) && (
                <PasswordField
                  fresh={!isLogin}
                  label={isReset ? '새 비밀번호' : '비밀번호'}
                  inputProps={register('password', {
                    required: '비밀번호를 입력해 주세요.',
                    validate: (value) => {
                      const length = Array.from(value).length;
                      return (
                        (isLogin
                          ? length <= 128
                          : length >= 15 && length <= 128) ||
                        (isLogin
                          ? '비밀번호는 128자 이하로 입력해 주세요.'
                          : '비밀번호는 15~128자로 입력해 주세요.')
                      );
                    },
                    deps: isLogin ? undefined : ['confirm-password'],
                  })}
                  error={errors.password?.message}
                />
              )}
              {(isSignup || isReset) && (
                <PasswordField
                  id="confirm-password"
                  label="비밀번호 확인"
                  inputProps={register('confirm-password', {
                    required: '비밀번호 확인을 입력해 주세요.',
                    validate: (value, values) =>
                      value === values.password ||
                      '비밀번호가 일치하지 않습니다. 다시 확인해 주세요.',
                  })}
                  error={errors['confirm-password']?.message}
                />
              )}
              {isVerify && (
                <Field
                  label="인증번호"
                  id="code"
                  hint="가장 최근에 받은 인증번호를 입력해 주세요."
                  error={errors.code?.message}
                >
                  <CamoInput
                    className="code-input"
                    id="code"
                    {...codeField}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="000000"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    required
                    onChange={(event) => {
                      event.target.value = event.target.value
                        .replace(/\D/g, '')
                        .slice(0, 6);
                      void codeField?.onChange(event);
                    }}
                    aria-invalid={!!errors.code}
                    aria-describedby={
                      errors.code ? 'code-hint code-error' : 'code-hint'
                    }
                  />
                </Field>
              )}
              {isLogin && <DesktopCredentials />}
              {isLogin && (
                <div className="form-options">
                  <span>
                    <ShieldCheck size={14} /> 안전한 로그인
                  </span>
                  <Link
                    to={withRedirect('/forgot-password', redirect)}
                    onClick={(event) => {
                      event.preventDefault();
                      move('/forgot-password');
                    }}
                  >
                    비밀번호를 잊으셨나요?
                  </Link>
                </div>
              )}
              <CooldownButton
                key={retryAt}
                retryAt={retryAt}
                className="auth-submit"
                type="submit"
                disabled={busy || expired}
              >
                {busy ? (
                  <>
                    <LoaderCircle className="loading-icon" size={18} /> 처리 중…
                  </>
                ) : (
                  <>
                    {isLogin
                      ? '로그인'
                      : isSignup
                        ? '가입하고 이메일 인증하기'
                        : isForgot
                          ? '인증번호 받기'
                          : isVerify
                            ? '인증번호 확인'
                            : '비밀번호 변경'}
                    <ArrowRight size={17} />
                  </>
                )}
              </CooldownButton>
            </fieldset>
            {isVerify && verification && (
              <VerificationCountdown
                key={`${verification.verificationId}:${retryAt}`}
                verification={verification}
                retryAt={retryAt}
                disabled={busy || expired}
                onResend={resend}
              />
            )}
          </form>
        )}
        {isLogin && (
          <>
            <div className="auth-divider">
              <span>처음 오셨나요?</span>
            </div>
            <Link
              className="signup-link"
              to={withRedirect('/signup', redirect)}
              onClick={(event) => {
                event.preventDefault();
                move('/signup');
              }}
            >
              카모마일 회원가입
              <ArrowRight size={16} />
            </Link>
            <div className="welcome-note">
              <Flower2 size={19} />
              <p>
                조금 더 나다운 일상의 시작.
                <br />
                <strong>카모마일과 함께해요.</strong>
              </p>
            </div>
          </>
        )}
        {isSignup && (
          <p className="bottom-note">
            가입 후 이메일 인증을 완료하면 이용하실 수 있습니다.
          </p>
        )}
        {isForgot && (
          <div className="help-note">
            <Mail size={18} />
            <p>
              가입 시 사용한 이메일을 입력해 주세요.
              <br />
              인증번호 확인 후 새 비밀번호를 설정할 수 있습니다.
            </p>
          </div>
        )}
      </section>
    </FormProvider>
  );
}
