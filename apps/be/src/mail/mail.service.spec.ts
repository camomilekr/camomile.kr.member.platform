import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { MailModule } from './mail.module';
import { MailService } from './mail.service';

describe('MailService', () => {
  let service: MailService;
  let fetchMock: jest.SpyInstance;
  const message = {
    to: 'recipient@example.com',
    subject: '이메일 인증',
    text: '인증번호는 123456입니다.',
  };

  beforeEach(() => {
    service = new MailService(
      new ConfigService({
        BREVO_API_KEY: 'test-api-key',
        MAIL_FROM_EMAIL: 'sender@example.com',
        MAIL_FROM_NAME: '회원 서비스',
      }),
    );
    fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ messageId: '<test-message>' }), {
        status: 201,
      }),
    );
  });

  afterEach(() => jest.restoreAllMocks());

  it('exports an injectable MailService without requiring credentials at startup', async () => {
    const module = await Test.createTestingModule({
      imports: [MailModule],
    }).compile();
    expect(module.get(MailService)).toBeInstanceOf(MailService);
    await module.close();
  });

  it('sends a text email through Brevo and returns its message identifier', async () => {
    await expect(service.send(message)).resolves.toEqual({
      messageId: '<test-message>',
    });
    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(options.method).toBe('POST');
    expect(options.headers).toMatchObject({ 'api-key': 'test-api-key' });
    expect(options.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(options.body as string)).toEqual({
      sender: { email: 'sender@example.com', name: '회원 서비스' },
      to: [{ email: message.to }],
      subject: message.subject,
      textContent: message.text,
    });
  });

  it('supports HTML alongside the plain text alternative', async () => {
    await service.send({ ...message, html: '<p>123456</p>' });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).htmlContent).toBe(
      '<p>123456</p>',
    );
  });

  it('refuses to send if credentials are absent', async () => {
    const config = new ConfigService();
    jest.spyOn(config, 'get').mockReturnValue(undefined);
    const unconfigured = new MailService(config);
    await expect(unconfigured.send(message)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([400, 401, 429, 500])(
    'handles provider HTTP %s without leaking its body or retrying',
    async (status) => {
      fetchMock.mockResolvedValue(
        new Response('sensitive provider detail', { status }),
      );
      await expect(service.send(message)).rejects.toThrow(
        '이메일을 발송하지 못했습니다. 잠시 후 다시 시도해 주세요.',
      );
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    new Error('network error with sensitive details'),
    new DOMException('Request timed out', 'TimeoutError'),
  ])('handles transport failures', async (error) => {
    fetchMock.mockRejectedValue(error);
    await expect(service.send(message)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it.each(['invalid json', '{}', '{"messageId":42}', '{"messageId":""}'])(
    'rejects malformed provider response %s',
    async (response) => {
      fetchMock.mockResolvedValue(new Response(response, { status: 201 }));
      await expect(service.send(message)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    },
  );
});
