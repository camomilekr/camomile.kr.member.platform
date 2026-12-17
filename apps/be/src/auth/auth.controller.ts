import { ApiSecurity } from '@nestjs/swagger';
import { ApiEndpoint } from '../common/swagger/api';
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
  @ApiEndpoint({
    tag: 'auth',
    summary: '회원가입',
    description:
      'MEMBER·CREATED로 가입하고 이메일 인증을 요청합니다. 탈퇴한 주소도 중복입니다. 메일 발송 실패 후에는 로그인으로 재개하세요.',
    data: 'VerificationRequired',
    body: 'Register',
    errors: ['CONFLICT', 'VERIFICATION_EXPIRED'],
  })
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
  @ApiEndpoint({
    tag: 'verification',
    summary: '이메일 인증과 자동 로그인',
    description:
      '인증번호를 소비해 ACTIVE 전환 후 자동 로그인합니다. PASSWORD_LOCKED여도 활성화는 유지되며 새 세션·JWT 없이 재설정이 필요합니다. 만료·교체·소비·오답 한도 도달 시 로그인부터 다시 시작하세요.',
    data: 'Authenticated',
    body: 'VerifyCode',
    errors: [
      'INVALID_VERIFICATION_CODE',
      'VERIFICATION_EXPIRED',
      'UNAUTHORIZED',
      'PASSWORD_LOCKED',
    ],
  })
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
  @ApiEndpoint({
    tag: 'password',
    summary: '비밀번호 찾기',
    description:
      '가입 여부와 관계없이 같은 형식으로 응답합니다. CREATED·ACTIVE에만 비동기로 발송합니다.',
    data: 'Verification',
    body: 'ForgotPassword',
    errors: ['VERIFICATION_EXPIRED'],
  })
  @Post('password/forgot')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async forgot(@Req() request: Request, @Body() body: unknown) {
    await this.rates.consume('PASSWORD_FORGOT', request.ip);
    const { loginId } = validateUserBody(body, 'forgot');
    return this.ok(await this.verification.forgot(loginId));
  }
  @ApiEndpoint({
    tag: 'password',
    summary: '재설정 인증번호 확인',
    description:
      '번호를 소비하고 이전 권한을 대체하는 일회용 resetToken을 발급합니다(기본 10분). 만료·교체·오답 한도 도달 시 forgot부터 재개하세요.',
    data: 'ResetGrant',
    body: 'VerifyCode',
    errors: ['INVALID_VERIFICATION_CODE', 'VERIFICATION_EXPIRED'],
  })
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
  @ApiEndpoint({
    tag: 'password',
    summary: '비밀번호 재설정',
    description:
      '만료·교체·재사용된 토큰은 무효입니다. 상태를 유지하고 기존 세션과 잠금을 해제합니다. 자동 로그인되지 않습니다.',
    data: 'Empty',
    body: 'ResetPassword',
    errors: ['INVALID_RESET_TOKEN'],
  })
  @Post('password/reset')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async resetPassword(@Req() request: Request, @Body() body: unknown) {
    await this.rates.consume('PASSWORD_RESET', request.ip);
    const { resetToken, newPassword } = validateUserBody(body, 'reset');
    await this.auth.resetPassword(resetToken, newPassword);
    return this.ok({});
  }
  @ApiEndpoint({
    tag: 'auth',
    summary: '로그인',
    description:
      'data.result로 분기합니다. ACTIVE는 AUTHENTICATED와 함께 세션 쿠키를 발급하고 이전 세션을 교체합니다. CREATED는 EMAIL_VERIFICATION_REQUIRED로 인증을 재개하며 토큰이 없습니다. 최상위 status는 HTTP 코드, data.status는 회원 상태입니다. 연속 실패 한도(기본 5회)에 도달하면 비밀번호를 재설정하세요.',
    data: 'LoginResult',
    body: 'Login',
    errors: [
      'UNAUTHORIZED',
      'PASSWORD_LOCKED',
      'ACCOUNT_PAUSED',
      'VERIFICATION_EXPIRED',
    ],
  })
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
  @ApiSecurity({})
  @ApiEndpoint({
    tag: 'auth',
    summary: '로그아웃',
    description:
      '본문 없이 member.sid 쿠키로 해당 세션을 폐기합니다. 쿠키가 없어도 성공합니다.',
    data: 'Empty',
    security: 'session',
  })
  @Put('logout')
  @Header('Cache-Control', 'no-store')
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.sessions.logout(request, response);
    return this.ok({});
  }
  @ApiEndpoint({
    tag: 'auth',
    summary: '내 프로필 조회',
    description: '현재 활성 세션에 연결된 회원의 공개 프로필입니다.',
    data: 'UserProfile',
    security: 'bearer',
  })
  @Get('me')
  @Header('Cache-Control', 'no-store')
  async me(@Headers('authorization') authorization: string | undefined) {
    return this.ok(await this.auth.me(authorization));
  }
  @ApiEndpoint({
    tag: 'auth',
    summary: 'Access Token 갱신',
    description:
      '본문 없이 member.sid 쿠키를 자동 전송합니다. 세션 만료와 기존 JWT는 유지됩니다.',
    data: 'AccessToken',
    security: 'session',
    errors: ['UNAUTHORIZED', 'TOO_MANY_REQUESTS'],
  })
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
