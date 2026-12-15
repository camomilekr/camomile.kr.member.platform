import { ArgumentsHost, Catch, HttpException } from '@nestjs/common';
import { BaseExceptionFilter, HttpAdapterHost } from '@nestjs/core';
import type { Request, Response } from 'express';

@Catch()
export class ApiResponseFilter extends BaseExceptionFilter {
  constructor(adapterHost: HttpAdapterHost) {
    super(adapterHost.httpAdapter);
  }
  catch(exception: unknown, host: ArgumentsHost) {
    const request = host.switchToHttp().getRequest<Request>();
    if (!/^\/api\/(?:auth|users)(?:\/|$)/.test(request.path))
      return super.catch(exception, host);
    const status =
      exception instanceof HttpException ? exception.getStatus() : 500;
    const codes: Record<number, string> = {
      400: 'BAD_REQUEST',
      401: 'UNAUTHORIZED',
      404: 'NOT_FOUND',
      409: 'CONFLICT',
      500: 'INTERNAL_SERVER_ERROR',
      503: 'SERVICE_UNAVAILABLE',
    };
    const message =
      status === 500
        ? '서버에서 오류가 발생했습니다.'
        : status === 400
          ? request.path === '/api/auth/login'
            ? '로그인 정보가 잘못되었습니다.'
            : '입력한 정보가 잘못되었습니다.'
          : (exception as HttpException).message;
    host
      .switchToHttp()
      .getResponse<Response>()
      .setHeader('Cache-Control', 'no-store')
      .status(status)
      .json({
        status,
        data: null,
        error: { code: codes[status] ?? 'INTERNAL_SERVER_ERROR', message },
      });
  }
}
