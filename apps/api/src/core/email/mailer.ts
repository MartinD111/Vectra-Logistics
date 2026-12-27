export type EmailProvider = 'resend' | 'postmark' | 'sendgrid' | 'webhook' | 'none';

export interface TransactionalEmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface SendEmailResult {
  delivered: boolean;
  provider: EmailProvider;
  status?: number;
  reason?: string;
}

export interface EmailEnv {
  NODE_ENV?: string;
  RESEND_API_KEY?: string;
  POSTMARK_SERVER_TOKEN?: string;
  SENDGRID_API_KEY?: string;
  EMAIL_WEBHOOK_URL?: string;
  EMAIL_WEBHOOK_BEARER?: string;
  EMAIL_FROM?: string;
  WORKSPACES_PUBLIC_URL?: string;
}

export interface SendTransactionalEmailDeps {
  env?: EmailEnv;
  fetch?: typeof fetch;
  /** Explicit opt-in when exercising configured env vars while NODE_ENV === 'test'. */
  allowInTest?: boolean;
}

const DEFAULT_EMAIL_FROM = 'Vectra <noreply@vectra.local>';
const DEFAULT_WORKSPACES_PUBLIC_URL = 'http://localhost:3001';
const REQUEST_TIMEOUT_MS = 10_000;

interface ProviderTarget {
  provider: Exclude<EmailProvider, 'none'>;
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

function cleanEnvValue(value: string | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

function getWorkspacesPublicUrl(env: EmailEnv): string {
  const configured = cleanEnvValue(env.WORKSPACES_PUBLIC_URL);
  return (configured || DEFAULT_WORKSPACES_PUBLIC_URL).replace(/\/+$/, '');
}

function getEmailFrom(env: EmailEnv): string {
  return cleanEnvValue(env.EMAIL_FROM) || DEFAULT_EMAIL_FROM;
}

function parseFromAddress(from: string): { email: string; name?: string } {
  const match = from.match(/^(.*?)\s*<([^<>]+)>$/);
  if (!match) {
    return { email: from.trim() };
  }
  const name = match[1].trim().replace(/^"|"$/g, '');
  const email = match[2].trim();
  return name ? { name, email } : { email };
}

function hasHeaderInjection(value: string): boolean {
  return /[\r\n]/.test(value);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveProviderTarget(
  env: EmailEnv,
  from: string,
  message: TransactionalEmailMessage,
): ProviderTarget | { provider: 'none' | 'webhook'; reason: string } {
  const resendKey = cleanEnvValue(env.RESEND_API_KEY);
  if (resendKey) {
    return {
      provider: 'resend',
      url: 'https://api.resend.com/emails',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: {
        from,
        to: [message.to],
        subject: message.subject,
        html: message.html,
        text: message.text,
      },
    };
  }

  const postmarkToken = cleanEnvValue(env.POSTMARK_SERVER_TOKEN);
  if (postmarkToken) {
    return {
      provider: 'postmark',
      url: 'https://api.postmarkapp.com/email',
      headers: {
        'X-Postmark-Server-Token': postmarkToken,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: {
        From: from,
        To: message.to,
        Subject: message.subject,
        HtmlBody: message.html,
        TextBody: message.text,
      },
    };
  }

  const sendgridKey = cleanEnvValue(env.SENDGRID_API_KEY);
  if (sendgridKey) {
    const content: Array<{ type: string; value: string }> = [];
    if (message.text) content.push({ type: 'text/plain', value: message.text });
    if (message.html) content.push({ type: 'text/html', value: message.html });
    return {
      provider: 'sendgrid',
      url: 'https://api.sendgrid.com/v3/mail/send',
      headers: {
        Authorization: `Bearer ${sendgridKey}`,
        'Content-Type': 'application/json',
      },
      body: {
        personalizations: [{ to: [{ email: message.to }] }],
        from: parseFromAddress(from),
        subject: message.subject,
        content,
      },
    };
  }

  const webhookUrl = cleanEnvValue(env.EMAIL_WEBHOOK_URL);
  if (webhookUrl) {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(webhookUrl);
    } catch {
      return { provider: 'webhook', reason: 'invalid_webhook_url' };
    }
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      return { provider: 'webhook', reason: 'invalid_webhook_url' };
    }
    const bearer = cleanEnvValue(env.EMAIL_WEBHOOK_BEARER);
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (bearer) {
      headers.Authorization = `Bearer ${bearer}`;
    }
    return {
      provider: 'webhook',
      url: parsedUrl.toString(),
      headers,
      body: {
        from,
        to: message.to,
        subject: message.subject,
        html: message.html,
        text: message.text,
      },
    };
  }

  return { provider: 'none', reason: 'unconfigured' };
}

export async function sendTransactionalEmail(
  message: TransactionalEmailMessage,
  deps?: SendTransactionalEmailDeps,
): Promise<SendEmailResult> {
  const env: EmailEnv = deps?.env ?? process.env;
  const nodeEnv = cleanEnvValue(env.NODE_ENV ?? process.env.NODE_ENV);
  const testModeBlocked = nodeEnv === 'test' && !deps?.env && !deps?.allowInTest;
  if (testModeBlocked) {
    return { delivered: false, provider: 'none', reason: 'unconfigured' };
  }

  const to = cleanEnvValue(message.to);
  const subject = cleanEnvValue(message.subject);
  if (!to || !subject || hasHeaderInjection(to) || hasHeaderInjection(subject)) {
    return { delivered: false, provider: 'none', reason: 'invalid_message' };
  }

  const normalizedMessage: TransactionalEmailMessage = {
    to,
    subject,
    html: message.html,
    text: message.text,
  };

  const from = getEmailFrom(env);
  if (hasHeaderInjection(from)) {
    return { delivered: false, provider: 'none', reason: 'invalid_sender' };
  }

  const target = resolveProviderTarget(env, from, normalizedMessage);
  if (!('url' in target)) {
    return { delivered: false, provider: target.provider, reason: target.reason };
  }

  const fetchImpl = deps?.fetch ?? globalThis.fetch;
  if (typeof fetchImpl !== 'function') {
    return { delivered: false, provider: target.provider, reason: 'fetch_unavailable' };
  }

  try {
    const response = await fetchImpl(target.url, {
      method: 'POST',
      headers: target.headers,
      body: JSON.stringify(target.body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    await response.body?.cancel?.().catch(() => undefined);

    if (!response.ok) {
      console.warn(`[Email] Delivery rejected by ${target.provider} (status=${response.status})`);
      return {
        delivered: false,
        provider: target.provider,
        status: response.status,
        reason: `http_${response.status}`,
      };
    }

    return {
      delivered: true,
      provider: target.provider,
      status: response.status,
    };
  } catch (err) {
    const errName = err instanceof Error ? err.name : 'Error';
    const isTimeout = errName === 'TimeoutError' || errName === 'AbortError';
    console.warn(`[Email] Delivery failed via ${target.provider} (${isTimeout ? 'timeout' : errName})`);
    return {
      delivered: false,
      provider: target.provider,
      reason: isTimeout ? 'timeout' : 'network_error',
    };
  }
}

export async function sendVerificationEmail(
  email: string,
  token: string,
  deps?: SendTransactionalEmailDeps,
): Promise<SendEmailResult> {
  const env: EmailEnv = deps?.env ?? process.env;
  const url = `${getWorkspacesPublicUrl(env)}/auth?verifyToken=${encodeURIComponent(token)}`;
  const safeUrl = escapeHtml(url);
  return mailer.sendTransactionalEmail(
    {
      to: email,
      subject: 'Verify your Vectra email address',
      html: `<p>Welcome to Vectra.</p><p>Confirm your email address by opening the link below:</p><p><a href="${safeUrl}">Verify email address</a></p><p>If you did not create this account, you can ignore this email.</p>`,
      text: `Welcome to Vectra.\n\nVerify your email address by opening this link:\n${url}\n\nIf you did not create this account, you can ignore this email.`,
    },
    deps,
  );
}

export async function sendPasswordResetEmail(
  email: string,
  token: string,
  deps?: SendTransactionalEmailDeps,
): Promise<SendEmailResult> {
  const env: EmailEnv = deps?.env ?? process.env;
  const url = `${getWorkspacesPublicUrl(env)}/auth?resetToken=${encodeURIComponent(token)}`;
  const safeUrl = escapeHtml(url);
  return mailer.sendTransactionalEmail(
    {
      to: email,
      subject: 'Reset your Vectra password',
      html: `<p>We received a request to reset your Vectra password.</p><p><a href="${safeUrl}">Reset password</a></p><p>This link expires in 30 minutes. If you did not request a reset, you can ignore this email.</p>`,
      text: `We received a request to reset your Vectra password.\n\nReset your password using this link (valid for 30 minutes):\n${url}\n\nIf you did not request a reset, you can ignore this email.`,
    },
    deps,
  );
}

export async function sendTeamInvitationEmail(
  email: string,
  token: string,
  deps?: SendTransactionalEmailDeps,
): Promise<SendEmailResult> {
  const env: EmailEnv = deps?.env ?? process.env;
  const url = `${getWorkspacesPublicUrl(env)}/invite/${encodeURIComponent(token)}`;
  const safeUrl = escapeHtml(url);
  return mailer.sendTransactionalEmail(
    {
      to: email,
      subject: 'You are invited to Vectra Workspaces',
      html: `<p>You have been invited to join Vectra Workspaces.</p><p><a href="${safeUrl}">Accept invitation</a></p><p>This invitation expires in 7 days.</p>`,
      text: `You have been invited to join Vectra Workspaces.\n\nAccept your invitation using this link (valid for 7 days):\n${url}`,
    },
    deps,
  );
}

export const mailer = {
  sendTransactionalEmail,
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendTeamInvitationEmail,
};
