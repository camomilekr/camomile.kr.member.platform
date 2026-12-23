import {
  startTransition,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Flower2,
  KeyRound,
  LoaderCircle,
  LockKeyhole,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { CamoInput } from '@/components/camo/input';
import { CamoLabel } from '@/components/camo/label';
import {
  activate,
  login,
  logout,
  register,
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

function Field({
  label,
  id,
  hint,
  children,
}: {
  label: string;
  id: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="auth-field">
      <CamoLabel htmlFor={id}>{label}</CamoLabel>
      {children}
      {hint && (
        <p className="field-hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
    </div>
  );
}
function PasswordField({
  id = 'password',
  label = '비밀번호',
  fresh = false,
}: {
  id?: string;
  label?: string;
  fresh?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <Field
      label={label}
      id={id}
      hint={fresh ? '공백을 포함하여 15~128자로 입력해 주세요.' : undefined}
    >
      <div className="password-input">
        <CamoInput
          id={id}
          name={id}
          type={visible ? 'text' : 'password'}
          autoComplete={
            fresh || id === 'confirm-password'
              ? 'new-password'
              : 'current-password'
          }
          placeholder={
            fresh ? '15자 이상의 비밀번호' : '비밀번호를 입력해 주세요'
          }
          required
          aria-describedby={fresh ? `${id}-hint` : undefined}
        />
        <button
          type="button"
          className="password-toggle"
          onClick={() => setVisible(!visible)}
          aria-label={visible ? `${label} 숨기기` : `${label} 보기`}
        >
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
    </Field>
  );
}

export function AuthPages() {
  const location = useLocation();
  const navigate = useNavigate();
  const [verification, setVerificationState] =
    useState<PendingVerification | null>(restoreVerification);
  const [reset, setReset] = useState<VerifyPasswordResponse | null>(null);
  const [member, setMember] = useState<AuthenticatedResponse | null>(null);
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
  useEffect(() => {
    document.title = `${content[path]?.title ?? '로그인'} · 카모마일`;
  }, [path]);
  if (!content[path]) return <Navigate to="/login" replace />;
  if (path === '/verify-email' && !verification)
    return <Navigate to="/login" replace />;
  if (path === '/reset-password' && !reset)
    return <Navigate to="/forgot-password" replace />;
  if (path === '/account' && !member) return <Navigate to="/login" replace />;
  const move = (target: string) =>
    startTransition(() => {
      setNotice('');
      setVerification(null);
      setReset(null);
      navigate(target);
    });
  return (
    <div className="auth-shell">
      <aside className="auth-story">
        <Link
          className="brand"
          to="/login"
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
        <div className="botanical" aria-hidden="true">
          <div className="botanical-ring ring-one" />
          <div className="botanical-ring ring-two" />
          <div className="flower flower-one">
            {Array.from({ length: 8 }, (_, i) => (
              <i key={i} style={{ transform: `rotate(${i * 45}deg)` }} />
            ))}
            <b />
          </div>
          <div className="flower flower-two">
            {Array.from({ length: 8 }, (_, i) => (
              <i key={i} style={{ transform: `rotate(${i * 45}deg)` }} />
            ))}
            <b />
          </div>
          <span className="stem stem-one" />
          <span className="stem stem-two" />
          <span className="leaf leaf-one" />
          <span className="leaf leaf-two" />
          <span className="leaf leaf-three" />
        </div>
        <div className="story-footer">
          <span>작은 연결이 만드는 더 나은 일상</span>
          <span>EST. 2026</span>
        </div>
      </aside>
      <div className="auth-main">
        <header className="auth-top">
          <Link className="mobile-brand" to="/login">
            <Flower2 size={24} /> camomile.
          </Link>
          <span>
            {path === '/signup'
              ? '이미 계정이 있으신가요?'
              : '아직 회원이 아니신가요?'}
          </span>
          <Link
            to={path === '/signup' ? '/login' : '/signup'}
            onClick={(event) => {
              event.preventDefault();
              move(path === '/signup' ? '/login' : '/signup');
            }}
          >
            {path === '/signup' ? '로그인' : '회원가입'}
            <ArrowUpRight />
          </Link>
        </header>
        <main className="auth-content">
          <AuthForm
            key={path}
            path={path}
            verification={verification}
            reset={reset}
            member={member}
            notice={notice}
            setNotice={setNotice}
            setVerification={setVerification}
            setReset={setReset}
            setMember={setMember}
            move={move}
            navigate={navigate}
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
  member: AuthenticatedResponse | null;
  notice: string;
  setNotice: (value: string) => void;
  setVerification: (value: PendingVerification | null) => void;
  setReset: (value: VerifyPasswordResponse | null) => void;
  setMember: (value: AuthenticatedResponse | null) => void;
  move: (path: string) => void;
  navigate: (path: string) => void;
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [expiredDeadline, setExpiredDeadline] = useState(0);
  const [retryAt, setRetryAt] = useState(0);
  const [code, setCode] = useState('');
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
      navigate('/account');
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
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || expired || retryAt > Date.now()) return;
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? '');
    const password = value('password');
    if (
      (isSignup || isReset) &&
      (Array.from(password).length < 15 || Array.from(password).length > 128)
    ) {
      setError('비밀번호는 15~128자로 입력해 주세요.');
      return;
    }
    if ((isSignup || isReset) && password !== value('confirm-password')) {
      setError('비밀번호가 일치하지 않습니다. 다시 확인해 주세요.');
      return;
    }
    if (isLogin && Array.from(password).length > 128) {
      setError('비밀번호는 128자 이하로 입력해 주세요.');
      return;
    }
    void run(async () => {
      if (isLogin || isSignup) {
        const input = {
          loginId: value('email').trim().toLowerCase(),
          password,
        };
        const result = isSignup
          ? await register({
              ...input,
              name: value('name').trim(),
              phone: value('phone'),
              role: 'MEMBER',
            })
          : await login(input);
        if (!active.current) return;
        if (result.result === 'AUTHENTICATED') finish(result);
        else {
          setVerification({ ...result, purpose: 'activation' });
          navigate('/verify-email');
        }
      } else if (isForgot) {
        const result = await forgotPassword({
          loginId: value('email').trim().toLowerCase(),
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
      setCode('');
      setNotice(
        '인증번호를 다시 요청했습니다. 가장 최근에 받은 번호를 입력해 주세요.',
      );
    });
  const info = content[path];
  const steps =
    isForgot || isReset || (isVerify && verification?.purpose === 'password');
  return (
    <section className="auth-form-wrap">
      {!isLogin && !isSignup && path !== '/account' && (
        <Link
          className="back-link"
          to="/login"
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
        </div>
      ) : (
        <form onSubmit={submit} className="auth-form" aria-busy={busy}>
          <fieldset disabled={busy || expired}>
            {isSignup && (
              <Field label="이름" id="name">
                <CamoInput
                  id="name"
                  name="name"
                  autoComplete="name"
                  placeholder="이름을 입력해 주세요"
                  required
                  maxLength={200}
                  pattern=".*\S.*"
                />
              </Field>
            )}
            {(isLogin || isSignup || isForgot) && (
              <Field label="이메일" id="email">
                <CamoInput
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  placeholder="hello@example.com"
                  required
                  maxLength={500}
                />
              </Field>
            )}
            {isSignup && (
              <Field label="휴대폰 번호" id="phone">
                <CamoInput
                  id="phone"
                  name="phone"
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
              />
            )}
            {(isSignup || isReset) && (
              <PasswordField id="confirm-password" label="비밀번호 확인" />
            )}
            {isVerify && (
              <Field
                label="인증번호"
                id="code"
                hint="가장 최근에 받은 인증번호를 입력해 주세요."
              >
                <CamoInput
                  className="code-input"
                  id="code"
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="000000"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  value={code}
                  onChange={(event) =>
                    setCode(event.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                  aria-describedby="code-hint"
                />
              </Field>
            )}
            {isLogin && (
              <div className="form-options">
                <span>
                  <ShieldCheck size={14} /> 안전한 로그인
                </span>
                <Link
                  to="/forgot-password"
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
            to="/signup"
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
  );
}
