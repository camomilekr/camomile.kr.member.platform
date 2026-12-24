import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createHmac,
  randomInt,
  randomUUID,
  randomBytes,
  createHash,
} from 'node:crypto';
import { DomainException } from '../common/api-response.filter';
import type { verificationPolicy } from '../config/verification-policy';
import { MailService, type MailMessage } from '../mail/mail.service';
import {
  RateLimitException,
  RateLimitService,
} from '../session/rate-limit.service';
import { UserStatus, type User } from '../user/user.entity';
import { UserRepository } from '../user/user.repository';
import { VerificationRepository } from './verification.repository';
import {
  activationMail,
  recoveryMail,
  changedMail,
} from './verification.templates';
import {
  VerificationPurpose,
  type VerificationRecord,
  type ResetGrant,
} from './verification.types';

const activation = VerificationPurpose.ACCOUNT_ACTIVATION;
const recovery = VerificationPurpose.PASSWORD_RESET;
function invalidToken(): never {
  throw new DomainException(
    'INVALID_RESET_TOKEN',
    '비밀번호 재설정 권한이 유효하지 않습니다.',
  );
}
function tokenHash(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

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
export class VerificationService implements OnApplicationShutdown {
  private readonly deliveries = new Set<Promise<void>>();

  private deliver(message: MailMessage) {
    const task = new Promise<void>((resolve) => setImmediate(resolve))
      .then(() => this.mail.send(message))
      .then(() => undefined)
      .catch(() => {
        Logger.error(
          'Password email delivery failed',
          VerificationService.name,
        );
      })
      .finally(() => this.deliveries.delete(task));
    this.deliveries.add(task);
  }
  async waitForDelivery() {
    await Promise.all(this.deliveries);
  }
  onApplicationShutdown() {
    return this.waitForDelivery();
  }
  passwordChanged(loginId: string, at: Date) {
    this.deliver(changedMail(loginId, at));
  }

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
  private binding(user: User, purpose = activation) {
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
      record.purpose !== activation ||
      record.credentialBinding !== this.binding(user)
    )
      expired();
  }

  async begin(user: User) {
    const current = await this.records.current(user.userId, activation);
    const reuse =
      current &&
      current.expiresAt > Date.now() &&
      current.attempts < this.policy.attempts &&
      current.credentialBinding === this.binding(user);
    return {
      result: 'EMAIL_VERIFICATION_REQUIRED' as const,
      status: UserStatus.CREATED,
      ...(reuse
        ? metadata(current)
        : await this.send(user, current, activation)),
    };
  }

  private async lookup(id: string, purpose?: VerificationPurpose) {
    const record = await this.records.find(id);
    if (
      !record ||
      (purpose !== undefined && record.purpose !== purpose) ||
      record.expiresAt <= Date.now() ||
      record.attempts >= this.policy.attempts
    )
      expired();
    return record;
  }
  private subject(loginId: string) {
    return this.digest('reset-address', loginId);
  }
  async forgot(loginId: string) {
    const subject = this.subject(loginId);
    const user = await this.users.findForRecovery(loginId);
    const current = await this.records.current(subject, recovery);
    // 메일을 보낼 수 없는 주소에도 같은 유효기간·재발송 대기·횟수 제한을 적용해 가입 여부를 숨깁니다.
    return this.send(
      user?.status === UserStatus.PAUSED ? null : user,
      current,
      recovery,
      subject,
    );
  }
  async resend(id: string) {
    const record = await this.lookup(id);
    const user = await this.users.findById(record.userId);
    if (record.purpose === activation) {
      this.assertActivation(user, record);
      return this.send(user, record, activation);
    }
    if (record.purpose !== recovery || !record.subject) expired();
    if (record.userId !== 0 && !this.matchesReset(user, record)) expired();
    return this.send(
      record.userId === 0 ? null : user,
      record,
      recovery,
      record.subject,
    );
  }

  private async send(
    user: User | null,
    current: VerificationRecord | null,
    purpose: VerificationPurpose,
    subject?: string,
  ) {
    const userId = user?.userId ?? 0;
    const now = Date.now();
    if (current && current.resendAvailableAt > now)
      throw new RateLimitException(
        Math.ceil((current.resendAvailableAt - now) / 1000),
      );
    await this.rates.consume(
      'VERIFICATION_SEND',
      purpose + ':' + (subject ?? user?.loginId),
    );
    const verificationId = randomUUID();
    let code: string;
    do {
      code = String(randomInt(1000000)).padStart(6, '0');
    } while (
      current &&
      this.digest(purpose, userId, current.verificationId, code) ===
        current.codeHash
    );
    const next: VerificationRecord = {
      verificationId,
      purpose,
      userId,
      subject,
      credentialBinding: user
        ? this.binding(user, purpose)
        : this.digest('ineligible', verificationId),
      codeHash: this.digest(purpose, userId, verificationId, code),
      attempts: 0,
      createdAt: now,
      expiresAt: now + this.policy.ttl * 1000,
      resendAvailableAt: now + this.policy.resend * 1000,
    };
    if (!(await this.records.replace(next, current?.verificationId))) expired();
    if (purpose === recovery) {
      if (user) this.deliver(recoveryMail(user.loginId, code, this.policy.ttl));
      return metadata(next);
    }
    if (!user) expired();
    try {
      await this.mail.send(activationMail(user.loginId, code, this.policy.ttl));
    } catch (error) {
      await this.records.remove(next);
      throw error;
    }
    return metadata(next);
  }

  async consumeActivation(id: string, code: string) {
    const record = await this.lookup(id, activation);
    return this.consume(record, code);
  }

  private async consume(
    record: VerificationRecord,
    code: string,
    reset?: { hash: string; grant: ResetGrant },
  ) {
    const { purpose, verificationId: id } = record;
    const release = await this.rates.reserveVerification(
      purpose + ':' + (record.subject ?? record.userId),
    );
    let mismatch = false;
    try {
      const hash = this.digest(purpose, record.userId, id, code);
      const result = await this.records.consume(
        record,
        hash,
        this.policy.attempts,
        reset,
      );
      // 마지막 허용 횟수에도 번호가 틀리면 요청을 만료시킵니다. 재발송하더라도 누적 실패 횟수는 유지합니다.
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
  private matchesReset(
    user: User | null,
    proof: VerificationRecord | ResetGrant,
  ) {
    return (
      user !== null &&
      user.userId === proof.userId &&
      user.status !== UserStatus.PAUSED &&
      proof.purpose === recovery &&
      proof.credentialBinding === this.binding(user, recovery)
    );
  }

  async verifyPassword(id: string, code: string) {
    const record = await this.lookup(id, recovery);
    const user = await this.users.findById(record.userId);
    if (record.userId !== 0 && !this.matchesReset(user, record)) expired();
    const resetToken = randomBytes(32).toString('base64url');
    const expiresAt = Date.now() + this.policy.resetTtl * 1000;
    const grant: ResetGrant = {
      purpose: VerificationPurpose.PASSWORD_RESET,
      userId: record.userId,
      credentialBinding: record.credentialBinding,
      expiresAt,
    };
    await this.consume(record, code, { hash: tokenHash(resetToken), grant });
    if (!user) expired();
    return { resetToken, expiresAt: new Date(expiresAt) };
  }

  assertReset(user: User | null, grant: ResetGrant): asserts user is User {
    if (grant.expiresAt <= Date.now() || !this.matchesReset(user, grant))
      invalidToken();
  }

  async consumeReset(token: string) {
    const hash = tokenHash(token);
    const grant = await this.records.grant(hash);
    if (!grant) invalidToken();
    this.assertReset(await this.users.findById(grant.userId), grant);
    await this.rates.consume('PASSWORD', grant.userId);
    if (!(await this.records.revokeGrant(grant.userId, hash))) invalidToken();
    return grant;
  }

  async invalidate(userId: number, loginId: string) {
    const [signup, reset] = await Promise.all([
      this.records.current(userId, activation),
      this.records.current(this.subject(loginId), recovery),
    ]);
    await Promise.all([
      signup && this.records.remove(signup),
      // 같은 이메일로 재가입한 새 회원의 인증 요청은 이전 계정 정리로 지우지 않습니다.
      reset?.userId === userId && this.records.remove(reset),
    ]);
    // 인증번호를 먼저 지우고 재설정 권한을 지웁니다. 진행 중인 인증이 권한을 다시 만드는 일을 막기 위한 순서입니다.
    await this.records.revokeGrant(userId);
  }
}
