import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomInt, randomUUID } from 'node:crypto';
import { DomainException } from '../common/api-response.filter';
import type { verificationPolicy } from '../config/verification-policy';
import { MailService } from '../mail/mail.service';
import {
  RateLimitException,
  RateLimitService,
} from '../session/rate-limit.service';
import { UserStatus, type User } from '../user/user.entity';
import { UserRepository } from '../user/user.repository';
import { VerificationRepository } from './verification.repository';
import { activationMail } from './verification.templates';
import {
  VerificationPurpose,
  type VerificationRecord,
} from './verification.types';

const purpose = VerificationPurpose.ACCOUNT_ACTIVATION;
function expired(): never {
  throw new DomainException(
    'VERIFICATION_EXPIRED',
    '인증 절차를 다시 시작해 주세요.',
  );
}
function metadata({
  verificationId,
  expiresAt,
  resendAvailableAt,
}: VerificationRecord) {
  return {
    verificationId,
    expiresAt: new Date(expiresAt),
    resendAvailableAt: new Date(resendAvailableAt),
  };
}

@Injectable()
export class VerificationService {
  private readonly secret: string;
  private readonly policy: ReturnType<typeof verificationPolicy>;
  constructor(
    config: ConfigService,
    private readonly records: VerificationRepository,
    private readonly mail: MailService,
    private readonly users: UserRepository,
    private readonly rates: RateLimitService,
  ) {
    this.secret = config.getOrThrow<string>('VERIFICATION_SECRET');
    this.policy = config.getOrThrow('verificationPolicy');
  }
  private digest(...fields: (string | number)[]) {
    return createHmac('sha256', this.secret)
      .update(JSON.stringify(fields))
      .digest('hex');
  }
  private binding(user: User) {
    return this.digest(
      'credentials',
      purpose,
      user.userId,
      user.loginId,
      user.password,
    );
  }
  assertActivation(
    user: User | null,
    record: VerificationRecord,
  ): asserts user is User {
    if (
      !user ||
      user.userId !== record.userId ||
      user.status !== UserStatus.CREATED ||
      record.purpose !== purpose ||
      record.credentialBinding !== this.binding(user)
    )
      expired();
  }

  async begin(user: User) {
    const current = await this.records.current(user.userId, purpose);
    const reuse =
      current &&
      current.expiresAt > Date.now() &&
      current.attempts < this.policy.attempts &&
      current.credentialBinding === this.binding(user);
    return {
      result: 'EMAIL_VERIFICATION_REQUIRED' as const,
      status: UserStatus.CREATED,
      ...(reuse ? metadata(current) : await this.send(user, current)),
    };
  }

  private async lookup(id: string) {
    const record = await this.records.find(id);
    if (
      !record ||
      record.purpose !== purpose ||
      record.expiresAt <= Date.now() ||
      record.attempts >= this.policy.attempts
    )
      expired();
    return record;
  }
  async resend(id: string) {
    const record = await this.lookup(id);
    const user = await this.users.findById(record.userId);
    this.assertActivation(user, record);
    return this.send(user, record);
  }
  private async send(user: User, current: VerificationRecord | null) {
    const now = Date.now();
    if (current && current.resendAvailableAt > now)
      throw new RateLimitException(
        Math.ceil((current.resendAvailableAt - now) / 1000),
      );
    await this.rates.consume('VERIFICATION_SEND', purpose + ':' + user.loginId);
    const verificationId = randomUUID();
    let code: string;
    do {
      code = String(randomInt(1000000)).padStart(6, '0');
    } while (
      current &&
      this.digest(purpose, user.userId, current.verificationId, code) ===
        current.codeHash
    );
    const next: VerificationRecord = {
      verificationId,
      purpose,
      userId: user.userId,
      credentialBinding: this.binding(user),
      codeHash: this.digest(purpose, user.userId, verificationId, code),
      attempts: 0,
      createdAt: now,
      expiresAt: now + this.policy.ttl * 1000,
      resendAvailableAt: now + this.policy.resend * 1000,
    };
    if (!(await this.records.replace(next, current?.verificationId))) expired();
    try {
      await this.mail.send(activationMail(user.loginId, code, this.policy.ttl));
    } catch (error) {
      await this.records.remove(next);
      throw error;
    }
    return metadata(next);
  }

  async consumeActivation(id: string, code: string) {
    const record = await this.lookup(id);
    const release = await this.rates.reserveVerification(
      purpose + ':' + record.userId,
    );
    let mismatch = false;
    try {
      const hash = this.digest(purpose, record.userId, id, code);
      const result = await this.records.consume(
        record,
        hash,
        this.policy.attempts,
      );
      // The last wrong code expires this request but still counts across resends.
      mismatch = result === 'mismatch' || result === 'last_mismatch';
      if (result === 'mismatch')
        throw new DomainException(
          'INVALID_VERIFICATION_CODE',
          '인증번호가 올바르지 않습니다.',
        );
      if (result !== 'consumed') expired();
      return record;
    } finally {
      if (!mismatch) await release();
    }
  }
  async invalidate(userId: number) {
    const record = await this.records.current(userId, purpose);
    if (record) await this.records.remove(record);
  }
}
