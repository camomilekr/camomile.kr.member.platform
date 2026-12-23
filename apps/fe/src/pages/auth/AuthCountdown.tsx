import {
  useEffect,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { CamoButton } from '@/components/camo/button';
import type { Verification } from '@/types/auth';

// Only the countdown controls update while waiting. Stop scheduling after expiry.
function useRemaining(deadline: number, unit = 1000) {
  const [now, setNow] = useState(Date.now);
  const remaining = Math.max(0, Math.ceil((deadline - now) / unit));
  useEffect(() => {
    const left = deadline - Date.now();
    if (left <= 0) return;
    const timer = window.setTimeout(
      () => setNow(Date.now()),
      Math.min(left, left % unit || unit) + 10,
    );
    return () => clearTimeout(timer);
  }, [deadline, unit, now]);
  return remaining;
}

type CooldownButtonProps = ComponentProps<typeof CamoButton> & {
  retryAt: number;
  children: ReactNode;
};
export function CooldownButton({
  retryAt,
  children,
  disabled,
  ...props
}: CooldownButtonProps) {
  const wait = useRemaining(retryAt);
  return (
    <CamoButton {...props} disabled={disabled || wait > 0}>
      {wait > 0 ? `${wait}초 후 다시 시도해 주세요` : children}
    </CamoButton>
  );
}

export function VerificationCountdown({
  verification,
  retryAt,
  disabled,
  onResend,
}: {
  verification: Verification;
  retryAt: number;
  disabled: boolean;
  onResend: () => void;
}) {
  const wait = useRemaining(
    Math.max(retryAt, Date.parse(verification.resendAvailableAt)),
  );
  const minutes = useRemaining(Date.parse(verification.expiresAt), 60000);
  return (
    <div className="resend-area">
      <span>인증번호를 받지 못하셨나요?</span>
      <button type="button" onClick={onResend} disabled={disabled || wait > 0}>
        {wait > 0 ? `${wait}초 후 재발송` : '인증번호 재발송'}
      </button>
      <p>스팸 메일함도 함께 확인해 주세요. · 남은 시간 {minutes}분</p>
    </div>
  );
}
