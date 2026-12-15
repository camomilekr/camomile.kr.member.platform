import type { User } from './user.entity';

export function presentUser(user: User) {
  const { password: _password, ...response } = user;
  void _password;
  return response;
}

export function presentUserProfile(user: User) {
  const {
    password: _password,
    accessToken: _accessToken,
    refreshToken: _refreshToken,
    ...response
  } = user;
  void _password;
  void _accessToken;
  void _refreshToken;
  return response;
}
