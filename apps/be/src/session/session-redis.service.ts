import {
  Injectable,
  Logger,
  type OnModuleInit,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RedisStore } from 'connect-redis';
import { createClient } from 'redis';
import { getSessionOptions } from './session.options';
import './session-data';

@Injectable()
export class SessionRedisService
  implements OnModuleInit, OnApplicationShutdown
{
  private readonly logger = new Logger(SessionRedisService.name);
  private connectedOnce = false;
  readonly client: ReturnType<typeof createClient>;
  readonly store: RedisStore;

  constructor(config: ConfigService) {
    const options = getSessionOptions(config);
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
    this.store = new RedisStore({
      client: this.client,
      prefix: options.prefix,
      disableTouch: true,
      ttl: (data) =>
        data.auth
          ? Math.ceil((data.auth.expiresAt - Date.now()) / 1000)
          : options.ttlSeconds,
    });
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
