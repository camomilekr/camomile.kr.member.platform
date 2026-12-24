export {};

declare global {
  interface Window {
    desktopCredentials?: {
      read(): Promise<{
        available: boolean;
        credentials: { loginId: string; password: string } | null;
        error?: string;
      }>;
      save(credentials: {
        loginId: string;
        password: string;
      }): Promise<boolean>;
      remove(): Promise<boolean>;
    };
  }
}
