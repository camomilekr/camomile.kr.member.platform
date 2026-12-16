import { BadRequestException } from '@nestjs/common';

export function parseUserId(rawUserId: string): number {
  if (!/^[1-9][0-9]*$/.test(rawUserId) || Number(rawUserId) > 2147483647)
    throw new BadRequestException('입력한 정보가 잘못되었습니다.');
  return Number(rawUserId);
}
