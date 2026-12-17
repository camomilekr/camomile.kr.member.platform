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
      '활성화 또는 비밀번호 찾기 요청의 목적과 주소를 유지합니다. 성공 시 새 ID로 교체하고 429에는 기존 ID를 유지하세요. 기본 대기는 60초입니다.',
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
