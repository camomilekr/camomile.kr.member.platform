import { useState, type ComponentProps, type ReactNode } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { CamoInput } from '@/components/camo/input';
import { CamoLabel } from '@/components/camo/label';

export function Field({
  label,
  id,
  hint,
  error,
  children,
}: {
  label: string;
  id: string;
  hint?: string;
  error?: string;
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
      {error && (
        <p className="form-error" id={`${id}-error`} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
export function PasswordField({
  id = 'password',
  label = '비밀번호',
  fresh = false,
  inputProps,
  error,
}: {
  id?: string;
  label?: string;
  fresh?: boolean;
  inputProps?: ComponentProps<typeof CamoInput>;
  error?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <Field
      label={label}
      id={id}
      hint={fresh ? '공백을 포함하여 15~128자로 입력해 주세요.' : undefined}
      error={error}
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
          {...inputProps}
          aria-invalid={!!error}
          aria-describedby={
            [fresh && `${id}-hint`, error && `${id}-error`]
              .filter(Boolean)
              .join(' ') || undefined
          }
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
