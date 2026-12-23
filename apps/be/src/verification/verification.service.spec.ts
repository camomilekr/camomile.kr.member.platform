import { randomUUID } from 'node:crypto';
import { verificationBody, resendBody } from './dto/verification.dto';
import {
  activationMail,
  recoveryMail,
  changedMail,
} from './verification.templates';
import { normalizeLoginId } from '../common/normalize-login-id';

it('preserves aliases and normalizes only the email', () => {
  expect(normalizeLoginId('  Ab.C+D@E.X  ')).toBe('ab.c+d@e.x');
});
it('accepts leading zeros and rejects overrides of recipient and purpose', () => {
  const verificationId = randomUUID();
  const payload = { verificationId, code: '000009' };
  expect(verificationBody(payload)).toEqual(payload);
  for (const code of [9, '１２３４５６', '12345', '1234567'])
    expect(() => verificationBody({ verificationId, code })).toThrow();
  for (const extra of [
    { purpose: 'ACCOUNT_ACTIVATION' },
    { email: 'other@example.org' },
    { userId: 1 },
  ]) {
    expect(() => resendBody({ verificationId, ...extra })).toThrow();
    expect(() => verificationBody({ ...payload, ...extra })).toThrow();
  }
});
it('renders the configured lifetime, purpose and safety notice', () => {
  const mail = activationMail('member@example.org', '000009', 3600);
  expect(mail.subject).toContain('회원가입');
  expect(mail.text).toMatch(/Member Platform.*000009.*1시간/);
  expect(mail.text).toContain('무시');
  expect(mail.html).toContain('회원가입 이메일 인증번호');
  expect(mail.html).toContain('>000009</p>');
  expect(mail.html).toContain('1시간');
  expect(mail.html).not.toContain('member@example.org');
});

it('labels recovery codes and sends only the timestamp in change notices', () => {
  const to = 'member@example.org';
  const code = recoveryMail(to, '000009', 3600);
  expect(code.subject).toContain('비밀번호 재설정');
  expect(code.text).toMatch(/Member Platform.*000009.*1시간/);
  expect(code.text).toContain('무시');
  expect(code.html).toContain('비밀번호 재설정 인증번호');
  expect(code.html).toContain('>000009</p>');
  const at = new Date('2026-12-16T01:00:00Z');
  const notice = changedMail(to, at);
  expect(notice.to).toBe(to);
  expect(notice.text).toContain(at.toISOString());
  expect(notice.text).not.toContain('000009');
});
