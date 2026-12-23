import { useQuery } from '@tanstack/react-query';
import { getHealthLive, getHealthReady } from './api';

export const healthKeys = {
  all: ['health'] as const,
  live: ['health', 'live'] as const,
  ready: ['health', 'ready'] as const,
};

export const useHealthLiveQuery = () =>
  useQuery({
    queryKey: healthKeys.live,
    queryFn: ({ signal }) => getHealthLive(signal),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
export const useHealthReadyQuery = () =>
  useQuery({
    queryKey: healthKeys.ready,
    queryFn: ({ signal }) => getHealthReady(signal),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
