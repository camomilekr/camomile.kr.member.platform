import type { UserRole, UserStatus } from '../user.entity';

export interface UpdateUserDto {
  name?: string;
  phone?: string;
  password?: string;
  role?: UserRole;
  status?: UserStatus;
}
