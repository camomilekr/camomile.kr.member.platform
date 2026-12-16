import {
  Injectable,
  Logger,
  type OnModuleInit,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ServiceUnavailableException } from '@nestjs/common';
import { createClient } from 'redis';
import { getSessionOptions } from './session.options';
import type { ActiveSession } from './session-data';

export interface LoginPolicy {
  limit: number;
  clearFailures: boolean;
}

@Injectable()
export class SessionRedisService
  implements OnModuleInit, OnApplicationShutdown
{
  private readonly logger = new Logger(SessionRedisService.name);
  private connectedOnce = false;
  readonly client: ReturnType<typeof createClient>;
  readonly verificationPrefix: string;
  readonly loginFailurePrefix: string;
  readonly ratePrefix: string;
  private readonly prefix: string;

  constructor(config: ConfigService) {
    const options = getSessionOptions(config);
    this.verificationPrefix = options.verificationPrefix;
    this.loginFailurePrefix = options.loginFailurePrefix;
    this.ratePrefix = options.ratePrefix;
    this.prefix = options.prefix;
    this.client = createClient({
      url: options.redisUrl,
      disableOfflineQueue: true,
      commandOptions: { timeout: 5000 },
      socket: {
        connectTimeout: 5000,
        // Fail startup promptly; reconnect after an established connection drops.
        reconnectStrategy: (retries) =>
          this.connectedOnce
            ? Math.min(100 * 2 ** Math.min(retries, 5), 3000)
            : false,
      },
    });
    // Driver errors can contain connection information. Keep credentials out of logs.
    this.client.on('error', () =>
      this.logger.error('Redis session connection failed'),
    );
  }

  async run<T>(operation: () => Promise<T>) {
    try {
      return await operation();
    } catch {
      throw new ServiceUnavailableException('Session storage is unavailable');
    }
  }

  // Fixed windows. Only verification failures use refundable slots.
  async consume(key: string, limit: number, seconds: number, ticket: string) {
    const result = await this.run(() =>
      this.client.eval(
        `local count
       if ARGV[3] == '' then
         count = redis.call('INCR', KEYS[1])
       else
         count = redis.call('SCARD', KEYS[1]) + 1
         if count <= tonumber(ARGV[1]) then redis.call('SADD', KEYS[1], ARGV[3]) end
       end
       if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[2]) end
       if count > tonumber(ARGV[1]) then return math.max(1, redis.call('PTTL', KEYS[1])) end
       return 0`,
        {
          keys: [this.ratePrefix + key],
          arguments: [String(limit), String(seconds), ticket],
        },
      ),
    );
    return Number(result);
  }

  async release(key: string, ticket: string) {
    await this.run(() => this.client.sRem(this.ratePrefix + key, ticket));
  }

  // Never refresh a time window or create a key on a read or successful check.
  async loginFailures(
    userId: number,
    limit: number,
    action: 'check' | 'mismatch' | 'success',
  ) {
    const count = await this.run(() =>
      this.client.eval(
        `local count = tonumber(redis.call('GET', KEYS[1]) or '0')
       if count >= tonumber(ARGV[1]) then return count end
       if ARGV[2] == 'mismatch' then return redis.call('INCR', KEYS[1]) end
       if ARGV[2] == 'success' then
         redis.call('DEL', KEYS[1])
         return 0
       end
       return count`,
        {
          keys: [this.loginFailurePrefix + userId],
          arguments: [String(limit), action],
        },
      ),
    );
    return Number(count);
  }

  async clearLoginFailures(userId: number) {
    await this.run(() => this.client.del(this.loginFailurePrefix + userId));
  }

  async read(userId: number): Promise<ActiveSession | null> {
    return this.run(async () => {
      const raw = await this.client.get(this.prefix + userId);
      if (!raw) return null;
      const session = JSON.parse(raw) as ActiveSession;
      if (
        session.userId !== userId ||
        !Number.isSafeInteger(session.expiresAt) ||
        typeof session.sessionHash !== 'string' ||
        !/^[a-f0-9]{64}$/.test(session.sessionHash)
      )
        throw new Error('Invalid session record');
      return session;
    });
  }

  // Both paths check the lock before swapping sessions. Only a successful
  // password login clears failures, in the same atomic operation.
  async replace(
    session: ActiveSession,
    previousHash: string | null,
    policy?: LoginPolicy,
  ) {
    const result = await this.run(() =>
      this.client.eval(
        `if KEYS[2] and tonumber(redis.call('GET', KEYS[2]) or '0') >= tonumber(ARGV[4]) then return -1 end
         local current = redis.call('GET', KEYS[1])
         if current then
           if cjson.decode(current).sessionHash ~= ARGV[1] then return 0 end
         elseif ARGV[1] ~= '' then
           return 0
         end
         redis.call('SET', KEYS[1], ARGV[2], 'PXAT', ARGV[3])
         if KEYS[2] and ARGV[5] == '1' then redis.call('DEL', KEYS[2]) end
         return 1`,
        {
          keys: [
            this.prefix + session.userId,
            ...(policy ? [this.loginFailurePrefix + session.userId] : []),
          ],
          arguments: [
            previousHash ?? '',
            JSON.stringify(session),
            String(session.expiresAt),
            String(policy?.limit ?? ''),
            policy?.clearFailures ? '1' : '0',
          ],
        },
      ),
    );
    return result === -1 ? ('locked' as const) : result === 1;
  }

  // An old logout or post-commit cleanup must never remove a newer login.
  async revoke(userId: number, sessionHash: string) {
    const result = await this.run(() =>
      this.client.eval(
        `local current = redis.call('GET', KEYS[1])
       if not current then return 0 end
       if cjson.decode(current).sessionHash ~= ARGV[1] then return -1 end
       return redis.call('DEL', KEYS[1])`,
        { keys: [this.prefix + userId], arguments: [sessionHash] },
      ),
    );
    return result !== -1;
  }

  async onModuleInit() {
    try {
      await this.client.connect();
      this.connectedOnce = true;
    } catch {
      if (this.client.isOpen) this.client.destroy();
      throw new Error('Unable to connect to Redis session store');
    }
  }

  async onApplicationShutdown() {
    // Nest calls this after the HTTP server has drained active requests.
    if (!this.client.isOpen) return;
    if (this.client.isReady) await this.client.close();
    else this.client.destroy();
  }
}
