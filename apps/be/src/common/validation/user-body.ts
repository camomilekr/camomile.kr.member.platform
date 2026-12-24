import { normalizeLoginId } from '../normalize-login-id';
import { BadRequestException } from '@nestjs/common';
import { UserRole, UserStatus } from '../../user/user.entity';

export function validateUserBody(
  value: unknown,
  kind:
    'login' | 'admin' | 'register' | 'update' | 'forgot' | 'reset' | 'withdraw',
): Record<string, string> {
  const message =
    kind === 'login'
      ? '로그인 정보가 잘못되었습니다.'
      : '입력한 정보가 잘못되었습니다.';
  const fail = (): never => {
    throw new BadRequestException(message);
  };
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return fail();
  const body = { ...(value as Record<string, unknown>) };
  if (kind === 'withdraw' && typeof body.reason === 'string')
    body.reason = body.reason.trim();
  if (typeof body.loginId === 'string')
    body.loginId = normalizeLoginId(body.loginId);
  const allowed = {
    withdraw: ['reason'],
    forgot: ['loginId'],
    reset: ['resetToken', 'newPassword'],
    update: ['name', 'phone', 'role', 'status'],
    login: ['loginId', 'password'],
    admin: ['loginId', 'password', 'name', 'phone'],
    register: ['loginId', 'password', 'name', 'phone', 'role'],
  }[kind];
  if (Object.keys(body).some((key) => !allowed.includes(key))) return fail();
  if (
    kind === 'update'
      ? Object.keys(body).length === 0
      : allowed.some((key) => !Object.hasOwn(body, key))
  )
    return fail();
  for (const [key, item] of Object.entries(body)) {
    if (
      typeof item !== 'string' ||
      (key !== 'password' && key !== 'newPassword' && !item.trim())
    )
      return fail();
    if (
      key === 'loginId' &&
      (item.length > 500 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item))
    )
      return fail();
    if (key === 'resetToken' && !/^[A-Za-z0-9_-]{43}$/.test(item))
      return fail();
    if (key === 'password' || key === 'newPassword') {
      const length = Array.from(item).length;
      if (
        length < (kind === 'login' ? 1 : 15) ||
        length > 128 ||
        /\p{Surrogate}/u.test(item)
      )
        return fail();
    }
    if (key === 'name' && item.length > 200) return fail();
    if (
      key === 'reason' &&
      (Array.from(item).length > 1000 || /[\0\p{Surrogate}]/u.test(item))
    )
      return fail();
    if (key === 'phone' && !/^[0-9]{1,12}$/.test(item)) return fail();
    if (
      key === 'status' &&
      !Object.values(UserStatus).includes(item as UserStatus)
    )
      return fail();
    if (key === 'role' && !Object.values(UserRole).includes(item as UserRole))
      return fail();
  }
  return body as Record<string, string>;
}
