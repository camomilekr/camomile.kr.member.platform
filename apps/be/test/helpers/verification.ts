import { VerificationService } from '../../src/verification/verification.service';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { MailMessage } from '../../src/mail/mail.service';
import type {
  VerificationRecord,
  ResetGrant,
} from '../../src/verification/verification.types';

export function testMailbox() {
  const codes = new Map<string, string>();
  const notices: MailMessage[] = [];
  const mail = {
    async send(message: MailMessage) {
      const { to, text } = message;
      if (message.subject.includes('변경 완료')) {
        notices.push(message);
        return { messageId: 'notice' };
      }
      const code = text.match(/\b[0-9]{6}\b/)?.[0];
      if (!code) throw new Error('Missing activation code');
      codes.set(to, code);
      return { messageId: 'test' };
    },
  };
  async function registerAndActivate(
    app: INestApplication,
    headers: Record<string, string>,
    body: { loginId: string },
    expected = 200,
  ): Promise<request.Response> {
    const result = await request(app.getHttpServer())
      .post('/api/auth/register')
      .set(headers)
      .send(body)
      .expect(200);
    expect(result.headers['set-cookie']).toBeUndefined();
    expect(result.body.data).not.toHaveProperty('accessToken');
    return request(app.getHttpServer())
      .post('/api/auth/activate')
      .set(headers)
      .send({
        verificationId: result.body.data.verificationId,
        code: codes.get(body.loginId),
      })
      .expect(expected);
  }
  async function changePassword(
    app: INestApplication,
    headers: Record<string, string>,
    loginId: string,
    newPassword: string,
    expected = 200,
  ) {
    const post = (path: string, data: object) =>
      request(app.getHttpServer())
        .post('/api/auth/password/' + path)
        .set(headers)
        .send(data);
    const { body } = await post('forgot', { loginId }).expect(200);
    await app.get(VerificationService).waitForDelivery();
    const verified = await post('verify', {
      verificationId: body.data.verificationId,
      code: codes.get(loginId),
    }).expect(200);
    await post('reset', {
      resetToken: verified.body.data.resetToken,
      newPassword,
    }).expect(expected);
  }
  return { mail, codes, notices, registerAndActivate, changePassword };
}

// 전용 Redis 없이 실행하는 테스트에서만 사용합니다.
export function verificationStub() {
  const records = new Map<number | string, VerificationRecord>();
  const grants = new Map<string, ResetGrant>();
  const current = async (userId: number | string) =>
    records.get(userId) ?? null;
  return {
    records,
    grants,
    async grant(hash: string) {
      return grants.get(hash) ?? null;
    },
    async revokeGrant(userId: number, expected?: string) {
      for (const [hash, grant] of grants)
        if (grant.userId === userId && (!expected || hash === expected))
          return grants.delete(hash);
      return false;
    },
    current,
    async find(id: string) {
      return [...records.values()].find((r) => r.verificationId === id) ?? null;
    },
    async replace(next: VerificationRecord, previousId?: string) {
      if (
        records.get(next.subject ?? next.userId)?.verificationId !== previousId
      )
        return false;
      records.set(next.subject ?? next.userId, next);
      return true;
    },
    async consume(
      record: VerificationRecord,
      hash: string,
      max: number,
      reset?: { hash: string; grant: ResetGrant },
    ) {
      const live = records.get(record.subject ?? record.userId);
      if (
        !live ||
        live.verificationId !== record.verificationId ||
        live.attempts >= max
      )
        return 'invalid';
      if (live.userId === 0 || live.codeHash !== hash)
        return ++live.attempts >= max ? 'last_mismatch' : 'mismatch';
      records.delete(record.subject ?? record.userId);
      if (reset) {
        for (const [key, grant] of grants)
          if (grant.userId === record.userId) grants.delete(key);
        grants.set(reset.hash, reset.grant);
      }
      return 'consumed';
    },
    async remove(record: VerificationRecord) {
      if (
        records.get(record.subject ?? record.userId)?.verificationId ===
        record.verificationId
      )
        records.delete(record.subject ?? record.userId);
    },
  };
}
