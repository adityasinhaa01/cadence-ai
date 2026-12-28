import nodemailer, { Transporter } from 'nodemailer';
import type { EmailTemplate } from './emailTemplates.js';
import { consumeDailyEmailBudget } from './rateLimit.js';

export interface EmailSendRequest {
  to: string;
  template: EmailTemplate;
  purpose: 'verify_signup' | 'verify_email' | 'reset_password' | 'password_changed' | 'change_email';
}

export interface EmailSendResult {
  ok: boolean;
  provider: string;
  messageId?: string;
  errorCode?:
    | 'MAILER_NOT_CONFIGURED'
    | 'QUOTA_EXCEEDED'
    | 'SMTP_AUTH_FAILED'
    | 'SMTP_TIMEOUT'
    | 'SMTP_DELIVERY_FAILED';
  errorMessage?: string;
}

export interface MailerProvider {
  readonly name: string;
  isConfigured(): boolean;
  send(request: EmailSendRequest): Promise<EmailSendResult>;
}

const PERMANENT_SMTP_CODES = new Set([534, 535, 550, 551, 552, 553, 554]);

class SmtpMailerProvider implements MailerProvider {
  readonly name = 'smtp';
  private transporter: Transporter | null = null;

  private getConfig() {
    const host = (process.env.SMTP_HOST || '').trim();
    const port = Number(process.env.SMTP_PORT || 465);
    const user = (process.env.SMTP_USER || '').trim();
    const pass = (process.env.SMTP_PASS || '').trim();
    const from = (process.env.EMAIL_FROM || (user ? `Cadence <${user}>` : '')).trim();
    return { host, port, user, pass, from };
  }

  isConfigured(): boolean {
    const { host, port, user, pass, from } = this.getConfig();
    return Boolean(host && Number.isFinite(port) && port > 0 && user && pass && from);
  }

  private getTransporter(): Transporter {
    if (this.transporter) return this.transporter;
    const { host, port, user, pass } = this.getConfig();
    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
      tls: {
        minVersion: 'TLSv1.2',
        rejectUnauthorized: true,
      },
    });
    return this.transporter;
  }

  async verifyConnection(): Promise<{ ok: boolean; error?: string }> {
    if (!this.isConfigured()) {
      return { ok: false, error: 'SMTP environment variables are incomplete.' };
    }
    try {
      await this.getTransporter().verify();
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'SMTP verification failed';
      return { ok: false, error: msg };
    }
  }

  async send(request: EmailSendRequest): Promise<EmailSendResult> {
    if (!this.isConfigured()) {
      return {
        ok: false,
        provider: this.name,
        errorCode: 'MAILER_NOT_CONFIGURED',
        errorMessage: 'Email delivery service is not configured.',
      };
    }

    const { from } = this.getConfig();
    const transporter = this.getTransporter();
    const maxAttempts = 2;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const info = await transporter.sendMail({
          from,
          to: request.to,
          subject: request.template.subject,
          text: request.template.text,
          html: request.template.html,
        });
        return {
          ok: true,
          provider: this.name,
          messageId: info.messageId,
        };
      } catch (err) {
        const anyErr = err as { responseCode?: number; code?: string; message?: string };
        const responseCode = typeof anyErr?.responseCode === 'number' ? anyErr.responseCode : 0;
        const errCode = String(anyErr?.code || '');

        if (responseCode === 535 || responseCode === 534 || errCode === 'EAUTH') {
          return {
            ok: false,
            provider: this.name,
            errorCode: 'SMTP_AUTH_FAILED',
            errorMessage: 'Email service authentication failed.',
          };
        }

        if (responseCode === 550 && /quota|limit/i.test(String(anyErr?.message || ''))) {
          return {
            ok: false,
            provider: this.name,
            errorCode: 'QUOTA_EXCEEDED',
            errorMessage: 'Daily email sending limit reached. Please try again later.',
          };
        }

        const isPermanent = PERMANENT_SMTP_CODES.has(responseCode);
        const isTimeout = errCode === 'ETIMEDOUT' || errCode === 'ESOCKET';
        if (isPermanent || attempt === maxAttempts) {
          return {
            ok: false,
            provider: this.name,
            errorCode: isTimeout ? 'SMTP_TIMEOUT' : 'SMTP_DELIVERY_FAILED',
            errorMessage: 'Unable to send email right now. Please try again shortly.',
          };
        }

        await new Promise((r) => setTimeout(r, 400 * attempt));
      }
    }

    return {
      ok: false,
      provider: this.name,
      errorCode: 'SMTP_DELIVERY_FAILED',
      errorMessage: 'Unable to send email right now. Please try again shortly.',
    };
  }
}

const defaultSmtpProvider = new SmtpMailerProvider();
let overrideProvider: MailerProvider | null = null;

export function setMailerProviderForTests(provider: MailerProvider | null): void {
  overrideProvider = provider;
}

export function getActiveMailerProvider(): MailerProvider {
  if (overrideProvider) return overrideProvider;
  const providerName = (process.env.EMAIL_PROVIDER || 'smtp').trim().toLowerCase();
  if (providerName === 'smtp') {
    return defaultSmtpProvider;
  }
  // Future providers (e.g., 'brevo', 'resend') plug in here cleanly.
  return defaultSmtpProvider;
}

export function isMailerConfigured(): boolean {
  return getActiveMailerProvider().isConfigured();
}

export async function verifyMailerConnection(): Promise<{ ok: boolean; error?: string }> {
  const provider = getActiveMailerProvider();
  if (provider === defaultSmtpProvider) {
    return defaultSmtpProvider.verifyConnection();
  }
  return { ok: provider.isConfigured() };
}

/**
 * Provider-independent send entry point. Enforces the persistent global daily
 * sending budget and never logs credentials or OTP contents.
 */
export async function sendEmail(request: EmailSendRequest): Promise<EmailSendResult> {
  const provider = getActiveMailerProvider();
  if (!provider.isConfigured()) {
    return {
      ok: false,
      provider: provider.name,
      errorCode: 'MAILER_NOT_CONFIGURED',
      errorMessage: 'Email delivery service is not configured.',
    };
  }

  const budget = await consumeDailyEmailBudget();
  if (!budget.allowed) {
    return {
      ok: false,
      provider: provider.name,
      errorCode: 'QUOTA_EXCEEDED',
      errorMessage: 'Daily email sending budget reached. Please try again tomorrow.',
    };
  }

  return provider.send(request);
}
