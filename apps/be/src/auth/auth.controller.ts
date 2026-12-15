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
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { SessionService } from '../session/session.service';
import { AuthService } from './auth.service';
import { validateUserBody } from '../common/validation/user-body';
import type { LoginDto, RegisterDto } from './dto/auth.dto';

@Controller('api/auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
  ) {}
  @Post('register')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async register(@Body() body: unknown, @Req() request: Request) {
    return this.ok(
      await this.auth.register(
        validateUserBody(body, 'register') as unknown as RegisterDto,
        request,
      ),
    );
  }
  @Post('login')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async login(@Body() body: unknown, @Req() request: Request) {
    return this.ok(
      await this.auth.login(
        validateUserBody(body, 'login') as unknown as LoginDto,
        request,
      ),
    );
  }
  @Put('logout')
  @Header('Cache-Control', 'no-store')
  async logout(
    @Body() body: unknown,
    @Headers('authorization') authorization: string | undefined,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const userId = await this.auth.logout(
      validateUserBody(body, 'login') as unknown as LoginDto,
      authorization,
    );
    if (request.session?.auth?.userId === String(userId))
      await this.sessions.destroy(request, response);
    else this.sessions.clearCookie(response);
    return this.ok({});
  }
  @Get('me')
  @Header('Cache-Control', 'no-store')
  async me(@Req() request: Request) {
    return this.ok(await this.auth.me(request));
  }
  private ok(data: unknown) {
    return { status: 200, data, error: null };
  }
}
