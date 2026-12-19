import { auth } from './firebase';
import type { BrevoBrandingOptions, SendEmailResult, TransactionalEmailPayload } from './email';
import type { BrevoKeyFormat } from './env';

export interface ServerEmailStatus {
  configured: boolean;
  keyFormat: BrevoKeyFormat;
  senderConfigured: boolean;
  senderEmailMasked: string;
  senderName: string;
  deliveryMode: 'server';
  authActionMode: 'smtp_relay_required';
}

export interface ServerEmailRequestOptions extends BrevoBrandingOptions {
  enabled?: boolean;
  senderEmail?: string;
  senderName?: string;
}

async function getBearerHeader(): Promise<Record<string, string>> {
  const token = await auth.currentUser?.getIdToken().catch(() => '');
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function fetchServerEmailStatus(): Promise<ServerEmailStatus> {
  try {
    const res = await fetch('/api/email/status', {
      method: 'GET',
      headers: { accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as ServerEmailStatus;
  } catch {
    return {
      configured: false,
      keyFormat: 'missing',
      senderConfigured: false,
      senderEmailMasked: '',
      senderName: 'RODROW',
      deliveryMode: 'server',
      authActionMode: 'smtp_relay_required',
    };
  }
}

export async function sendEmailViaServer(
  endpoint: '/api/email/send' | '/api/orders/notify' | '/api/auth/send-welcome' | '/api/auth/send-security-notice',
  options: ServerEmailRequestOptions | undefined,
  payload: TransactionalEmailPayload,
): Promise<SendEmailResult> {
  if (options?.enabled === false) {
    return { sent: false, skipped: true, reason: 'Transactional email is disabled in Store Settings' };
  }

  try {
    const authHeader = await getBearerHeader();
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        ...authHeader,
      },
      body: JSON.stringify({
        payload,
        branding: {
          siteUrl: options?.siteUrl || (typeof window !== 'undefined' ? window.location.origin : 'https://rodrow.com'),
          supportPhone: options?.supportPhone,
          supportEmail: options?.supportEmail,
          supportAddress: options?.supportAddress,
        },
        senderOverride: {
          email: options?.senderEmail,
          name: options?.senderName,
        },
      }),
    });

    const data = (await res.json().catch(() => ({}))) as Partial<SendEmailResult> & { error?: string };
    if (!res.ok) {
      return {
        sent: false,
        skipped: Boolean(data.skipped),
        reason: data.reason || data.error || `Server email request failed (HTTP ${res.status})`,
      };
    }

    return {
      sent: Boolean(data.sent),
      skipped: data.skipped,
      reason: data.reason,
    };
  } catch (error) {
    return {
      sent: false,
      skipped: false,
      reason: error instanceof Error ? error.message : 'Unable to reach server email service',
    };
  }
}

export async function sendAdminEmailViaServer(
  options: ServerEmailRequestOptions | undefined,
  payload: TransactionalEmailPayload,
): Promise<SendEmailResult> {
  return sendEmailViaServer('/api/email/send', options, payload);
}

export async function sendOrderEmailViaServer(
  options: ServerEmailRequestOptions | undefined,
  payload: TransactionalEmailPayload,
): Promise<SendEmailResult> {
  return sendEmailViaServer('/api/orders/notify', options, payload);
}

export async function sendWelcomeEmailViaServer(
  options: ServerEmailRequestOptions | undefined,
  payload: TransactionalEmailPayload,
): Promise<SendEmailResult> {
  return sendEmailViaServer('/api/auth/send-welcome', options, payload);
}

export async function sendSecurityNoticeViaServer(
  options: ServerEmailRequestOptions | undefined,
  payload: TransactionalEmailPayload,
): Promise<SendEmailResult> {
  return sendEmailViaServer('/api/auth/send-security-notice', options, payload);
}
