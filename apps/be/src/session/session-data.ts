export interface ActiveSession {
  userId: number;
  sessionHash: string;
  expiresAt: number;
}
