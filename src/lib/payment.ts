import { IS_CAPACITOR_BUILD } from './env';
import { getAppOrigin, openExternalUrl } from './platform';
import { validateTrxId } from './pricing';
import type { PaymentMethodId } from '../types/store';

export interface PaymentRedirectUrls {
  successUrl: string;
  cancelUrl: string;
  failureUrl: string;
  deepLinkScheme: string;
}

export function buildPaymentReturnUrls(
  orderNumber: string,
  isNative: boolean = IS_CAPACITOR_BUILD,
  origin: string = getAppOrigin(),
): PaymentRedirectUrls {
  const deepLinkScheme = `rodrow://payment/callback?order=${encodeURIComponent(orderNumber)}`;
  if (isNative) {
    return {
      successUrl: `${deepLinkScheme}&status=success`,
      cancelUrl: `${deepLinkScheme}&status=cancelled`,
      failureUrl: `${deepLinkScheme}&status=failed`,
      deepLinkScheme,
    };
  }
  const base = origin.replace(/\/+$/, '');
  return {
    successUrl: `${base}/order-success/${encodeURIComponent(orderNumber)}`,
    cancelUrl: `${base}/checkout?payment=cancelled&order=${encodeURIComponent(orderNumber)}`,
    failureUrl: `${base}/checkout?payment=failed&order=${encodeURIComponent(orderNumber)}`,
    deepLinkScheme,
  };
}

export interface PaymentCallbackResult {
  orderNumber: string | null;
  status: 'success' | 'cancelled' | 'failed' | 'unknown';
  paymentId?: string;
}

export function parsePaymentCallbackUrl(rawUrl: string): PaymentCallbackResult {
  try {
    const normalized = rawUrl.startsWith('rodrow://')
      ? rawUrl.replace('rodrow://', 'https://app.rodrow.local/')
      : rawUrl;
    const parsed = new URL(normalized, 'https://app.rodrow.local');
    const orderNumber = parsed.searchParams.get('order');
    const statusParam = parsed.searchParams.get('status') || parsed.searchParams.get('payment');
    const paymentId = parsed.searchParams.get('paymentID') || undefined;

    if (statusParam === 'success' || statusParam === 'cancelled' || statusParam === 'failed') {
      return { orderNumber, status: statusParam, paymentId };
    }
    return { orderNumber, status: 'unknown', paymentId };
  } catch {
    return { orderNumber: null, status: 'unknown' };
  }
}

export async function launchPaymentCheckout(gatewayUrl: string): Promise<void> {
  await openExternalUrl(gatewayUrl);
}

export function verifySendMoneyPayment(
  paymentMethod: PaymentMethodId,
  trxId: string,
  amount: number,
): { valid: boolean; error?: string } {
  if (paymentMethod === 'cod') return { valid: true };
  if (!Number.isFinite(amount) || amount <= 0) {
    return { valid: false, error: 'Order amount must be positive.' };
  }
  if (!validateTrxId(trxId, paymentMethod)) {
    return {
      valid: false,
      error: `Enter a valid ${paymentMethod.toUpperCase()} Transaction ID (6–32 alphanumeric characters).`,
    };
  }
  return { valid: true };
}
