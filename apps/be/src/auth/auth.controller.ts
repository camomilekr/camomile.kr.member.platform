import { VerificationService } from '../verification/verification.service';
import { verificationBody } from '../verification/dto/verification.dto';
import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Post,
  Put,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { CsrfGuard } from './csrf.guard';
import type { Request, Response } from 'express';
import { RateLimitService } from '../session/rate-limit.service';
import { SessionService } from '../session/session.service';
import { AuthService } from './auth.service';
import { validateUserBody } from '../common/validation/user-body';
import type { LoginDto, RegisterDto } from './dto/auth.dto';

@UseGuards(CsrfGuard)
@Controller('api/auth')
export class AuthController {
  constructor(
    private readonly verification: VerificationService,
    private readonly auth: AuthService,
    private readonly rates: RateLimitService,
    private readonly sessions: SessionService,
  ) {}
  @Post('register')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async register(@Req() request: Request, @Body() body: unknown) {
    await this.rates.consume('REGISTER', request.ip);
    return this.ok(
      await this.auth.register(
        validateUserBody(body, 'register') as unknown as RegisterDto,
      ),
    );
  }
  @Post('activate')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async activate(
    @Req() request: Request,
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.rates.consume('VERIFICATION_VERIFY', request.ip);
    const { verificationId, code } = verificationBody(body);
    return this.ok(await this.auth.activate(verificationId, code, response));
  }
  @Post('password/forgot')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async forgot(@Req() request: Request, @Body() body: unknown) {
    await this.rates.consume('PASSWORD_FORGOT', request.ip);
    const { loginId } = validateUserBody(body, 'forgot');
    return this.ok(await this.verification.forgot(loginId));
  }
  @Post('password/verify')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async verifyPassword(@Req() request: Request, @Body() body: unknown) {
    await this.rates.consume('VERIFICATION_VERIFY', request.ip);
    const { verificationId, code } = verificationBody(body);
    return this.ok(
      await this.verification.verifyPassword(verificationId, code),
    );
  }
  @Post('password/reset')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async resetPassword(@Req() request: Request, @Body() body: unknown) {
    await this.rates.consume('PASSWORD_RESET', request.ip);
    const { resetToken, newPassword } = validateUserBody(body, 'reset');
    await this.auth.resetPassword(resetToken, newPassword);
    return this.ok({});
  }
  @Post('login')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async login(
    @Req() request: Request,
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.rates.consume('LOGIN', request.ip);
    return this.ok(
      await this.auth.login(
        validateUserBody(body, 'login') as unknown as LoginDto,
        response,
      ),
    );
  }
  @Put('logout')
  @Header('Cache-Control', 'no-store')
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.sessions.logout(request, response);
    return this.ok({});
  }
  @Get('me')
  @Header('Cache-Control', 'no-store')
  async me(@Headers('authorization') authorization: string | undefined) {
    return this.ok(await this.auth.me(authorization));
  }
  @Post('refresh')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async refresh(@Req() request: Request) {
    return this.ok(await this.auth.refresh(request));
  }
  private ok(data: unknown) {
    return { status: 200, data, error: null };
  }
}
