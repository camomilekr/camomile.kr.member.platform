import { type ApiResponse } from '@/types/api';
import { ApiError, InvalidResponseError } from '@/types/error';

export interface ApiRequestOptions extends RequestInit {
  accessToken?: string;
}

export const request = async <T>(
  url: string,
  { accessToken, ...options }: ApiRequestOptions = {},
): Promise<T> => {
  const headers = new Headers(options.headers);
  if (options.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);

  const response = await fetch(url, {
    credentials: 'include',
    cache: 'no-store',
    ...options,
    headers,
  });
  let body: ApiResponse<T>;

  try {
    body = await response.json();
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new InvalidResponseError(
        'Invalid JSON response',
        response.status,
        error,
      );
    }
    throw error;
  }

  if (
    typeof body !== 'object' ||
    body === null ||
    !('status' in body) ||
    !('data' in body) ||
    !('error' in body) ||
    body.status !== response.status
  ) {
    throw new InvalidResponseError('Invalid API response', response.status);
  }

  if (!response.ok) {
    if (
      body.error &&
      typeof body.error.code === 'string' &&
      typeof body.error.message === 'string'
    ) {
      throw new ApiError(
        body as Extract<ApiResponse<unknown>, { data: null }>,
        response.headers.get('Retry-After'),
      );
    }
    throw new InvalidResponseError('Unexpected HTTP status', response.status);
  }
  if (body.error !== null) {
    throw new InvalidResponseError('Invalid API response', response.status);
  }
  return body.data;
};
