import { useState, type ReactNode } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { CamoInput } from '@/components/camo/input';
import { CamoLabel } from '@/components/camo/label';

export function Field({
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
export function PasswordField({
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
