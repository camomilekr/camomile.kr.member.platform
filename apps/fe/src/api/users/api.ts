import { request } from '@/api/client';
import type { EmptyResponse } from '@/types/api';
import type { User } from '@/types/auth';
import type {
  UserListQuery,
  UserListResponse,
  UpdateUserRequest,
  WithdrawUserRequest,
} from '@/types/user';

export const getUsers = (
  accessToken: string,
  { page = 1, limit = 20, keyword }: UserListQuery = {},
  signal?: AbortSignal,
): Promise<UserListResponse> => {
  const query = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (keyword) query.set('keyword', keyword);
  return request(`/api/users?${query}`, { accessToken, signal });
};
export const getUser = (
  accessToken: string,
  userId: number,
  signal?: AbortSignal,
): Promise<User> => request(`/api/users/${userId}`, { accessToken, signal });
export const updateUser = (
  accessToken: string,
  userId: number,
  input: UpdateUserRequest,
): Promise<User> =>
  request(`/api/users/${userId}`, {
    accessToken,
    method: 'PUT',
    body: JSON.stringify(input),
  });
export const deleteUser = (
  accessToken: string,
  userId: number,
  input: WithdrawUserRequest,
): Promise<EmptyResponse> =>
  request(`/api/users/${userId}`, {
    accessToken,
    method: 'DELETE',
    body: JSON.stringify(input),
  });
