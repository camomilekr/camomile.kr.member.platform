import { BadRequestException } from '@nestjs/common';

function invalid(): never {
  throw new BadRequestException('입력한 정보가 잘못되었습니다.');
}

export function resendBody(value: unknown) {
  if (
    !value ||
    typeof value !== 'object' ||
    Object.keys(value).length !== 1 ||
    !('verificationId' in value) ||
    typeof value.verificationId !== 'string' ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
      value.verificationId,
    )
  )
    return invalid();
  return value.verificationId;
}
export function verificationBody(value: unknown) {
  if (!value || typeof value !== 'object' || !('code' in value))
    return invalid();
  const { code, ...rest } = value;
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return invalid();
  return { verificationId: resendBody(rest), code };
}
