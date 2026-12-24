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
      '일반 회원으로 가입하고 이메일로 인증번호를 보냅니다. 아직 로그인된 상태는 아닙니다. 응답의 verificationId와 메일로 받은 번호를 이메일 인증 API에 보내 주세요. 미탈퇴 계정의 이메일은 중복 가입할 수 없습니다. 탈퇴한 이메일로 재가입하면 새 MEMBER·CREATED 계정을 생성하며 이전 권한과 인증을 복원하지 않습니다. 메일 발송에 실패했다면 로그인 API로 인증을 다시 진행할 수 있습니다.',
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
      '이메일로 받은 6자리 번호를 확인해 계정을 활성화하고 로그인합니다. verificationId는 가장 최근에 받은 값을 사용하세요. 번호가 만료되었거나 이미 사용되었거나 오답 횟수를 초과했다면 로그인부터 다시 진행해 주세요. PASSWORD_LOCKED가 반환되어도 이메일 인증은 완료된 상태입니다. 이 경우 비밀번호를 재설정한 뒤 로그인해야 합니다.',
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
      '비밀번호를 바꿀 이메일 주소로 인증번호를 요청합니다. 이메일 인증 전인 회원과 활성 회원에게만 메일을 보냅니다. 가입 여부가 다른 사람에게 알려지지 않도록 미가입·탈퇴·정지 계정에도 같은 형식으로 응답합니다. 응답이 성공해도 메일 발송까지 완료되었다는 뜻은 아닙니다.',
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
      '비밀번호 찾기에서 받은 verificationId와 이메일의 6자리 번호를 보냅니다. 성공하면 다음 비밀번호 재설정 API에서 사용할 resetToken을 받습니다. 토큰은 기본 10분 동안 한 번만 사용할 수 있고, 이전에 받은 토큰은 사용할 수 없게 됩니다. 번호가 만료되었거나 바뀌었거나 오답 횟수를 초과했다면 비밀번호 찾기부터 다시 진행해 주세요.',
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
      '인증번호 확인에서 받은 resetToken과 새 비밀번호를 보냅니다. 성공하면 기존 로그인을 종료하고 비밀번호 오류로 인한 로그인 잠금을 해제합니다. 이메일 인증 여부 등 회원 상태는 바꾸지 않습니다. 자동 로그인되지 않으므로 새 비밀번호로 로그인해 주세요. 만료되었거나 이미 사용했거나 새 토큰으로 교체된 토큰은 사용할 수 없습니다.',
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
      '이메일과 비밀번호로 로그인합니다. 응답의 data.result에 따라 다음 화면을 결정해 주세요.\n\n- AUTHENTICATED: 로그인 성공입니다. accessToken을 받고 브라우저에는 로그인 쿠키가 저장됩니다. 이전 로그인은 종료됩니다.\n- EMAIL_VERIFICATION_REQUIRED: 이메일 인증이 필요합니다. 토큰은 발급되지 않습니다. 응답의 verificationId와 메일로 받은 번호로 이메일 인증을 진행해 주세요.\n\n최상위 status는 HTTP 응답 코드이고 data.status는 회원 상태입니다. 비밀번호를 연속으로 틀려 잠기면(기본 5회) 비밀번호를 재설정해야 합니다.',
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
      '현재 브라우저의 로그인 쿠키(member.sid)로 로그인을 종료합니다. 요청 본문은 보내지 마세요. 쿠키가 없거나 이미 로그아웃했어도 성공으로 응답합니다.',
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
    description:
      '로그인한 회원의 정보를 조회합니다. 상단 Authorize에 로그인 응답의 accessToken을 입력한 뒤 호출해 주세요. 비밀번호는 응답에 포함되지 않습니다.',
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
      '브라우저에 저장된 로그인 쿠키(member.sid)로 새 accessToken을 받습니다. 요청 본문은 보내지 마세요. 이후 요청에는 새 토큰을 사용하면 됩니다. 기존 토큰의 유효기간과 로그인 세션의 종료 시각이 늘어나는 것은 아닙니다.',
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
