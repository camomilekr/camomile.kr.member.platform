import type { User, UserRole, UserStatus } from './auth';

export interface WithdrawUserRequest {
  reason: string;
}

export interface WithdrawUserVariables extends WithdrawUserRequest {
  userId: number;
}

export interface UserListQuery {
  keyword?: string;
  page?: number; // 1~21474836, 기본 1
  limit?: number; // 1~100, 기본 20
}
export interface UserListResponse {
  items: User[];
  total: number;
  page: number;
  limit: number;
}
export interface UpdateUserRequest {
  name?: string;
  phone?: string;
  role?: UserRole; // ADMIN 전용
  status?: Exclude<UserStatus, 'CREATED'>; // ADMIN 전용, ACTIVE ↔ PAUSED
}
export interface UpdateUserVariables {
  userId: number;
  input: UpdateUserRequest;
}
