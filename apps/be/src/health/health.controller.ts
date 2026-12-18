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
    summary: '서버가 응답하는지 확인',
    description: '서버가 HTTP 요청에 응답하는지 확인합니다.',
  })
  @ApiResponse({ status: 200, description: '정상', schema: healthy })
  @Get('live')
  @Header('Cache-Control', 'no-store')
  live() {
    return { status: 'ok' };
  }

  @ApiOperation({
    summary: '요청을 받을 준비가 되었는지 확인',
    description:
      '앱 시작이 끝났으면 200, 아직 시작 전이거나 종료 중이면 503을 반환합니다. DB·Redis 연결 상태를 별도로 검사하는 API는 아닙니다.',
  })
  @ApiResponse({ status: 200, description: '정상', schema: healthy })
  @ApiResponse({
    status: 503,
    description:
      '앱이 아직 시작되지 않았거나 종료 중이므로 새 요청을 받을 수 없습니다.',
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
