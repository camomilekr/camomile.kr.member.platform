import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getUsers, getUser, updateUser, deleteUser } from './api';
import type {
  UserListQuery,
  UpdateUserVariables,
  WithdrawUserVariables,
} from '@/types/user';

export const userKeys = {
  all: ['users'] as const,
  list: (
    accessToken: string,
    { page = 1, limit = 20, keyword = '' }: UserListQuery = {},
  ) => ['users', accessToken, 'list', { page, limit, keyword }] as const,
  detail: (accessToken: string, userId: number) =>
    ['users', accessToken, 'detail', userId] as const,
};

export const useUsersQuery = (accessToken: string, query: UserListQuery = {}) =>
  useQuery({
    queryKey: userKeys.list(accessToken, query),
    queryFn: ({ signal }) => getUsers(accessToken, query, signal),
    enabled: Boolean(accessToken),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
export const useUserQuery = (accessToken: string, userId: number) =>
  useQuery({
    queryKey: userKeys.detail(accessToken, userId),
    queryFn: ({ signal }) => getUser(accessToken, userId, signal),
    enabled: Boolean(accessToken) && Number.isInteger(userId) && userId > 0,
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });

export const useUpdateUserMutation = (accessToken: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, input }: UpdateUserVariables) =>
      updateUser(accessToken, userId, input),
    retry: false,
    gcTime: 0,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: userKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
};
export const useDeleteUserMutation = (accessToken: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, reason }: WithdrawUserVariables) =>
      deleteUser(accessToken, userId, { reason }),
    retry: false,
    gcTime: 0,
    onSuccess: (_data, { userId }) => {
      queryClient.removeQueries({
        queryKey: userKeys.detail(accessToken, userId),
      });
      void queryClient.invalidateQueries({ queryKey: userKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
};
