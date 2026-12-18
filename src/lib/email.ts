import type { OrderItem, PaymentMethodId } from '../types/store';

export type TransactionalEmailType =
  | 'order_confirmation'
  | 'password_reset_notice'
  | 'email_change_alert'
  | 'welcome_notice';

export interface OrderConfirmationEmailPayload {
  type: 'order_confirmation';
  toEmail: string;
  toName: string;
  orderNumber: string;
  paymentMethod: PaymentMethodId;
  trxId?: string;
  subtotal: number;
  deliveryCharge: number;
  codFee: number;
  discount: number;
  total: number;
  district: string;
  address: string;
  phone: string;
  items: Array<{
    name: string;
    variant?: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }>;
}

export interface PasswordResetNoticeEmailPayload {
  type: 'password_reset_notice';
  toEmail: string;
  toName: string;
  requestedAt: string;
}

export interface EmailChangeAlertPayload {
  type: 'email_change_alert';
  toEmail: string;
  toName: string;
  previousEmail: string;
  newEmail: string;
  requestedAt: string;
}

export interface WelcomeNoticePayload {
  type: 'welcome_notice';
  toEmail: string;
  toName: string;
}

export type TransactionalEmailPayload =
  | OrderConfirmationEmailPayload
  | PasswordResetNoticeEmailPayload
  | EmailChangeAlertPayload
  | WelcomeNoticePayload;

export interface SendEmailResult {
  sent: boolean;
  skipped?: boolean;
  reason?: string;
}

const BASIC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isDeliverableCustomerEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const trimmed = email.trim().toLowerCase();
  if (!BASIC_EMAIL_REGEX.test(trimmed)) return false;
  if (trimmed.endsWith('@phone.rodrow.com')) return false;
  return true;
}

export function resolveBrevoWorkerEndpoint(configuredUrl?: string): string | null {
  const runtimeOverride =
    typeof globalThis !== 'undefined'
      ? (globalThis as { __RODROW_EMAIL_WORKER_URL__?: string }).__RODROW_EMAIL_WORKER_URL__
      : undefined;

  const raw = (configuredUrl || runtimeOverride || '').trim();
  if (!raw) return null;

  try {
    const parsed = new URL(raw);
    const isLocalDev = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    if (parsed.protocol !== 'https:' && !(isLocalDev && parsed.protocol === 'http:')) {
      return null;
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    if (cleanPath.endsWith('/send-email')) {
      return parsed.toString();
    }
    parsed.pathname = `${cleanPath}/send-email`;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function buildOrderConfirmationEmailPayload(params: {
  toEmail: string;
  toName: string;
  orderNumber: string;
  paymentMethod: PaymentMethodId;
  trxId?: string;
  subtotal: number;
  deliveryCharge: number;
  codFee: number;
  discount: number;
  total: number;
  district: string;
  address: string;
  phone: string;
  items: OrderItem[];
}): OrderConfirmationEmailPayload {
  return {
    type: 'order_confirmation',
    toEmail: params.toEmail.trim(),
    toName: params.toName.trim() || 'RODROW Shopper',
    orderNumber: params.orderNumber.trim(),
    paymentMethod: params.paymentMethod,
    ...(params.trxId?.trim() ? { trxId: params.trxId.trim() } : {}),
    subtotal: Number(params.subtotal) || 0,
    deliveryCharge: Number(params.deliveryCharge) || 0,
    codFee: Number(params.codFee) || 0,
    discount: Number(params.discount) || 0,
    total: Number(params.total) || 0,
    district: params.district.trim(),
    address: params.address.trim(),
    phone: params.phone.trim(),
    items: params.items.map((item) => ({
      name: item.name,
      ...(item.variant ? { variant: item.variant } : {}),
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      lineTotal: item.lineTotal,
    })),
  };
}

export function buildPasswordResetNoticePayload(params: {
  toEmail: string;
  toName?: string;
}): PasswordResetNoticeEmailPayload {
  return {
    type: 'password_reset_notice',
    toEmail: params.toEmail.trim(),
    toName: params.toName?.trim() || 'RODROW Customer',
    requestedAt: new Date().toISOString(),
  };
}

export function buildEmailChangeAlertPayload(params: {
  toEmail: string;
  toName?: string;
  previousEmail: string;
  newEmail: string;
}): EmailChangeAlertPayload {
  return {
    type: 'email_change_alert',
    toEmail: params.toEmail.trim(),
    toName: params.toName?.trim() || 'RODROW Customer',
    previousEmail: params.previousEmail.trim(),
    newEmail: params.newEmail.trim(),
    requestedAt: new Date().toISOString(),
  };
}

export async function sendTransactionalEmail(
  workerUrl: string | undefined,
  payload: TransactionalEmailPayload,
  options?: {
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  },
): Promise<SendEmailResult> {
  if (!isDeliverableCustomerEmail(payload.toEmail)) {
    return { sent: false, skipped: true, reason: 'Recipient email is not deliverable' };
  }

  const endpoint = resolveBrevoWorkerEndpoint(workerUrl);
  if (!endpoint) {
    return { sent: false, skipped: true, reason: 'Brevo email worker URL is not configured' };
  }

  const fetchFn = options?.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);
  if (!fetchFn) {
    return { sent: false, skipped: true, reason: 'Fetch API unavailable' };
  }

  const timeoutMs = options?.timeoutMs ?? 5000;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const response = await fetchFn(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      ...(controller ? { signal: controller.signal } : {}),
    });

    if (!response.ok) {
      return {
        sent: false,
        skipped: false,
        reason: `Worker responded with HTTP ${response.status}`,
      };
    }

    return { sent: true };
  } catch (error) {
    return {
      sent: false,
      skipped: false,
      reason: error instanceof Error ? error.message : 'Network error',
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
