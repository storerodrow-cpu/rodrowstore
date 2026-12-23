import { auth } from './firebase';
import type { BrevoBrandingOptions, SendEmailResult, TransactionalEmailPayload } from './email';
import type { BrevoKeyFormat } from './env';

export interface BrevoLiveStatus {
  checkedAt: string;
  ok: boolean;
  httpStatus: number;
  code: string;
  message: string;
  outboundIp: string;
  senderConfigured: boolean;
  senderVerified: boolean | null;
  senderActive?: boolean | null;
  freeWebmailSender?: boolean;
}

export interface BrevoVerifyResult extends BrevoLiveStatus {
  keyFormat?: BrevoKeyFormat;
  activeSenderSource?: 'settings_override' | 'env';
  activeSenderMasked?: string;
  verifiedSenders?: Array<{ email: string; name: string; active: boolean }>;
  creditsRemaining?: number | null;
  error?: string;
}

export interface ServerEmailStatus {
  apiReachable: boolean;
  hasApiKey: boolean;
  configured: boolean;
  keyFormat: BrevoKeyFormat;
  senderConfigured: boolean;
  senderEmailMasked: string;
  senderName: string;
  deliveryMode: 'server';
  authActionMode: 'smtp_relay_required';
  httpStatus?: number;
  serverError?: string;
  live?: BrevoLiveStatus;
}

export interface ServerEmailRequestOptions extends BrevoBrandingOptions {
  enabled?: boolean;
  senderEmail?: string;
  senderName?: string;
  idToken?: string;
}

async function getBearerHeader(idTokenOverride?: string): Promise<Record<string, string>> {
  const token = idTokenOverride || (await auth.currentUser?.getIdToken().catch(() => ''));
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function fetchServerEmailStatus(checkLive = false): Promise<ServerEmailStatus> {
  try {
    const res = await fetch(checkLive ? '/api/email/status?live=true' : '/api/email/status', {
      method: 'GET',
      headers: { accept: 'application/json' },
    });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!res.ok || !contentType.includes('application/json')) {
      let serverError: string | undefined;
      if (contentType.includes('application/json')) {
        const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
        if (errBody?.error) serverError = errBody.error;
      }
      return {
        apiReachable: false,
        hasApiKey: false,
        configured: false,
        keyFormat: 'missing',
        senderConfigured: false,
        senderEmailMasked: '',
        senderName: 'RODROW',
        deliveryMode: 'server',
        authActionMode: 'smtp_relay_required',
        httpStatus: res.status,
        ...(serverError ? { serverError } : {}),
      };
    }
    const data = (await res.json()) as Partial<ServerEmailStatus>;
    if (data.deliveryMode !== 'server') {
      return {
        apiReachable: false,
        hasApiKey: false,
        configured: false,
        keyFormat: 'missing',
        senderConfigured: false,
        senderEmailMasked: '',
        senderName: 'RODROW',
        deliveryMode: 'server',
        authActionMode: 'smtp_relay_required',
        httpStatus: res.status,
      };
    }
    const keyFormat = data.keyFormat || 'missing';
    return {
      apiReachable: true,
      hasApiKey: Boolean(data.hasApiKey ?? (keyFormat === 'v3_api')),
      configured: Boolean(data.configured),
      keyFormat,
      senderConfigured: Boolean(data.senderConfigured),
      senderEmailMasked: data.senderEmailMasked || '',
      senderName: data.senderName || 'RODROW',
      deliveryMode: 'server',
      authActionMode: 'smtp_relay_required',
      httpStatus: res.status,
      live: data.live,
    };
  } catch {
    return {
      apiReachable: false,
      hasApiKey: false,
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

export async function verifyServerEmailConnection(senderEmailOverride?: string): Promise<BrevoVerifyResult> {
  try {
    const authHeader = await getBearerHeader();
    const qs = senderEmailOverride?.trim()
      ? `?senderEmail=${encodeURIComponent(senderEmailOverride.trim())}`
      : '';
    const res = await fetch(`/api/email/verify${qs}`, {
      method: 'GET',
      headers: { accept: 'application/json', ...authHeader },
    });
    const data = (await res.json().catch(() => ({}))) as Partial<BrevoVerifyResult>;
    if (!res.ok) {
      return {
        checkedAt: new Date().toISOString(),
        ok: false,
        httpStatus: res.status,
        code: data.code || `http_${res.status}`,
        message: data.error || data.message || `Live verification failed (HTTP ${res.status}).`,
        outboundIp: data.outboundIp || '',
        senderConfigured: Boolean(data.senderConfigured),
        senderVerified: null,
      };
    }
    return {
      checkedAt: data.checkedAt || new Date().toISOString(),
      ok: Boolean(data.ok),
      httpStatus: Number(data.httpStatus) || res.status,
      code: data.code || (data.ok ? 'ok' : 'error'),
      message: data.message || '',
      outboundIp: data.outboundIp || '',
      senderConfigured: Boolean(data.senderConfigured),
      senderVerified: data.senderVerified ?? null,
      senderActive: data.senderActive ?? null,
      keyFormat: data.keyFormat,
      activeSenderSource: data.activeSenderSource,
      activeSenderMasked: data.activeSenderMasked,
      verifiedSenders: data.verifiedSenders,
      creditsRemaining: data.creditsRemaining,
    };
  } catch (err) {
    return {
      checkedAt: new Date().toISOString(),
      ok: false,
      httpStatus: 0,
      code: 'network_error',
      message: err instanceof Error ? err.message : 'Unable to reach verification endpoint.',
      outboundIp: '',
      senderConfigured: false,
      senderVerified: null,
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
    const authHeader = await getBearerHeader(options?.idToken);
    const bodyString = JSON.stringify({
      payload,
      branding: {
        siteUrl: options?.siteUrl || (typeof window !== 'undefined' ? window.location.origin : 'https://rodrowstore.vercel.app'),
        logoUrl: options?.logoUrl,
        cdnBase: options?.cdnBase,
        supportPhone: options?.supportPhone,
        supportEmail: options?.supportEmail,
        supportAddress: options?.supportAddress,
      },
      senderOverride: {
        email: options?.senderEmail,
        name: options?.senderName,
      },
    });
    const useKeepalive =
      (endpoint === '/api/orders/notify' || endpoint === '/api/auth/send-welcome') &&
      bodyString.length < 60_000;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        ...authHeader,
      },
      body: bodyString,
      ...(useKeepalive ? { keepalive: true } : {}),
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
