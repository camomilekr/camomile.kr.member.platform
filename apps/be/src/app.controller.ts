import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { tags } from './common/swagger/api';
import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @ApiTags(tags.health)
  @ApiOperation({
    summary: '기본 응답',
    description: '서버의 기본 문자열 응답을 확인합니다.',
  })
  @ApiResponse({
    status: 200,
    description: '기본 문자열',
    content: {
      'text/html': { schema: { type: 'string', example: 'Hello World!' } },
    },
  })
  @Get()
  getHello(): string {
    return this.appService.getHello();
  }
}
