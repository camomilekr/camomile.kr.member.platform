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
