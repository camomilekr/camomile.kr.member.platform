import type { UserRole } from '../../user/user.entity';

export interface LoginDto {
  loginId: string;
  password: string;
}
export interface RegisterDto extends LoginDto {
  name: string;
  phone: string;
  role: UserRole;
}
