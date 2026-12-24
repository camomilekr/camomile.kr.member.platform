import type { UserRole, UserStatus } from '../user.entity';

export interface UpdateUserDto {
  name?: string;
  phone?: string;
  role?: UserRole;
  status?: UserStatus;
}
