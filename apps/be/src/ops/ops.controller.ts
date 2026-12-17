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
      '별도 운영자 키로 ACTIVE ADMIN을 생성합니다. 이메일 인증과 자동 로그인은 없습니다.',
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
      '본문 없이 호출하세요. ACTIVE MEMBER의 기존 세션을 폐기하고 ADMIN으로 변경합니다. 기존 ADMIN은 상태와 세션을 유지합니다.',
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
