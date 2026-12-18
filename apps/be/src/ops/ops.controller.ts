import { ApiEndpoint } from '../common/swagger/api';
import { UserIdParam } from '../user/user.swagger';
import {
  BadRequestException,
  Body,
  Controller,
  Header,
  HttpCode,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import type { RegisterDto } from '../auth/dto/auth.dto';
import { validateUserBody } from '../common/validation/user-body';
import { parseUserId } from '../common/validation/user-id';
import { OpsApiKeyGuard } from './ops-api-key.guard';
import { OpsService } from './ops.service';

@UseGuards(OpsApiKeyGuard)
@Controller('api/ops/admins')
export class OpsController {
  constructor(private readonly ops: OpsService) {}

  @ApiEndpoint({
    tag: 'ops',
    summary: '관리자 생성',
    description:
      '이메일 인증이 끝난 상태의 관리자 계정을 바로 만듭니다. 일반 회원의 로그인 토큰 대신 별도 운영자 키가 필요하며, 운영자 API를 활성화한 환경에서만 사용할 수 있습니다. 계정을 만든 뒤 로그인은 별도로 진행해 주세요.',
    data: 'UserProfile',
    security: 'operator',
    body: 'CreateAdmin',
    errors: ['CONFLICT'],
  })
  @Post()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async create(@Body() body: unknown) {
    const input = validateUserBody(body, 'admin') as unknown as Omit<
      RegisterDto,
      'role'
    >;
    return { status: 200, data: await this.ops.create(input), error: null };
  }

  @ApiEndpoint({
    tag: 'ops',
    summary: '관리자 승급',
    description:
      '활성 상태의 일반 회원을 관리자로 바꿉니다. 별도 운영자 키가 필요하며 요청 본문은 보내지 마세요. 변경 대상의 기존 로그인은 종료됩니다. 이미 관리자인 경우에는 회원 상태와 로그인을 바꾸지 않습니다.',
    data: 'UserProfile',
    security: 'operator',
    errors: ['NOT_FOUND', 'INVALID_ADMIN_TARGET'],
  })
  @UserIdParam()
  @Put(':userId')
  @Header('Cache-Control', 'no-store')
  async promote(@Param('userId') id: string, @Body() body: unknown) {
    if (body !== undefined) throw new BadRequestException();
    return {
      status: 200,
      data: await this.ops.promote(parseUserId(id)),
      error: null,
    };
  }
}
