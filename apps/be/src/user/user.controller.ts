import { ApiEndpoint } from '../common/swagger/api';
import { UserIdParam, PageQuery, LimitQuery } from './user.swagger';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  Param,
  Put,
  Query,
} from '@nestjs/common';
import { UserService } from './user.service';
import { validateUserBody } from '../common/validation/user-body';
import type { UpdateUserDto } from './dto/user.dto';

@Controller('api/users')
export class UserController {
  constructor(private readonly users: UserService) {}
  @ApiEndpoint({
    tag: 'users',
    summary: '회원 목록 조회',
    description:
      'MEMBER는 ACTIVE만, ADMIN은 모든 상태를 조회합니다. 탈퇴 회원은 목록과 전체 건수에서 제외합니다. 중복·미등록 쿼리와 선행 0은 허용하지 않습니다.',
    data: 'UserPage',
    security: 'bearer',
  })
  @PageQuery()
  @LimitQuery()
  @Get()
  @Header('Cache-Control', 'no-store')
  async findAll(
    @Query() query: Record<string, unknown>,
    @Headers('authorization') authorization?: string,
  ) {
    if (Object.keys(query).some((key) => !['page', 'limit'].includes(key)))
      throw new BadRequestException('입력한 정보가 잘못되었습니다.');
    const page = this.pagination(query.page, 1, 21474836);
    const limit = this.pagination(query.limit, 20, 100);
    return this.ok(await this.users.findAll(page, limit, authorization));
  }
  @ApiEndpoint({
    tag: 'users',
    summary: '회원 상세 조회',
    description:
      '본인과 타인을 조회합니다. MEMBER는 ACTIVE만, ADMIN은 모든 상태를 볼 수 있습니다. 숨긴 회원과 탈퇴 회원은 404입니다.',
    data: 'UserProfile',
    security: 'bearer',
    errors: ['NOT_FOUND'],
  })
  @UserIdParam()
  @Get(':userId')
  @Header('Cache-Control', 'no-store')
  async findOne(
    @Param('userId') userId: string,
    @Headers('authorization') authorization?: string,
  ) {
    return this.ok(await this.users.findOne(userId, authorization));
  }
  @ApiEndpoint({
    tag: 'users',
    summary: '회원 수정',
    description:
      '한 필드 이상 지정하세요. MEMBER는 본인의 이름·전화번호·비밀번호만 수정합니다. ADMIN은 타인과 권한·상태도 수정합니다. ACTIVE ↔ PAUSED만 가능하며 본인 정지는 금지됩니다. 비밀번호 변경(요청 제한 적용)과 실제 권한·상태 변경 시 대상 세션을 폐기합니다.',
    data: 'UserProfile',
    security: 'bearer',
    body: 'UpdateUser',
    errors: [
      'FORBIDDEN',
      'NOT_FOUND',
      'INVALID_STATUS_TRANSITION',
      'TOO_MANY_REQUESTS',
    ],
  })
  @UserIdParam()
  @Put(':userId')
  @Header('Cache-Control', 'no-store')
  async update(
    @Param('userId') userId: string,
    @Body() body: unknown,
    @Headers('authorization') authorization?: string,
  ) {
    return this.ok(
      await this.users.update(
        userId,
        validateUserBody(body, 'update') as UpdateUserDto,
        authorization,
      ),
    );
  }
  @ApiEndpoint({
    tag: 'users',
    summary: '회원 탈퇴',
    description:
      'MEMBER는 본인만, ADMIN은 타인도 탈퇴 처리합니다. 논리 삭제 후 대상 세션과 인증 요청 및 재설정 권한을 폐기합니다.',
    data: 'Empty',
    security: 'bearer',
    errors: ['FORBIDDEN', 'NOT_FOUND'],
  })
  @UserIdParam()
  @Delete(':userId')
  @Header('Cache-Control', 'no-store')
  async remove(
    @Param('userId') userId: string,
    @Headers('authorization') authorization?: string,
  ) {
    await this.users.remove(userId, authorization);
    return this.ok({});
  }
  private pagination(value: unknown, fallback: number, maximum: number) {
    if (value === undefined) return fallback;
    if (
      typeof value !== 'string' ||
      !/^[1-9][0-9]*$/.test(value) ||
      Number(value) > maximum
    )
      throw new BadRequestException('입력한 정보가 잘못되었습니다.');
    return Number(value);
  }
  private ok(data: unknown) {
    return { status: 200, data, error: null };
  }
}
