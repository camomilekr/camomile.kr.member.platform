import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

export type Credentials = { loginId: string; password: string };
export type CredentialState = {
  available: boolean;
  credentials: Credentials | null;
  error?: string;
};
export interface CredentialCipher {
  available(): Promise<boolean>;
  encrypt(value: string): Promise<Buffer>;
  decrypt(value: Buffer): Promise<{ result: string; shouldReEncrypt: boolean }>;
}

export function validCredentials(value: unknown): value is Credentials {
  if (!value || typeof value !== 'object') return false;
  const input = value as Partial<Credentials>;
  return (
    typeof input.loginId === 'string' &&
    input.loginId.length > 0 &&
    input.loginId.length <= 500 &&
    typeof input.password === 'string' &&
    Array.from(input.password).length > 0 &&
    Array.from(input.password).length <= 128
  );
}

export class CredentialStore {
  private readonly directory: string;
  private readonly file: string;
  private readonly origin: string;
  private pending: Promise<unknown> = Promise.resolve();

  constructor(
    userData: string,
    rendererUrl: string,
    private readonly cipher: CredentialCipher,
  ) {
    this.origin = new URL(rendererUrl).origin;
    this.directory = path.join(userData, 'credentials');
    const key = createHash('sha256').update(this.origin).digest('hex');
    this.file = path.join(this.directory, `${key}.bin`);
  }

  private serial<T>(action: () => Promise<T>): Promise<T> {
    const result = this.pending.then(action);
    this.pending = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  private async write(credentials: Credentials): Promise<void> {
    const encrypted = await this.cipher.encrypt(
      JSON.stringify({
        version: 1,
        origin: this.origin,
        ...credentials,
      }),
    );
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const temporary = `${this.file}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, encrypted, { mode: 0o600, flag: 'wx' });
      await rename(temporary, this.file);
    } finally {
      await rm(temporary, { force: true });
    }
  }

  read(): Promise<CredentialState> {
    return this.serial(async () => {
      try {
        if (!(await this.cipher.available()))
          return { available: false, credentials: null };
      } catch {
        return { available: false, credentials: null };
      }
      try {
        let encrypted: Buffer;
        try {
          encrypted = await readFile(this.file);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === 'ENOENT')
            return { available: true, credentials: null };
          throw error;
        }
        const decrypted = await this.cipher.decrypt(encrypted);
        const value: unknown = JSON.parse(decrypted.result);
        if (
          !validCredentials(value) ||
          (value as { origin?: unknown }).origin !== this.origin ||
          (value as { version?: unknown }).version !== 1
        )
          throw new Error('Invalid credentials');
        const credentials = {
          loginId: value.loginId,
          password: value.password,
        };
        if (decrypted.shouldReEncrypt) await this.write(credentials);
        return { available: true, credentials };
      } catch {
        return {
          available: true,
          credentials: null,
          error:
            '저장된 로그인 정보를 읽을 수 없습니다. 삭제 후 다시 저장해 주세요.',
        };
      }
    });
  }

  save(value: unknown): Promise<boolean> {
    // IPC 입력 객체를 기다리는 동안 변경할 수 없도록 필요한 필드만 복사합니다.
    const credentials = validCredentials(value)
      ? { loginId: value.loginId, password: value.password }
      : null;
    return this.serial(async () => {
      try {
        if (!credentials || !(await this.cipher.available())) return false;
        await this.write(credentials);
        return true;
      } catch {
        return false;
      }
    });
  }

  remove(): Promise<boolean> {
    return this.serial(async () => {
      try {
        await rm(this.file, { force: true });
        return true;
      } catch {
        return false;
      }
    });
  }
}
