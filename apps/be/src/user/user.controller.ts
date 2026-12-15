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
  @Get(':userId')
  @Header('Cache-Control', 'no-store')
  async findOne(
    @Param('userId') userId: string,
    @Headers('authorization') authorization?: string,
  ) {
    return this.ok(await this.users.findOne(userId, authorization));
  }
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
