import type { User } from './user.entity';

export function presentUserProfile(user: User) {
  const {
    userId,
    loginId,
    name,
    phone,
    role,
    createdAt,
    updatedAt,
    deletedAt,
  } = user;
  return {
    userId,
    loginId,
    name,
    phone,
    role,
    createdAt,
    updatedAt,
    deletedAt,
  };
}

export function presentAuthenticatedUser(user: User) {
  const { accessToken, refreshToken, lastLoginAt, passwordChangedAt } = user;
  return {
    ...presentUserProfile(user),
    accessToken,
    refreshToken,
    lastLoginAt,
    passwordChangedAt,
  };
}
