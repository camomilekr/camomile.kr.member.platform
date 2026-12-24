import { ApiEndpoint } from '../common/swagger/api';
import {
  UserIdParam,
  PageQuery,
  LimitQuery,
  KeywordQuery,
} from './user.swagger';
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
      '회원 목록을 페이지별로 조회합니다. 기본값은 1페이지, 페이지당 20명입니다. 일반 회원은 활성 회원만, 관리자는 인증 대기·활성·정지 회원을 모두 조회할 수 있습니다. 탈퇴 회원은 목록과 전체 회원 수(total)에서 제외합니다. page, limit, keyword는 각각 한 번만 보내세요. page와 limit은 앞에 0을 붙일 수 없습니다.',
    data: 'UserPage',
    security: 'bearer',
  })
  @PageQuery()
  @LimitQuery()
  @KeywordQuery()
  @Get()
  @Header('Cache-Control', 'no-store')
  async findAll(
    @Query() query: Record<string, unknown>,
    @Headers('authorization') authorization?: string,
  ) {
    if (
      Object.keys(query).some(
        (key) => !['page', 'limit', 'keyword'].includes(key),
      )
    )
      throw new BadRequestException('입력한 정보가 잘못되었습니다.');
    const page = this.pagination(query.page, 1, 21474836);
    const limit = this.pagination(query.limit, 20, 100);
    const { keyword } = query;
    if (
      keyword !== undefined &&
      (typeof keyword !== 'string' ||
        keyword.length > 500 ||
        keyword.includes('\0'))
    )
      throw new BadRequestException('입력한 정보가 잘못되었습니다.');
    return this.ok(
      await this.users.findAll(page, limit, authorization, keyword?.trim()),
    );
  }
  @ApiEndpoint({
    tag: 'users',
    summary: '회원 상세 조회',
    description:
      '회원 번호로 한 명의 정보를 조회합니다. 본인뿐 아니라 다른 회원도 조회할 수 있습니다. 일반 회원은 활성 회원만, 관리자는 모든 상태의 회원을 볼 수 있습니다. 조회 권한이 없는 회원과 탈퇴한 회원은 모두 404로 응답합니다.',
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
      '바꿀 항목만 요청 본문에 한 개 이상 보내 주세요. 일반 회원은 본인의 이름·전화번호를 수정할 수 있습니다. 관리자는 다른 회원도 수정할 수 있고 권한과 이용 상태도 바꿀 수 있습니다. 비밀번호는 이메일 인증 후 비밀번호 재설정 API로만 변경합니다.\n\n상태는 활성(ACTIVE)과 정지(PAUSED) 사이에서만 변경할 수 있으며 본인을 정지할 수는 없습니다. 권한·상태가 실제로 바뀌면 대상 회원의 기존 로그인이 종료됩니다.',
    data: 'UserProfile',
    security: 'bearer',
    body: 'UpdateUser',
    errors: ['FORBIDDEN', 'NOT_FOUND', 'INVALID_STATUS_TRANSITION'],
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
      '일반 회원은 본인만, 관리자는 다른 회원도 탈퇴시킬 수 있습니다. 직접 입력한 탈퇴 사유(reason)를 JSON 본문으로 반드시 보내세요. 앞뒤 공백 제거 후 유니코드 코드 포인트 1~1000자입니다. 사유 저장과 soft delete를 같은 DB 트랜잭션에서 처리하며 사유는 공개 프로필과 로그에 노출하지 않습니다. 대상 회원의 로그인과 진행 중인 이메일 인증·비밀번호 재설정도 사용할 수 없게 됩니다.',
    data: 'Empty',
    security: 'bearer',
    body: 'WithdrawUser',
    errors: ['FORBIDDEN', 'NOT_FOUND'],
  })
  @UserIdParam()
  @Delete(':userId')
  @Header('Cache-Control', 'no-store')
  async remove(
    @Param('userId') userId: string,
    @Body() body: unknown,
    @Headers('authorization') authorization?: string,
  ) {
    await this.users.remove(
      userId,
      validateUserBody(body, 'withdraw').reason,
      authorization,
    );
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
