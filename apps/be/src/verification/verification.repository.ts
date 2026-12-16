import { Injectable } from '@nestjs/common';
import { SessionRedisService } from '../session/session-redis.service';
import {
  VerificationPurpose,
  type VerificationRecord,
  type ResetGrant,
} from './verification.types';

@Injectable()
export class VerificationRepository {
  constructor(private readonly redis: SessionRedisService) {}
  private currentKey(userId: number | string, purpose: VerificationPurpose) {
    return this.redis.verificationPrefix + 'current:' + purpose + ':' + userId;
  }
  private requestKey(id: string) {
    return this.redis.verificationPrefix + 'request:' + id;
  }

  async current(userId: number | string, purpose: VerificationPurpose) {
    return this.redis.run(async () => {
      const raw = await this.redis.client.get(this.currentKey(userId, purpose));
      return raw ? (JSON.parse(raw) as VerificationRecord) : null;
    });
  }
  async find(id: string) {
    const key = await this.redis.run(() =>
      this.redis.client.get(this.requestKey(id)),
    );
    if (!key) return null;
    const record = await this.redis.run(async () => {
      const raw = await this.redis.client.get(key);
      return raw ? (JSON.parse(raw) as VerificationRecord) : null;
    });
    return record?.verificationId === id ? record : null;
  }

  // Rotate both keys only if the caller still owns the observed request.
  async replace(next: VerificationRecord, previousId?: string) {
    const key = this.currentKey(next.subject ?? next.userId, next.purpose);
    const result = await this.redis.run(() =>
      this.redis.client.eval(
        `local current=redis.call('GET',KEYS[1])
     if current then
       if cjson.decode(current).verificationId ~= ARGV[1] then return 0 end
       redis.call('DEL',KEYS[3])
     elseif ARGV[1] ~= '' then return 0 end
     redis.call('SET',KEYS[1],ARGV[2],'PXAT',ARGV[3])
     redis.call('SET',KEYS[2],KEYS[1],'PXAT',ARGV[3])
     return 1`,
        {
          keys: [
            key,
            this.requestKey(next.verificationId),
            this.requestKey(previousId ?? next.verificationId),
          ],
          arguments: [
            previousId ?? '',
            JSON.stringify(next),
            String(next.expiresAt),
          ],
        },
      ),
    );
    return result === 1;
  }

  // Preserve the original deadline and cooldown even when the last attempt fails.
  async consume(
    record: VerificationRecord,
    hash: string,
    max: number,
    reset?: { hash: string; grant: ResetGrant },
  ) {
    return this.redis.run(() =>
      this.redis.client.eval(
        `local raw=redis.call('GET',KEYS[1])
    if not raw then return 'invalid' end
    local current=cjson.decode(raw)
    if current.verificationId ~= ARGV[1] or current.attempts >= tonumber(ARGV[3]) then return 'invalid' end
    if current.userId == 0 or current.codeHash ~= ARGV[2] then
      current.attempts=current.attempts+1
      redis.call('SET',KEYS[1],cjson.encode(current),'KEEPTTL')
      if current.attempts >= tonumber(ARGV[3]) then return 'last_mismatch' end
      return 'mismatch'
    end
    if #KEYS == 4 then
      local old=redis.call('GET',KEYS[3])
      if old then redis.call('DEL',ARGV[4]..old) end
      redis.call('SET',KEYS[3],ARGV[5],'PXAT',ARGV[7])
      redis.call('SET',KEYS[4],ARGV[6],'PXAT',ARGV[7])
    end
    redis.call('DEL',KEYS[1],KEYS[2])
    return 'consumed'`,
        {
          keys: [
            this.currentKey(record.subject ?? record.userId, record.purpose),
            this.requestKey(record.verificationId),
            ...(reset
              ? [this.grantKey(record.userId), this.tokenPrefix + reset.hash]
              : []),
          ],
          arguments: [
            record.verificationId,
            hash,
            String(max),
            ...(reset
              ? [
                  this.tokenPrefix,
                  reset.hash,
                  JSON.stringify(reset.grant),
                  String(reset.grant.expiresAt),
                ]
              : []),
          ],
        },
      ),
    );
  }

  private get tokenPrefix() {
    return this.redis.verificationPrefix + 'reset:token:';
  }
  private grantKey(userId: number) {
    return this.redis.verificationPrefix + 'reset:current:' + userId;
  }

  async grant(hash: string) {
    return this.redis.run(async () => {
      const raw = await this.redis.client.get(this.tokenPrefix + hash);
      return raw ? (JSON.parse(raw) as ResetGrant) : null;
    });
  }

  // Optional expected hash ensures only the caller holding the current token wins.
  async revokeGrant(userId: number, expected?: string) {
    const removed = await this.redis.run(() =>
      this.redis.client.eval(
        `local hash=redis.call('GET',KEYS[1])
       if not hash or (ARGV[2] ~= '' and hash ~= ARGV[2]) then return 0 end
       redis.call('DEL',KEYS[1],ARGV[1]..hash)
       return 1`,
        {
          keys: [this.grantKey(userId)],
          arguments: [this.tokenPrefix, expected ?? ''],
        },
      ),
    );
    return removed === 1;
  }

  async remove(record: VerificationRecord) {
    await this.redis.run(() =>
      this.redis.client.eval(
        `local raw=redis.call('GET',KEYS[1])
     if raw and cjson.decode(raw).verificationId == ARGV[1] then
       return redis.call('DEL',KEYS[1],KEYS[2])
     end
     return 0`,
        {
          keys: [
            this.currentKey(record.subject ?? record.userId, record.purpose),
            this.requestKey(record.verificationId),
          ],
          arguments: [record.verificationId],
        },
      ),
    );
  }
}
