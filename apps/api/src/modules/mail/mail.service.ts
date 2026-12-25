import { Injectable, Logger } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { env } from '../../common/env';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transport: Transporter | null = env.smtpHost
    ? createTransport({
        host: env.smtpHost,
        port: env.smtpPort,
        secure: env.smtpPort === 465,
        auth: env.smtpUser ? { user: env.smtpUser, pass: env.smtpPassword } : undefined,
      })
    : null;

  get configured(): boolean {
    return this.transport !== null;
  }

  /** Never throws: a mail server outage must not fail the request that triggered the mail. */
  async send(to: string, subject: string, text: string): Promise<void> {
    if (!this.transport) return;
    try {
      await this.transport.sendMail({ from: env.smtpFrom, to, subject, text });
    } catch (error) {
      this.logger.error(`Could not send "${subject}": ${String(error)}`);
    }
  }
}
