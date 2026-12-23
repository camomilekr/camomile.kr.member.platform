import type { ApiResponse, ErrorStatusCode } from '@/types/api';

export class ApiError extends Error {
  public readonly status: ErrorStatusCode;
  public readonly code: string;
  public readonly retryAfter: number | undefined;

  constructor(
    response: Extract<ApiResponse<unknown>, { status: ErrorStatusCode }>,
    retryAfter?: string | null,
  ) {
    super(response.error.message);
    this.name = 'ApiError';

    this.code = response.error.code;
    this.status = response.status;
    this.retryAfter =
      retryAfter != null && /^\d+$/.test(retryAfter)
        ? Number(retryAfter)
        : undefined;
  }
}

export class InvalidResponseError extends Error {
  public readonly status: number;

  constructor(message: string, status: number, cause?: unknown) {
    super(message, { cause });
    this.name = 'InvalidResponseError';

    this.status = status;
  }
}
