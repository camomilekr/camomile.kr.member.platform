import {
  ArgumentsHost,
  Catch,
  HttpException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { BaseExceptionFilter, HttpAdapterHost } from '@nestjs/core';
import { RateLimitException } from '../session/rate-limit.service';
import type { Request, Response } from 'express';

// Distinguish connectivity failures from failed queries and application errors.
function isStorageUnavailable(error: unknown) {
  if (!(error instanceof Error)) return false;
  const code = (error as NodeJS.ErrnoException).code;
  return (
    (code !== undefined &&
      (/^08[A-Z0-9]{3}$/.test(code) ||
        [
          '57P01',
          '57P02',
          '57P03',
          '53300',
          'ECONNREFUSED',
          'ECONNRESET',
          'ETIMEDOUT',
          'ENOTFOUND',
          'EAI_AGAIN',
          'EPIPE',
          'EHOSTUNREACH',
          'ENETUNREACH',
        ].includes(code))) ||
    [
      'Connection terminated unexpectedly',
      'Connection terminated due to connection timeout',
      'timeout exceeded when trying to connect',
    ].includes(error.message)
  );
}

export class DomainException extends HttpException {
  constructor(
    readonly code:
      | 'VERIFICATION_EXPIRED'
      | 'INVALID_RESET_TOKEN'
      | 'INVALID_VERIFICATION_CODE'
      | 'INVALID_ADMIN_TARGET'
      | 'INVALID_STATUS_TRANSITION'
      | 'PASSWORD_LOCKED'
      | 'ACCOUNT_PAUSED',
    message: string,
    status: 400 | 403 | 409 = 400,
  ) {
    super(message, status);
  }
}

@Catch()
export class ApiResponseFilter extends BaseExceptionFilter {
  constructor(adapterHost: HttpAdapterHost) {
    super(adapterHost.httpAdapter);
  }
  catch(exception: unknown, host: ArgumentsHost) {
    const request = host.switchToHttp().getRequest<Request>();
    if (
      !/^\/api\/(?:auth|users|verification|ops|dashboard)(?:\/|$)/i.test(
        request.path,
      )
    )
      return super.catch(exception, host);
    if (
      !(exception instanceof HttpException) &&
      isStorageUnavailable(exception)
    )
      exception = new ServiceUnavailableException(
        '인증 저장소에 연결할 수 없습니다.',
      );
    // Nest's fallback 404 includes the raw URL, including any query string.
    if (
      /^\/api\/ops(?:\/|$)/i.test(request.path) &&
      exception instanceof NotFoundException &&
      exception.message.startsWith('Cannot ')
    )
      exception = new NotFoundException();
    if (exception instanceof RateLimitException)
      host
        .switchToHttp()
        .getResponse<Response>()
        .setHeader('Retry-After', exception.retryAfter);
    const status =
      exception instanceof HttpException ? exception.getStatus() : 500;
    const codes: Record<number, string> = {
      400: 'BAD_REQUEST',
      401: 'UNAUTHORIZED',
      403: 'FORBIDDEN',
      404: 'NOT_FOUND',
      409: 'CONFLICT',
      429: 'TOO_MANY_REQUESTS',
      500: 'INTERNAL_SERVER_ERROR',
      503: 'SERVICE_UNAVAILABLE',
    };
    const message =
      exception instanceof DomainException
        ? exception.message
        : status === 500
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
        error: {
          code:
            exception instanceof DomainException
              ? exception.code
              : (codes[status] ?? 'INTERNAL_SERVER_ERROR'),
          message,
        },
      });
  }
}
