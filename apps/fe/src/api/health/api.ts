import { InvalidResponseError } from '@/types/error';
import type { HealthResponse } from '@/types/health';

// Health는 공통 { status, data, error } 응답을 사용하지 않습니다.
const getHealth = async (
  path: 'live' | 'ready',
  signal?: AbortSignal,
): Promise<HealthResponse> => {
  const response = await fetch(`/health/${path}`, {
    signal,
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new InvalidResponseError('Health check failed', response.status);
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch (error) {
    throw new InvalidResponseError(
      'Invalid health response',
      response.status,
      error,
    );
  }
  if (
    typeof body !== 'object' ||
    body === null ||
    !('status' in body) ||
    body.status !== 'ok'
  ) {
    throw new InvalidResponseError('Invalid health response', response.status);
  }
  return { status: 'ok' };
};

export const getHealthLive = (signal?: AbortSignal) =>
  getHealth('live', signal);
export const getHealthReady = (signal?: AbortSignal) =>
  getHealth('ready', signal);
