import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { object, text } from '../common/swagger/schema';
import { tags } from '../common/swagger/api';
import {
  Controller,
  Get,
  Header,
  ServiceUnavailableException,
} from '@nestjs/common';
import { HealthService } from './health.service';

const healthy = object({ status: text('정상 상태', 'ok', { enum: ['ok'] }) });

@ApiTags(tags.health)
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @ApiOperation({
    summary: '생존 상태',
    description: '서버가 HTTP 요청에 응답하는지 확인합니다.',
  })
  @ApiResponse({ status: 200, description: '정상', schema: healthy })
  @Get('live')
  @Header('Cache-Control', 'no-store')
  live() {
    return { status: 'ok' };
  }

  @ApiOperation({
    summary: '준비 상태',
    description: '시작 완료 후 요청을 처리할 수 있는지 확인합니다.',
  })
  @ApiResponse({ status: 200, description: '정상', schema: healthy })
  @ApiResponse({
    status: 503,
    description: '시작 전 또는 종료 중',
    schema: object({
      statusCode: {
        type: 'integer',
        description: 'HTTP 상태 코드',
        enum: [503],
        example: 503,
      },
      message: text('준비 상태 메시지', 'Application is not ready'),
      error: text('HTTP 오류명', 'Service Unavailable'),
    }),
  })
  @Get('ready')
  @Header('Cache-Control', 'no-store')
  ready() {
    if (!this.healthService.isReady()) {
      throw new ServiceUnavailableException('Application is not ready');
    }

    return { status: 'ok' };
  }
}
