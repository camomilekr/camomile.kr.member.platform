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
  @Post('resend')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async resend(@Req() request: Request, @Body() body: unknown) {
    await this.rates.consume('VERIFICATION_RESEND', request.ip);
    const data = await this.verification.resend(resendBody(body));
    return { status: 200, data, error: null };
  }
}
