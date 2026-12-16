import { randomUUID } from 'node:crypto';
import { activateBody, resendBody } from './dto/verification.dto';
import { activationMail } from './verification.templates';
import { normalizeLoginId } from '../common/normalize-login-id';

it('preserves aliases and normalizes only the email', () => {
  expect(normalizeLoginId('  Ab.C+D@E.X  ')).toBe('ab.c+d@e.x');
});
it('accepts leading zeros and rejects overrides of recipient and purpose', () => {
  const verificationId = randomUUID();
  const payload = { verificationId, code: '000009' };
  expect(activateBody(payload)).toEqual(payload);
  for (const code of [9, '１２３４５６', '12345', '1234567'])
    expect(() => activateBody({ verificationId, code })).toThrow();
  for (const extra of [
    { purpose: 'ACCOUNT_ACTIVATION' },
    { email: 'other@example.org' },
    { userId: 1 },
  ]) {
    expect(() => resendBody({ verificationId, ...extra })).toThrow();
    expect(() => activateBody({ ...payload, ...extra })).toThrow();
  }
});
it('renders the configured lifetime, purpose and safety notice', () => {
  const mail = activationMail('member@example.org', '000009', 3600);
  expect(mail.subject).toContain('회원가입');
  expect(mail.text).toMatch(/Member Platform.*000009.*1시간/);
  expect(mail.text).toContain('무시');
});
