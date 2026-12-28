import type { User } from './auth';

export interface UserSession {
  accessToken: string;
  // 현재 로그인한 회원입니다. 화면에서 조회하거나 수정하는 대상 회원과는 다를 수 있습니다.
  actor: User;
  // 클라이언트의 인증 상태와 캐시를 정리합니다. 서버 로그아웃 요청은 별도로 보냅니다.
  endSession: () => void;
}
