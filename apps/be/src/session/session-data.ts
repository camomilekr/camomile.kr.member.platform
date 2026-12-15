import 'express-session';

declare module 'express-session' {
  interface SessionData {
    auth?: {
      userId: string;
      expiresAt: number;
      rememberMe: boolean;
      refreshToken?: string;
    };
  }
}
