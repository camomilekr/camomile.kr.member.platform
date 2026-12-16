import type { User } from './user.entity';

export function presentUserProfile(user: User) {
  const {
    userId,
    loginId,
    name,
    phone,
    role,
    status,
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
    status,
    createdAt,
    updatedAt,
    deletedAt,
  };
}
