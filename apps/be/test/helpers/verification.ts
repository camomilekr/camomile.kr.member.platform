import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { MailMessage } from '../../src/mail/mail.service';
import type { VerificationRecord } from '../../src/verification/verification.types';

export function testMailbox() {
  const codes = new Map<string, string>();
  const mail = {
    async send({ to, text }: MailMessage) {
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
  return { mail, codes, registerAndActivate };
}

// Only used by tests without a dedicated Redis server.
export function verificationStub() {
  const records = new Map<number, VerificationRecord>();
  const current = async (userId: number) => records.get(userId) ?? null;
  return {
    records,
    current,
    async find(id: string) {
      return [...records.values()].find((r) => r.verificationId === id) ?? null;
    },
    async replace(next: VerificationRecord, previousId?: string) {
      if (records.get(next.userId)?.verificationId !== previousId) return false;
      records.set(next.userId, next);
      return true;
    },
    async consume(record: VerificationRecord, hash: string, max: number) {
      const live = records.get(record.userId);
      if (
        !live ||
        live.verificationId !== record.verificationId ||
        live.attempts >= max
      )
        return 'invalid';
      if (live.codeHash !== hash)
        return ++live.attempts >= max ? 'last_mismatch' : 'mismatch';
      records.delete(record.userId);
      return 'consumed';
    },
    async remove(record: VerificationRecord) {
      if (records.get(record.userId)?.verificationId === record.verificationId)
        records.delete(record.userId);
    },
  };
}
