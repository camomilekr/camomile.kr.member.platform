import { type ApiResponse } from '@/types/api';
import { ApiError, InvalidResponseError } from '@/types/error';

export const request = async <T>(
  url: string,
  options?: RequestInit,
): Promise<T> => {
  const response = await fetch(url, options);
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

  if ('error' in body && body.error !== null) {
    throw new ApiError(body);
  }

  if (!response.ok) {
    throw new InvalidResponseError('Unexpected HTTP status', response.status);
  }

  return body.data;
};
