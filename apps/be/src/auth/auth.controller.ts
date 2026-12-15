import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Post,
  Put,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import { AuthService } from './auth.service';
import { validateUserBody } from '../common/validation/user-body';
import type { LoginDto, RegisterDto } from './dto/auth.dto';

@Controller('api/auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}
  @Post('register')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async register(
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.signedIn(
      response,
      await this.auth.register(
        validateUserBody(body, 'register') as unknown as RegisterDto,
      ),
    );
  }
  @Post('login')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async login(
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.signedIn(
      response,
      await this.auth.login(
        validateUserBody(body, 'login') as unknown as LoginDto,
      ),
    );
  }
  @Put('logout')
  @Header('Cache-Control', 'no-store')
  async logout(
    @Body() body: unknown,
    @Headers('authorization') authorization: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.auth.logout(
      validateUserBody(body, 'login') as unknown as LoginDto,
      authorization,
    );
    response.clearCookie('member_session', this.cookieOptions());
    return { status: 200, data: {}, error: null };
  }
  @Get('me')
  @Header('Cache-Control', 'no-store')
  async me(@Headers('cookie') cookie?: string) {
    return { status: 200, data: await this.auth.me(cookie), error: null };
  }
  private cookieOptions() {
    return {
      httpOnly: true,
      sameSite: 'lax' as const,
      secure: this.config.get('NODE_ENV') === 'production',
      path: '/api/auth',
    };
  }
  private signedIn(
    response: Response,
    result: Awaited<ReturnType<AuthService['login']>>,
  ) {
    response.cookie('member_session', result.sessionId, {
      ...this.cookieOptions(),
      expires: result.expiresAt,
    });
    return { status: 200, data: result.user, error: null };
  }
}
