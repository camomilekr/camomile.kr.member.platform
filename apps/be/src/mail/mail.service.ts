import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

@Injectable()
export class MailService {
  constructor(private readonly config: ConfigService) {}

  async send(message: MailMessage): Promise<{ messageId: string }> {
    const apiKey = this.config.get<string>('BREVO_API_KEY');
    const email = this.config.get<string>('MAIL_FROM_EMAIL');
    const name = this.config.get<string>('MAIL_FROM_NAME');
    if (!apiKey || !email || !name)
      throw new ServiceUnavailableException(
        '이메일 발송이 설정되지 않았습니다.',
      );

    try {
      const response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          'api-key': apiKey,
        },
        body: JSON.stringify({
          sender: { email, name },
          to: [{ email: message.to }],
          subject: message.subject,
          textContent: message.text,
          ...(message.html !== undefined ? { htmlContent: message.html } : {}),
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (response.status !== 201) {
        await response.body?.cancel();
        throw new Error('Mail provider rejected the request');
      }
      const result: unknown = await response.json();
      if (
        typeof result !== 'object' ||
        result === null ||
        !('messageId' in result) ||
        typeof result.messageId !== 'string' ||
        result.messageId.length === 0
      )
        throw new Error('Invalid mail provider response');
      return { messageId: result.messageId };
    } catch {
      throw new ServiceUnavailableException(
        '이메일을 발송하지 못했습니다. 잠시 후 다시 시도해 주세요.',
      );
    }
  }
}
