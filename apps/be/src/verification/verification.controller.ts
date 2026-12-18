import { ApiEndpoint } from '../common/swagger/api';
import {
  Body,
  Controller,
  Header,
  HttpCode,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { CsrfGuard } from '../auth/csrf.guard';
import { RateLimitService } from '../session/rate-limit.service';
import { VerificationService } from './verification.service';
import { resendBody } from './dto/verification.dto';

@UseGuards(CsrfGuard)
@Controller('api/verification')
export class VerificationController {
  constructor(
    private readonly verification: VerificationService,
    private readonly rates: RateLimitService,
  ) {}
  @ApiEndpoint({
    tag: 'verification',
    summary: '인증번호 재발송',
    description:
      '진행 중인 이메일 인증이나 비밀번호 찾기의 인증번호를 같은 이메일로 다시 보냅니다. 가장 최근 verificationId를 보내 주세요. 재발송에 성공하면 응답의 새 verificationId로 바꿔 사용해야 합니다. 기본 대기 시간은 60초입니다. 너무 일찍 요청해 429가 나오면 기존 ID를 유지하고 Retry-After에 표시된 초만큼 기다려 주세요.',
    data: 'Verification',
    body: 'Resend',
    errors: ['VERIFICATION_EXPIRED'],
  })
  @Post('resend')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async resend(@Req() request: Request, @Body() body: unknown) {
    await this.rates.consume('VERIFICATION_RESEND', request.ip);
    const data = await this.verification.resend(resendBody(body));
    return { status: 200, data, error: null };
  }
}
