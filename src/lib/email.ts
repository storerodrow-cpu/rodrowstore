import {
  getBrevoEnvConfig,
  getBrevoKeyDiagnostics,
  normalizeBrevoApiKey,
  normalizeBrevoSenderEmail,
} from './env';
import { getPathaoPublicTrackingUrl } from './pathao';
import type { OrderItem, PaymentMethodId } from '../types/store';

const BREVO_SMTP_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';

export type TransactionalEmailType =
  | 'order_confirmation'
  | 'order_in_transit'
  | 'order_delivered'
  | 'order_on_hold'
  | 'order_cancelled'
  | 'password_reset_notice'
  | 'password_reset'
  | 'email_change_alert'
  | 'email_change'
  | 'verify_email'
  | 'welcome_notice'
  | 'custom_manual'
  | 'test_email';

export interface EmailOrderItemInput {
  name: string;
  image?: string;
  variant?: string;
  quantity: number;
  unitPrice?: number;
  lineTotal: number;
}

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
  couponCode?: string;
  total: number;
  district: string;
  address: string;
  phone: string;
  items: EmailOrderItemInput[];
}

export interface OrderInTransitEmailPayload {
  type: 'order_in_transit';
  toEmail: string;
  toName: string;
  orderNumber: string;
  statusLabel: string;
  courierProvider?: string;
  trackingCode?: string;
  district: string;
  address: string;
  subtotal?: number;
  deliveryCharge?: number;
  codFee?: number;
  discount?: number;
  couponCode?: string;
  total: number;
  paymentMethod: PaymentMethodId;
  items: EmailOrderItemInput[];
}

export interface OrderDeliveredEmailPayload {
  type: 'order_delivered';
  toEmail: string;
  toName: string;
  orderNumber: string;
  district: string;
  subtotal?: number;
  deliveryCharge?: number;
  codFee?: number;
  discount?: number;
  couponCode?: string;
  total: number;
  paymentMethod: PaymentMethodId;
  items: EmailOrderItemInput[];
}

export interface OrderOnHoldEmailPayload {
  type: 'order_on_hold';
  toEmail: string;
  toName: string;
  orderNumber: string;
  holdReason: string;
  total: number;
  paymentMethod: PaymentMethodId;
  supportPhone?: string;
  supportEmail?: string;
  items: EmailOrderItemInput[];
}

export interface OrderCancelledEmailPayload {
  type: 'order_cancelled';
  toEmail: string;
  toName: string;
  orderNumber: string;
  cancelReason: string;
  total: number;
  paymentMethod: PaymentMethodId;
  paymentStatus?: string;
  supportPhone?: string;
  supportEmail?: string;
  items: EmailOrderItemInput[];
}

export interface CustomManualEmailPayload {
  type: 'custom_manual';
  toEmail: string;
  toName: string;
  subject: string;
  badgeText?: string;
  headline: string;
  message: string;
  orderNumber?: string;
  ctaLabel?: string;
  ctaUrl?: string;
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

export interface VerifyEmailPayload {
  type: 'verify_email';
  toEmail: string;
  toName: string;
  actionUrl: string;
}

export interface PasswordResetLinkPayload {
  type: 'password_reset';
  toEmail: string;
  toName: string;
  actionUrl: string;
}

export interface EmailChangeLinkPayload {
  type: 'email_change';
  toEmail: string;
  toName: string;
  previousEmail: string;
  newEmail: string;
  actionUrl: string;
}

export interface TestEmailPayload {
  type: 'test_email';
  toEmail: string;
  toName: string;
  triggeredBy: string;
  sentAt: string;
}

export type TransactionalEmailPayload =
  | OrderConfirmationEmailPayload
  | OrderInTransitEmailPayload
  | OrderDeliveredEmailPayload
  | OrderOnHoldEmailPayload
  | OrderCancelledEmailPayload
  | PasswordResetNoticeEmailPayload
  | PasswordResetLinkPayload
  | EmailChangeAlertPayload
  | EmailChangeLinkPayload
  | VerifyEmailPayload
  | WelcomeNoticePayload
  | CustomManualEmailPayload
  | TestEmailPayload;

export const RODROW_EMAIL_LOGO_PATH = '/assets/aistudio/file_00000000bf4882088cee1e8f7fdd0062_688f9ab9.png';
export const RODROW_PUBLIC_STORE_URL = 'https://rodrowstore.vercel.app';

export interface BrevoBrandingOptions {
  siteUrl?: string;
  logoUrl?: string;
  cdnBase?: string;
  supportPhone?: string;
  supportEmail?: string;
  supportAddress?: string;
}

export interface BrevoRuntimeOptions extends BrevoBrandingOptions {
  enabled?: boolean;
  apiKey?: string;
  senderEmail?: string;
  senderName?: string;
}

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

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatBdtEmail(amount: number): string {
  const num = Math.max(0, Math.round(Number(amount) || 0));
  return `৳${num.toLocaleString('en-US')}`;
}

function formatPaymentLabel(method: PaymentMethodId): string {
  const map: Record<PaymentMethodId, string> = {
    bkash: 'bKash (Send Money)',
    nagad: 'Nagad (Send Money)',
    rocket: 'Rocket (Send Money)',
    upay: 'Upay (Send Money)',
    cod: 'Cash on Delivery (+৳5 COD fee)',
  };
  return map[method] || String(method || 'cod').toUpperCase();
}

function sanitizeHttpUrl(raw: string | undefined): string {
  const trimmed = (raw || '').trim();
  if (/^https?:\/\/[^\s"'<>]+$/i.test(trimmed)) return trimmed;
  return '';
}

function isUnreachableEmailHost(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.startsWith('ais-dev-') ||
      host.startsWith('ais-pre-') ||
      host === 'rodrow.com' ||
      host === 'www.rodrow.com'
    );
  } catch {
    return true;
  }
}

function resolveDefaultSiteUrl(explicitSiteUrl?: string): string {
  const cleanExplicit = sanitizeHttpUrl(explicitSiteUrl).replace(/\/+$/, '');
  if (cleanExplicit && !isUnreachableEmailHost(cleanExplicit)) return cleanExplicit;
  if (
    typeof window !== 'undefined' &&
    window.location?.origin &&
    /^https?:\/\//i.test(window.location.origin) &&
    !isUnreachableEmailHost(window.location.origin)
  ) {
    return window.location.origin.replace(/\/+$/, '');
  }
  return RODROW_PUBLIC_STORE_URL;
}

function resolveEmailLogoUrl(branding?: BrevoBrandingOptions): string {
  const siteBase = resolveDefaultSiteUrl(branding?.siteUrl);
  const explicitLogo = sanitizeHttpUrl(branding?.logoUrl);
  if (explicitLogo) {
    if (!isUnreachableEmailHost(explicitLogo)) return explicitLogo;
    try {
      const parsed = new URL(explicitLogo);
      return `${siteBase}${parsed.pathname}${parsed.search}`;
    } catch {
      return `${siteBase}${RODROW_EMAIL_LOGO_PATH}`;
    }
  }
  if (branding?.logoUrl?.startsWith('/')) return `${siteBase}${branding.logoUrl}`;
  return `${siteBase}${RODROW_EMAIL_LOGO_PATH}`;
}

function resolveEmailItemImageUrl(
  rawImage: string | undefined,
  siteBase: string,
  cdnBase?: string,
): string {
  const trimmed = (rawImage || '').trim();
  if (!trimmed || /^data:/i.test(trimmed)) return '';
  if (/^https?:\/\/[^\s"'<>]+$/i.test(trimmed)) {
    if (!isUnreachableEmailHost(trimmed)) return trimmed;
    try {
      const parsed = new URL(trimmed);
      return `${siteBase}${parsed.pathname}${parsed.search}`;
    } catch {
      return '';
    }
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !/[\s"'<>]/.test(trimmed)) {
    return `${siteBase}${trimmed}`;
  }
  const cleanCdn = sanitizeHttpUrl(cdnBase).replace(/\/+$/, '');
  if (cleanCdn && !/[\s"'<>]/.test(trimmed)) {
    return `${cleanCdn}/${trimmed.replace(/^\/+/, '')}`;
  }
  return '';
}

function renderItemRowsHtml(items: EmailOrderItemInput[], siteBase: string, cdnBase?: string): string {
  return items
    .slice(0, 25)
    .map((item, index, arr) => {
      const name = escapeHtml(item.name);
      const variant = item.variant
        ? `<span style="display:inline-block;margin-top:3px;padding:1px 7px;border-radius:4px;background:#F1F5F9;color:#475569;font-size:11px;font-weight:500;">${escapeHtml(item.variant)}</span>`
        : '';
      const qty = Math.max(1, Number(item.quantity) || 1);
      const computedUnit =
        typeof item.unitPrice === 'number' && item.unitPrice > 0
          ? item.unitPrice
          : Math.round((Number(item.lineTotal) || 0) / qty);
      const lineTotal = formatBdtEmail(item.lineTotal);
      const borderStyle = index === arr.length - 1 ? '' : 'border-bottom:1px solid #EEF2F6;';
      const imgUrl = resolveEmailItemImageUrl(item.image, siteBase, cdnBase);
      const initial = escapeHtml((item.name || 'R').trim().charAt(0).toUpperCase() || 'R');
      const thumbHtml = imgUrl
        ? `<img src="${escapeHtml(imgUrl)}" alt="${name}" width="54" height="54" style="display:block;width:54px;height:54px;object-fit:cover;border-radius:8px;border:1px solid #E2E8F0;background:#F8FAFC;" />`
        : `<div style="width:54px;height:54px;border-radius:8px;border:1px solid #E2E8F0;background:#F1F5F9;color:#081B33;font-size:18px;font-weight:700;line-height:54px;text-align:center;">${initial}</div>`;

      return `
        <tr>
          <td style="padding:12px 10px 12px 0;${borderStyle}width:56px;vertical-align:top;">
            ${thumbHtml}
          </td>
          <td style="padding:12px 8px 12px 0;${borderStyle}color:#081B33;font-size:13.5px;line-height:1.4;vertical-align:top;">
            <div style="font-weight:600;color:#081B33;">${name}</div>
            ${variant ? `<div>${variant}</div>` : ''}
            <div style="margin-top:4px;font-size:12px;color:#64748B;font-variant-numeric:tabular-nums;">
              ${formatBdtEmail(computedUnit)} &times; ${qty}
            </div>
          </td>
          <td style="padding:12px 0;${borderStyle}color:#081B33;font-size:13.5px;text-align:right;vertical-align:top;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap;">${lineTotal}</td>
        </tr>
      `;
    })
    .join('');
}

function renderFinancialBreakdownHtml(params: {
  subtotal?: number;
  deliveryCharge?: number;
  codFee?: number;
  discount?: number;
  couponCode?: string;
  total: number;
  district?: string;
  items: EmailOrderItemInput[];
}): string {
  const derivedSubtotal =
    typeof params.subtotal === 'number' && params.subtotal > 0
      ? params.subtotal
      : params.items.reduce((sum, item) => sum + (Number(item.lineTotal) || 0), 0);
  const delivery = typeof params.deliveryCharge === 'number' ? params.deliveryCharge : undefined;
  const codFee = typeof params.codFee === 'number' ? params.codFee : 0;
  const discount = typeof params.discount === 'number' ? params.discount : 0;
  const couponLabel = params.couponCode?.trim()
    ? `Discount (Coupon: ${escapeHtml(params.couponCode.trim())})`
    : 'Promo Discount';
  const districtSuffix = params.district ? ` (${escapeHtml(params.district)})` : '';

  const deliveryRow =
    delivery !== undefined
      ? `<tr><td style="padding:5px 0;color:#64748B;font-size:13px;">Delivery Charge${districtSuffix}</td><td style="padding:5px 0;text-align:right;font-size:13px;color:#334155;font-variant-numeric:tabular-nums;">${delivery === 0 ? 'Free' : formatBdtEmail(delivery)}</td></tr>`
      : '';

  const codRow =
    codFee > 0
      ? `<tr><td style="padding:5px 0;color:#64748B;font-size:13px;">Cash on Delivery Fee</td><td style="padding:5px 0;text-align:right;font-size:13px;color:#334155;font-variant-numeric:tabular-nums;">+${formatBdtEmail(codFee)}</td></tr>`
      : '';

  const discountRow =
    discount > 0
      ? `<tr><td style="padding:5px 0;color:#059669;font-size:13px;">${couponLabel}</td><td style="padding:5px 0;text-align:right;font-size:13px;color:#059669;font-weight:600;font-variant-numeric:tabular-nums;">-${formatBdtEmail(discount)}</td></tr>`
      : '';

  return `
    <table role="presentation" style="width:100%;border-collapse:collapse;margin-top:12px;">
      ${
        derivedSubtotal > 0
          ? `<tr><td style="padding:5px 0;color:#64748B;font-size:13px;">Subtotal</td><td style="padding:5px 0;text-align:right;font-size:13px;color:#334155;font-variant-numeric:tabular-nums;">${formatBdtEmail(derivedSubtotal)}</td></tr>`
          : ''
      }
      ${deliveryRow}
      ${codRow}
      ${discountRow}
      <tr>
        <td style="padding:12px 0 4px;border-top:1px solid #E2E8F0;font-weight:700;font-size:15px;color:#081B33;">Total Payable</td>
        <td style="padding:12px 0 4px;border-top:1px solid #E2E8F0;text-align:right;font-weight:800;font-size:17px;color:#FF5500;font-variant-numeric:tabular-nums;">${formatBdtEmail(params.total)}</td>
      </tr>
    </table>
  `;
}

function renderOrderProgressHtml(step: 'placed' | 'transit' | 'delivered' | 'hold' | 'cancelled'): string {
  const placedColor = '#081B33';
  const transitColor = step === 'transit' || step === 'delivered' ? '#FF5500' : step === 'hold' ? '#D97706' : '#CBD5E1';
  const endColor = step === 'delivered' ? '#059669' : step === 'cancelled' ? '#E11D48' : '#CBD5E1';
  const endLabel = step === 'cancelled' ? 'Cancelled' : 'Delivered';
  const midLabel = step === 'hold' ? 'On Hold' : 'On the Way';

  return `
    <table role="presentation" style="width:100%;border-collapse:collapse;margin:18px 0 22px;">
      <tr>
        <td style="width:33.33%;padding-right:4px;">
          <div style="height:4px;border-radius:99px;background:${placedColor};"></div>
          <div style="font-size:11px;font-weight:600;color:#081B33;margin-top:6px;">Placed</div>
        </td>
        <td style="width:33.33%;padding:0 2px;">
          <div style="height:4px;border-radius:99px;background:${transitColor};"></div>
          <div style="font-size:11px;font-weight:${step === 'transit' || step === 'delivered' || step === 'hold' ? '600' : '500'};color:${step === 'hold' ? '#B45309' : step === 'transit' || step === 'delivered' ? '#081B33' : '#94A3B8'};margin-top:6px;">${midLabel}</div>
        </td>
        <td style="width:33.33%;padding-left:4px;">
          <div style="height:4px;border-radius:99px;background:${endColor};"></div>
          <div style="font-size:11px;font-weight:${step === 'delivered' || step === 'cancelled' ? '600' : '500'};color:${step === 'cancelled' ? '#BE123C' : step === 'delivered' ? '#047857' : '#94A3B8'};margin-top:6px;">${endLabel}</div>
        </td>
      </tr>
    </table>
  `;
}

function renderPrimaryButtonHtml(label: string, href: string, tone: 'orange' | 'navy' = 'orange'): string {
  const safeHref = escapeHtml(href);
  const bg = tone === 'navy' ? '#081B33' : '#FF5500';
  return `
    <div style="margin-top:22px;">
      <a href="${safeHref}" style="display:inline-block;padding:12px 24px;border-radius:10px;background:${bg};color:#ffffff;font-size:13.5px;font-weight:600;letter-spacing:0.1px;text-decoration:none;">
        ${escapeHtml(label)}
      </a>
    </div>
  `;
}

function renderRodrowShell(params: {
  brand: string;
  eyebrow?: string;
  statusLabel?: string;
  statusTone?: 'orange' | 'emerald' | 'navy' | 'amber' | 'rose';
  bodyHtml: string;
  footerReason?: string;
  branding?: BrevoBrandingOptions;
}): string {
  const siteBase = resolveDefaultSiteUrl(params.branding?.siteUrl);
  const logoUrl = escapeHtml(resolveEmailLogoUrl(params.branding));
  const supportPhone = escapeHtml(params.branding?.supportPhone || '+880 1700-000000');
  const supportEmailRaw = (params.branding?.supportEmail || 'support@rodrow.com').trim();
  const supportEmail = escapeHtml(supportEmailRaw);
  const supportAddress = escapeHtml(params.branding?.supportAddress || 'Banani, Dhaka 1213, Bangladesh');
  const year = new Date().getFullYear();

  const toneColor =
    params.statusTone === 'emerald'
      ? '#059669'
      : params.statusTone === 'navy'
        ? '#1E3A8A'
        : params.statusTone === 'amber'
          ? '#B45309'
          : params.statusTone === 'rose'
            ? '#BE123C'
            : '#E04800';

  const statusHtml = params.statusLabel
    ? `<span style="font-size:11px;font-weight:700;letter-spacing:0.9px;text-transform:uppercase;color:${toneColor};">${escapeHtml(params.statusLabel)}</span>`
    : '';

  const eyebrowHtml = params.eyebrow
    ? `<div style="font-size:11.5px;font-weight:600;letter-spacing:0.4px;color:#64748B;margin-bottom:8px;">${escapeHtml(params.eyebrow)}</div>`
    : '';

  const footerNote = escapeHtml(
    params.footerReason || 'Sent because you have an account or order with RODROW.',
  );

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${params.brand}</title>
</head>
<body style="margin:0;padding:0;background:#F3F5F8;font-family:'Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#081B33;-webkit-font-smoothing:antialiased;">
  <table role="presentation" style="width:100%;border-collapse:collapse;background:#F3F5F8;">
    <tr>
      <td align="center" style="padding:28px 12px 36px;">
        <table role="presentation" style="width:100%;max-width:600px;border-collapse:collapse;background:#FFFFFF;border:1px solid #E5E9F0;border-radius:16px;overflow:hidden;">
          <!-- Razor-thin Brand Accent -->
          <tr>
            <td style="height:4px;background:linear-gradient(90deg,#FF5500 0%,#FF8A00 55%,#081B33 100%);font-size:0;line-height:0;">&nbsp;</td>
          </tr>

          <!-- Clean Logo Header -->
          <tr>
            <td style="padding:24px 28px 20px;border-bottom:1px solid #EEF2F6;background:#FFFFFF;">
              <table role="presentation" style="width:100%;border-collapse:collapse;">
                <tr>
                  <td style="vertical-align:middle;">
                    <a href="${escapeHtml(siteBase)}" style="text-decoration:none;display:inline-block;">
                      <img src="${logoUrl}" alt="${params.brand}" width="138" style="display:block;height:30px;width:auto;max-width:160px;border:0;font-size:20px;font-weight:800;letter-spacing:0.8px;color:#081B33;" />
                    </a>
                  </td>
                  <td style="text-align:right;vertical-align:middle;">
                    ${statusHtml}
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="padding:28px 28px 30px;background:#FFFFFF;">
              ${eyebrowHtml}
              ${params.bodyHtml}
            </td>
          </tr>

          <!-- Refined Footer -->
          <tr>
            <td style="padding:22px 28px;background:#081B33;color:#CBD5E1;">
              <table role="presentation" style="width:100%;border-collapse:collapse;">
                <tr>
                  <td style="padding-bottom:14px;border-bottom:1px solid #1E3250;">
                    <table role="presentation" style="width:100%;border-collapse:collapse;">
                      <tr>
                        <td style="font-size:13px;font-weight:700;letter-spacing:0.8px;color:#FFFFFF;vertical-align:middle;">
                          ${params.brand}
                        </td>
                        <td style="text-align:right;vertical-align:middle;font-size:12px;">
                          <a href="${escapeHtml(siteBase)}/shop" style="color:#E2E8F0;text-decoration:none;margin-left:14px;">Shop</a>
                          <a href="${escapeHtml(siteBase)}/track" style="color:#E2E8F0;text-decoration:none;margin-left:14px;">Track Order</a>
                          <a href="${escapeHtml(siteBase)}/account" style="color:#E2E8F0;text-decoration:none;margin-left:14px;">Account</a>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td style="padding-top:14px;font-size:11.5px;line-height:1.65;color:#94A3B8;">
                    <div style="color:#CBD5E1;">${supportAddress}</div>
                    <div>
                      <a href="mailto:${supportEmail}" style="color:#CBD5E1;text-decoration:none;">${supportEmail}</a>
                      <span style="color:#475569;padding:0 6px;">&middot;</span>
                      <span>${supportPhone}</span>
                    </div>
                    <div style="margin-top:8px;color:#64748B;">
                      ${footerNote}
                    </div>
                    <div style="margin-top:6px;color:#64748B;">
                      &copy; ${year} ${params.brand}. All rights reserved.
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function renderBrevoEmailContent(
  payload: TransactionalEmailPayload,
  senderName: string,
  branding?: BrevoBrandingOptions,
): { subject: string; htmlContent: string; textContent: string } {
  const rawBrand = (senderName || 'RODROW').trim() || 'RODROW';
  const brand = escapeHtml(rawBrand);
  const toName = escapeHtml(payload.toName || 'there');
  const siteBase = resolveDefaultSiteUrl(branding?.siteUrl);

  if (payload.type === 'order_confirmation') {
    const orderNumber = escapeHtml(payload.orderNumber);
    const paymentLabel = escapeHtml(formatPaymentLabel(payload.paymentMethod));
    const trxId = payload.trxId ? escapeHtml(payload.trxId) : '';
    const district = escapeHtml(payload.district || '');
    const address = escapeHtml(payload.address || '');
    const phone = escapeHtml(payload.phone || '');
    const itemRowsHtml = renderItemRowsHtml(payload.items, siteBase, branding?.cdnBase);
    const breakdownHtml = renderFinancialBreakdownHtml({
      subtotal: payload.subtotal,
      deliveryCharge: payload.deliveryCharge,
      codFee: payload.codFee,
      discount: payload.discount,
      couponCode: payload.couponCode,
      total: payload.total,
      district: payload.district,
      items: payload.items,
    });
    const trackUrl = `${siteBase}/track?order=${encodeURIComponent(payload.orderNumber)}`;

    const subject = `Order ${payload.orderNumber} is confirmed | ${rawBrand}`;
    const htmlContent = renderRodrowShell({
      brand,
      eyebrow: `Order ${payload.orderNumber}`,
      statusLabel: 'Confirmed',
      statusTone: 'orange',
      branding,
      footerReason: `You're receiving this receipt for order ${payload.orderNumber}.`,
      bodyHtml: `
        <h1 style="margin:0 0 10px;font-size:22px;line-height:1.25;font-weight:700;color:#081B33;letter-spacing:-0.3px;">
          We've got your order.
        </h1>
        <p style="margin:0;font-size:14.5px;color:#475569;line-height:1.65;">
          Hi ${toName}, thanks for shopping with ${brand}. Your order <strong style="color:#081B33;">#${orderNumber}</strong> is confirmed and our Dhaka desk is preparing your parcel.
        </p>
        ${renderOrderProgressHtml('placed')}
        <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:14px 16px;margin-bottom:18px;font-size:13px;color:#334155;line-height:1.7;">
          <div><strong style="color:#081B33;">Customer:</strong> ${toName} &middot; ${phone}</div>
          <div><strong style="color:#081B33;">Order ID:</strong> <span style="font-family:monospace;font-weight:700;color:#FF5500;">${orderNumber}</span></div>
          <div><strong style="color:#081B33;">Payment:</strong> ${paymentLabel}${trxId ? ` &middot; TrxID <strong style="color:#081B33;">${trxId}</strong>` : ''}</div>
          <div><strong style="color:#081B33;">Deliver to:</strong> ${address}, ${district}</div>
        </div>
        <table role="presentation" style="width:100%;border-collapse:collapse;border-top:1px solid #E2E8F0;border-bottom:1px solid #E2E8F0;">
          <thead>
            <tr>
              <th colspan="2" style="padding:10px 0;text-align:left;font-size:11px;letter-spacing:0.6px;text-transform:uppercase;color:#64748B;border-bottom:1px solid #EEF2F6;">Items Ordered</th>
              <th style="padding:10px 0;text-align:right;font-size:11px;letter-spacing:0.6px;text-transform:uppercase;color:#64748B;border-bottom:1px solid #EEF2F6;">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${itemRowsHtml}
          </tbody>
        </table>
        ${breakdownHtml}
        ${renderPrimaryButtonHtml('Track Your Order', trackUrl, 'orange')}
      `,
    });
    const discountNote =
      payload.discount > 0
        ? ` Discount (${payload.couponCode ? `Coupon ${payload.couponCode}` : 'Promo'}): -${formatBdtEmail(payload.discount)}.`
        : '';
    const textContent = `Hi ${payload.toName || 'there'}, your ${rawBrand} order ${payload.orderNumber} is confirmed. Subtotal: ${formatBdtEmail(payload.subtotal)}, Total: ${formatBdtEmail(payload.total)} via ${formatPaymentLabel(payload.paymentMethod)}.${discountNote} Deliver to: ${payload.address}, ${payload.district}. Track: ${trackUrl}`;
    return { subject, htmlContent, textContent };
  }

  if (payload.type === 'order_in_transit') {
    const orderNumber = escapeHtml(payload.orderNumber);
    const courierProvider = payload.courierProvider ? escapeHtml(payload.courierProvider) : 'Courier Partner';
    const trackingCode = payload.trackingCode ? escapeHtml(payload.trackingCode) : '';
    const district = escapeHtml(payload.district || '');
    const address = escapeHtml(payload.address || '');
    const paymentLabel = escapeHtml(formatPaymentLabel(payload.paymentMethod));
    const itemRowsHtml = renderItemRowsHtml(payload.items, siteBase, branding?.cdnBase);
    const breakdownHtml = renderFinancialBreakdownHtml({
      subtotal: payload.subtotal,
      deliveryCharge: payload.deliveryCharge,
      codFee: payload.codFee,
      discount: payload.discount,
      couponCode: payload.couponCode,
      total: payload.total,
      district: payload.district,
      items: payload.items,
    });
    const trackUrl = `${siteBase}/track?order=${encodeURIComponent(payload.orderNumber)}`;
    const pathaoUrl =
      payload.courierProvider?.trim().toLowerCase() === 'pathao' && payload.trackingCode?.trim()
        ? getPathaoPublicTrackingUrl(payload.trackingCode.trim())
        : '';

    const subject = `Shipped: Order ${payload.orderNumber} is ${payload.statusLabel || 'on the way'} | ${rawBrand}`;
    const htmlContent = renderRodrowShell({
      brand,
      eyebrow: `Order ${payload.orderNumber}`,
      statusLabel: payload.statusLabel || 'Shipped',
      statusTone: 'orange',
      branding,
      footerReason: `Shipping update for order ${payload.orderNumber}.`,
      bodyHtml: `
        <h1 style="margin:0 0 10px;font-size:22px;line-height:1.25;font-weight:700;color:#081B33;letter-spacing:-0.3px;">
          Your parcel is on the way!
        </h1>
        <p style="margin:0;font-size:14.5px;color:#475569;line-height:1.65;">
          Hi ${toName}, great news &mdash; order <strong style="color:#081B33;">#${orderNumber}</strong> has been handed over to our courier and is headed to ${district}. Please keep your phone active for the delivery rider.
        </p>
        ${renderOrderProgressHtml('transit')}
        <div style="background:#FFF7ED;border:1px solid #FED7AA;border-radius:12px;padding:16px 18px;margin-bottom:18px;font-size:13.5px;color:#081B33;line-height:1.7;">
          <div><strong style="color:#9A3412;">Customer:</strong> ${toName}</div>
          <div><strong style="color:#9A3412;">Order ID:</strong> <span style="font-family:monospace;font-weight:700;">${orderNumber}</span></div>
          <div><strong style="color:#9A3412;">Courier Partner:</strong> ${courierProvider}</div>
          ${trackingCode ? `<div><strong style="color:#9A3412;">Consignment / Tracking ID:</strong> <span style="font-family:monospace;font-weight:800;color:#FF5500;letter-spacing:0.3px;">${trackingCode}</span></div>` : ''}
          <div><strong style="color:#9A3412;">Deliver to:</strong> ${address}, ${district}</div>
          <div><strong style="color:#9A3412;">Payment:</strong> ${paymentLabel}</div>
        </div>
        <div style="margin:0 0 20px;">
          ${renderPrimaryButtonHtml('Track Package Live', trackUrl, 'orange')}
          ${
            pathaoUrl
              ? `<a href="${escapeHtml(pathaoUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-left:8px;margin-top:6px;padding:11px 18px;border-radius:8px;border:1px solid #FF5500;background:#FFFFFF;color:#FF5500;font-size:13.5px;font-weight:700;text-decoration:none;">Track via Pathao</a>`
              : ''
          }
        </div>
        <table role="presentation" style="width:100%;border-collapse:collapse;border-top:1px solid #E2E8F0;border-bottom:1px solid #E2E8F0;">
          <thead>
            <tr>
              <th colspan="2" style="padding:10px 0;text-align:left;font-size:11px;letter-spacing:0.6px;text-transform:uppercase;color:#64748B;border-bottom:1px solid #EEF2F6;">Items in Parcel</th>
              <th style="padding:10px 0;text-align:right;font-size:11px;letter-spacing:0.6px;text-transform:uppercase;color:#64748B;border-bottom:1px solid #EEF2F6;">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${itemRowsHtml}
          </tbody>
        </table>
        ${breakdownHtml}
        <p style="margin:16px 0 0;font-size:12px;color:#64748B;line-height:1.6;">
          Tracking link: <a href="${escapeHtml(trackUrl)}" style="color:#FF5500;word-break:break-all;text-decoration:none;">${escapeHtml(trackUrl)}</a>
          ${pathaoUrl ? `<br/>Pathao Direct Tracking: <a href="${escapeHtml(pathaoUrl)}" style="color:#FF5500;word-break:break-all;text-decoration:none;">${escapeHtml(pathaoUrl)}</a>` : ''}
        </p>
      `,
    });
    const textContent = `Hi ${payload.toName || 'there'}, your ${rawBrand} order ${payload.orderNumber} is ${payload.statusLabel || 'Shipped'} via ${payload.courierProvider || 'Courier'}${payload.trackingCode ? ` (Tracking ID: ${payload.trackingCode})` : ''}. Deliver to: ${payload.address}, ${payload.district}. Total: ${formatBdtEmail(payload.total)}. Track live: ${trackUrl}${pathaoUrl ? ` | Track via Pathao: ${pathaoUrl}` : ''}`;
    return { subject, htmlContent, textContent };
  }

  if (payload.type === 'order_delivered') {
    const orderNumber = escapeHtml(payload.orderNumber);
    const district = escapeHtml(payload.district || '');
    const paymentLabel = escapeHtml(formatPaymentLabel(payload.paymentMethod));
    const itemRowsHtml = renderItemRowsHtml(payload.items, siteBase, branding?.cdnBase);
    const breakdownHtml = renderFinancialBreakdownHtml({
      subtotal: payload.subtotal,
      deliveryCharge: payload.deliveryCharge,
      codFee: payload.codFee,
      discount: payload.discount,
      couponCode: payload.couponCode,
      total: payload.total,
      district: payload.district,
      items: payload.items,
    });

    const subject = `Delivered: Order ${payload.orderNumber} | ${rawBrand}`;
    const htmlContent = renderRodrowShell({
      brand,
      eyebrow: `Order ${payload.orderNumber}`,
      statusLabel: 'Delivered',
      statusTone: 'emerald',
      branding,
      footerReason: `Delivery confirmation for order ${payload.orderNumber}.`,
      bodyHtml: `
        <h1 style="margin:0 0 10px;font-size:22px;line-height:1.25;font-weight:700;color:#081B33;letter-spacing:-0.3px;">
          Package delivered &mdash; enjoy your order!
        </h1>
        <p style="margin:0;font-size:14.5px;color:#475569;line-height:1.65;">
          Hi ${toName}, order <strong style="color:#081B33;">#${orderNumber}</strong> has been delivered in ${district}. Thank you for shopping with ${brand}!
        </p>
        ${renderOrderProgressHtml('delivered')}
        <div style="background:#ECFDF5;border:1px solid #A7F3D0;border-radius:12px;padding:16px 18px;margin-bottom:18px;font-size:13.5px;color:#065F46;line-height:1.65;">
          <div><strong>Customer:</strong> ${toName} &middot; <strong>Order ID:</strong> <span style="font-family:monospace;">${orderNumber}</span></div>
          <div><strong>Paid / Method:</strong> <span style="font-variant-numeric:tabular-nums;">${formatBdtEmail(payload.total)}</span> &middot; ${paymentLabel}</div>
          <div style="margin-top:4px;">Happy with your parcel? Share a verified photo review from your account to help fellow shoppers.</div>
        </div>
        <table role="presentation" style="width:100%;border-collapse:collapse;border-top:1px solid #E2E8F0;border-bottom:1px solid #E2E8F0;">
          <thead>
            <tr>
              <th colspan="2" style="padding:10px 0;text-align:left;font-size:11px;letter-spacing:0.6px;text-transform:uppercase;color:#64748B;border-bottom:1px solid #EEF2F6;">Delivered Items</th>
              <th style="padding:10px 0;text-align:right;font-size:11px;letter-spacing:0.6px;text-transform:uppercase;color:#64748B;border-bottom:1px solid #EEF2F6;">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${itemRowsHtml}
          </tbody>
        </table>
        ${breakdownHtml}
        ${renderPrimaryButtonHtml('View Order & Leave a Review', `${siteBase}/account`, 'navy')}
      `,
    });
    const textContent = `Hi ${payload.toName || 'there'}, your ${rawBrand} order ${payload.orderNumber} (${formatBdtEmail(payload.total)}) has been delivered in ${payload.district}. Leave a verified review at ${siteBase}/account.`;
    return { subject, htmlContent, textContent };
  }

  if (payload.type === 'order_on_hold') {
    const orderNumber = escapeHtml(payload.orderNumber);
    const holdReason = escapeHtml(
      payload.holdReason || 'We paused dispatch briefly to double-check your payment or delivery details.',
    );
    const paymentLabel = escapeHtml(formatPaymentLabel(payload.paymentMethod));
    const itemRowsHtml = renderItemRowsHtml(payload.items, siteBase, branding?.cdnBase);
    const supportPhone = escapeHtml(payload.supportPhone || branding?.supportPhone || '+880 1700-000000');
    const supportEmail = escapeHtml(payload.supportEmail || branding?.supportEmail || 'support@rodrow.com');

    const subject = `Quick check needed: Order ${payload.orderNumber} | ${rawBrand}`;
    const htmlContent = renderRodrowShell({
      brand,
      eyebrow: `Order ${payload.orderNumber}`,
      statusLabel: 'On Hold',
      statusTone: 'amber',
      branding: {
        ...branding,
        ...(payload.supportPhone ? { supportPhone: payload.supportPhone } : {}),
        ...(payload.supportEmail ? { supportEmail: payload.supportEmail } : {}),
      },
      footerReason: `Action needed on order ${payload.orderNumber}.`,
      bodyHtml: `
        <h1 style="margin:0 0 10px;font-size:22px;line-height:1.25;font-weight:700;color:#081B33;letter-spacing:-0.3px;">
          A quick pause on your order.
        </h1>
        <p style="margin:0;font-size:14.5px;color:#475569;line-height:1.65;">
          Hi ${toName}, we're holding order <strong style="color:#081B33;">#${orderNumber}</strong> for a moment so we can verify details before handing it to the courier.
        </p>
        ${renderOrderProgressHtml('hold')}
        <div style="background:#FFFBEB;border:1px solid #FDE68A;border-radius:12px;padding:16px 18px;margin-bottom:20px;font-size:13.5px;color:#78350F;line-height:1.65;">
          <div><strong>Note from our team:</strong> ${holdReason}</div>
          <div style="margin-top:4px;"><strong>Order value:</strong> <span style="font-variant-numeric:tabular-nums;">${formatBdtEmail(payload.total)}</span> &middot; ${paymentLabel}</div>
        </div>
        <table role="presentation" style="width:100%;border-collapse:collapse;border-top:1px solid #E2E8F0;border-bottom:1px solid #E2E8F0;">
          <tbody>
            ${itemRowsHtml}
          </tbody>
        </table>
        <p style="margin:18px 0 0;font-size:13px;color:#475569;line-height:1.65;">
          Just reply to this email or reach us at <strong style="color:#081B33;">${supportPhone}</strong> / <strong style="color:#081B33;">${supportEmail}</strong> and we'll get your parcel moving right away.
        </p>
      `,
    });
    const textContent = `Hi ${payload.toName || 'there'}, order ${payload.orderNumber} (${formatBdtEmail(payload.total)}) is temporarily on hold. Note: ${payload.holdReason}. Reply or reach ${payload.supportPhone || '+880 1700-000000'} / ${payload.supportEmail || 'support@rodrow.com'} to resume dispatch.`;
    return { subject, htmlContent, textContent };
  }

  if (payload.type === 'order_cancelled') {
    const orderNumber = escapeHtml(payload.orderNumber);
    const cancelReason = escapeHtml(
      payload.cancelReason || 'Cancelled per request or due to verification and stock checks.',
    );
    const paymentLabel = escapeHtml(formatPaymentLabel(payload.paymentMethod));
    const itemRowsHtml = renderItemRowsHtml(payload.items, siteBase, branding?.cdnBase);
    const supportPhone = escapeHtml(payload.supportPhone || branding?.supportPhone || '+880 1700-000000');
    const supportEmail = escapeHtml(payload.supportEmail || branding?.supportEmail || 'support@rodrow.com');
    const refundNote =
      payload.paymentMethod !== 'cod'
        ? 'If you sent money via bKash, Nagad, Rocket, or Upay, our team will verify and return any eligible amount within 24–48 hours.'
        : 'Since you chose Cash on Delivery, nothing was charged.';

    const subject = `Order ${payload.orderNumber} cancelled | ${rawBrand}`;
    const htmlContent = renderRodrowShell({
      brand,
      eyebrow: `Order ${payload.orderNumber}`,
      statusLabel: 'Cancelled',
      statusTone: 'rose',
      branding: {
        ...branding,
        ...(payload.supportPhone ? { supportPhone: payload.supportPhone } : {}),
        ...(payload.supportEmail ? { supportEmail: payload.supportEmail } : {}),
      },
      footerReason: `Cancellation notice for order ${payload.orderNumber}.`,
      bodyHtml: `
        <h1 style="margin:0 0 10px;font-size:22px;line-height:1.25;font-weight:700;color:#081B33;letter-spacing:-0.3px;">
          Your order has been cancelled.
        </h1>
        <p style="margin:0;font-size:14.5px;color:#475569;line-height:1.65;">
          Hi ${toName}, order <strong style="color:#081B33;">#${orderNumber}</strong> is now closed and will not be dispatched.
        </p>
        ${renderOrderProgressHtml('cancelled')}
        <div style="background:#FFF1F2;border:1px solid #FECDD3;border-radius:12px;padding:16px 18px;margin-bottom:20px;font-size:13.5px;color:#881337;line-height:1.65;">
          <div><strong>Reason:</strong> ${cancelReason}</div>
          <div style="margin-top:4px;"><strong>Order value:</strong> <span style="font-variant-numeric:tabular-nums;">${formatBdtEmail(payload.total)}</span> &middot; ${paymentLabel}</div>
          <div style="margin-top:6px;font-size:12.5px;color:#9F1239;">${refundNote}</div>
        </div>
        <table role="presentation" style="width:100%;border-collapse:collapse;border-top:1px solid #E2E8F0;border-bottom:1px solid #E2E8F0;">
          <tbody>
            ${itemRowsHtml}
          </tbody>
        </table>
        <p style="margin:18px 0 0;font-size:13px;color:#475569;line-height:1.65;">
          Need to reorder or ask a question? Contact <strong style="color:#081B33;">${supportPhone}</strong> or <strong style="color:#081B33;">${supportEmail}</strong>.
        </p>
      `,
    });
    const textContent = `Hi ${payload.toName || 'there'}, your ${rawBrand} order ${payload.orderNumber} (${formatBdtEmail(payload.total)}) has been cancelled. Reason: ${payload.cancelReason}. ${refundNote}`;
    return { subject, htmlContent, textContent };
  }

  if (payload.type === 'custom_manual') {
    const cleanSubject = (payload.subject || '').trim() || `Note regarding your order`;
    const headline = escapeHtml((payload.headline || '').trim() || cleanSubject);
    const badgeText = (payload.badgeText || '').trim().toUpperCase().slice(0, 24);
    const orderNumber = payload.orderNumber?.trim() ? payload.orderNumber.trim() : '';
    const paragraphsHtml = String(payload.message || '')
      .split(/\n{2,}/)
      .map((block) => block.trim())
      .filter(Boolean)
      .map((block) => {
        const lines = block.split('\n').map((line) => escapeHtml(line)).join('<br />');
        return `<p style="margin:0 0 14px;font-size:14.5px;color:#334155;line-height:1.7;">${lines}</p>`;
      })
      .join('');

    const rawCtaUrl = (payload.ctaUrl || '').trim();
    const safeCtaUrl = sanitizeHttpUrl(rawCtaUrl);
    const safeCtaLabel = (payload.ctaLabel || 'Open Store').trim();

    const htmlContent = renderRodrowShell({
      brand,
      eyebrow: orderNumber ? `Order ${orderNumber}` : undefined,
      statusLabel: badgeText || undefined,
      statusTone: 'orange',
      branding,
      footerReason: orderNumber ? `Follow-up note regarding order ${orderNumber}.` : `A personal note from our team in Dhaka.`,
      bodyHtml: `
        <h1 style="margin:0 0 14px;font-size:22px;line-height:1.25;font-weight:700;color:#081B33;letter-spacing:-0.3px;">
          ${headline}
        </h1>
        <p style="margin:0 0 14px;font-size:14.5px;font-weight:600;color:#081B33;">Hi ${toName},</p>
        ${paragraphsHtml || '<p style="margin:0 0 14px;font-size:14.5px;color:#334155;line-height:1.7;">We wanted to check in regarding your order.</p>'}
        ${
          orderNumber
            ? `<div style="background:#F8FAFC;border-radius:10px;padding:12px 16px;margin:16px 0 4px;font-size:13px;color:#475569;">Reference order: <strong style="color:#081B33;font-variant-numeric:tabular-nums;">${escapeHtml(orderNumber)}</strong></div>`
            : ''
        }
        ${safeCtaUrl ? renderPrimaryButtonHtml(safeCtaLabel, safeCtaUrl, 'orange') : ''}
        <p style="margin:24px 0 0;font-size:13.5px;color:#64748B;">
          Warm regards,<br /><strong style="color:#081B33;">The ${brand} Team</strong>
        </p>
      `,
    });
    const textContent = `Hi ${payload.toName || 'there'},\n\n${payload.message}${orderNumber ? `\nReference order: ${orderNumber}` : ''}${safeCtaUrl ? `\n${safeCtaLabel}: ${rawCtaUrl}` : ''}\n\n— The ${rawBrand} Team`;
    return { subject: `${cleanSubject} | ${rawBrand}`, htmlContent, textContent };
  }

  if (payload.type === 'password_reset_notice') {
    const requestedAt = escapeHtml(payload.requestedAt || new Date().toISOString());
    const subject = `Password reset requested | ${rawBrand}`;
    const htmlContent = renderRodrowShell({
      brand,
      eyebrow: 'Account Security',
      statusLabel: 'Security',
      statusTone: 'navy',
      branding,
      footerReason: `Security alert for your ${rawBrand} sign-in.`,
      bodyHtml: `
        <h1 style="margin:0 0 10px;font-size:22px;line-height:1.25;font-weight:700;color:#081B33;letter-spacing:-0.3px;">
          Password reset requested.
        </h1>
        <p style="margin:0 0 16px;font-size:14.5px;color:#475569;line-height:1.65;">
          Hi ${toName}, someone asked to reset the password on your ${brand} account at <strong style="color:#081B33;">${requestedAt}</strong>.
        </p>
        <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:16px 18px;font-size:13.5px;color:#334155;line-height:1.65;">
          Open the verification link from our separate authentication email to set a new password. If this wasn't you, ignore this message &mdash; your password stays untouched.
        </div>
      `,
    });
    const textContent = `Hi ${payload.toName || 'there'}, a password reset was requested for your ${rawBrand} account at ${payload.requestedAt}.`;
    return { subject, htmlContent, textContent };
  }

  if (payload.type === 'email_change_alert') {
    const previousEmail = escapeHtml(payload.previousEmail || '');
    const newEmail = escapeHtml(payload.newEmail || '');
    const requestedAt = escapeHtml(payload.requestedAt || new Date().toISOString());
    const subject = `Confirm your email update | ${rawBrand}`;
    const htmlContent = renderRodrowShell({
      brand,
      eyebrow: 'Account Security',
      statusLabel: 'Email Update',
      statusTone: 'navy',
      branding,
      footerReason: `Sent because an email update was initiated on your account.`,
      bodyHtml: `
        <h1 style="margin:0 0 10px;font-size:22px;line-height:1.25;font-weight:700;color:#081B33;letter-spacing:-0.3px;">
          Confirm your email update.
        </h1>
        <p style="margin:0 0 16px;font-size:14.5px;color:#475569;line-height:1.65;">
          Hi ${toName}, an email change was requested for your ${brand} account on <strong style="color:#081B33;">${requestedAt}</strong>.
        </p>
        <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:16px 18px;margin-bottom:16px;font-size:13.5px;color:#081B33;line-height:1.75;">
          <div><span style="color:#64748B;">Current:</span> <strong>${previousEmail}</strong></div>
          <div><span style="color:#64748B;">Requested:</span> <strong style="color:#FF5500;">${newEmail}</strong></div>
        </div>
        <p style="margin:0;font-size:13px;color:#475569;line-height:1.65;">
          Tap the verification link sent to your new inbox to finish switching. Didn't make this request? Reset your password right away.
        </p>
      `,
    });
    const textContent = `Hi ${payload.toName || 'there'}, an email change from ${payload.previousEmail} to ${payload.newEmail} was requested at ${payload.requestedAt}.`;
    return { subject, htmlContent, textContent };
  }

  if (payload.type === 'verify_email') {
    const safeActionUrl = sanitizeHttpUrl(payload.actionUrl) || `${siteBase}/account`;
    const subject = `Confirm your email address | ${rawBrand}`;
    const htmlContent = renderRodrowShell({
      brand,
      eyebrow: 'Account Setup',
      statusLabel: 'Verify Email',
      statusTone: 'orange',
      branding,
      footerReason: `Sent because an account was created at ${rawBrand} with this email address.`,
      bodyHtml: `
        <h1 style="margin:0 0 10px;font-size:22px;line-height:1.25;font-weight:700;color:#081B33;letter-spacing:-0.3px;">
          One quick click to get started.
        </h1>
        <p style="margin:0 0 16px;font-size:14.5px;color:#475569;line-height:1.65;">
          Hi ${toName}, thanks for joining ${brand}. Confirm your email address below so you can place orders, track deliveries live, and save addresses.
        </p>
        ${renderPrimaryButtonHtml('Verify Email Address', safeActionUrl, 'orange')}
        <p style="margin:18px 0 0;font-size:12.5px;color:#64748B;line-height:1.6;">
          If the button doesn&apos;t open, copy and paste this link into your browser:<br />
          <a href="${escapeHtml(safeActionUrl)}" style="color:#FF5500;word-break:break-all;text-decoration:none;">${escapeHtml(safeActionUrl)}</a>
        </p>
        <p style="margin:14px 0 0;font-size:12px;color:#94A3B8;line-height:1.6;">
          Didn&apos;t sign up for ${brand}? You can safely ignore this email.
        </p>
      `,
    });
    const textContent = `Hi ${payload.toName || 'there'}, confirm your ${rawBrand} email address by visiting: ${safeActionUrl}`;
    return { subject, htmlContent, textContent };
  }

  if (payload.type === 'password_reset') {
    const safeActionUrl = sanitizeHttpUrl(payload.actionUrl) || `${siteBase}/login`;
    const subject = `Reset your password | ${rawBrand}`;
    const htmlContent = renderRodrowShell({
      brand,
      eyebrow: 'Security Request',
      statusLabel: 'Reset Password',
      statusTone: 'navy',
      branding,
      footerReason: `Sent because a password reset was requested for your ${rawBrand} account.`,
      bodyHtml: `
        <h1 style="margin:0 0 10px;font-size:22px;line-height:1.25;font-weight:700;color:#081B33;letter-spacing:-0.3px;">
          Choose a new password.
        </h1>
        <p style="margin:0 0 16px;font-size:14.5px;color:#475569;line-height:1.65;">
          Hi ${toName}, we received a request to reset your ${brand} password. Click the button below to set a new password securely.
        </p>
        ${renderPrimaryButtonHtml('Reset Password', safeActionUrl, 'navy')}
        <p style="margin:18px 0 0;font-size:12.5px;color:#64748B;line-height:1.6;">
          If the button doesn&apos;t work, paste this link into your browser:<br />
          <a href="${escapeHtml(safeActionUrl)}" style="color:#FF5500;word-break:break-all;text-decoration:none;">${escapeHtml(safeActionUrl)}</a>
        </p>
        <p style="margin:14px 0 0;font-size:12px;color:#94A3B8;line-height:1.6;">
          If you didn&apos;t request a password reset, ignore this message — your current password stays unchanged.
        </p>
      `,
    });
    const textContent = `Hi ${payload.toName || 'there'}, reset your ${rawBrand} password here: ${safeActionUrl}`;
    return { subject, htmlContent, textContent };
  }

  if (payload.type === 'email_change') {
    const previousEmail = escapeHtml(payload.previousEmail);
    const newEmail = escapeHtml(payload.newEmail);
    const safeActionUrl = sanitizeHttpUrl(payload.actionUrl) || `${siteBase}/account`;
    const subject = `Confirm your new email address | ${rawBrand}`;
    const htmlContent = renderRodrowShell({
      brand,
      eyebrow: 'Account Security',
      statusLabel: 'Confirm Change',
      statusTone: 'amber',
      branding,
      footerReason: `Sent to confirm an email address update on your ${rawBrand} account.`,
      bodyHtml: `
        <h1 style="margin:0 0 10px;font-size:22px;line-height:1.25;font-weight:700;color:#081B33;letter-spacing:-0.3px;">
          Approve your email update.
        </h1>
        <p style="margin:0 0 16px;font-size:14.5px;color:#475569;line-height:1.65;">
          Hi ${toName}, confirm the switch below to start signing in to ${brand} with your new email address.
        </p>
        <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:16px 18px;margin-bottom:16px;font-size:13.5px;color:#081B33;line-height:1.75;">
          <div><span style="color:#64748B;">Previous:</span> <strong>${previousEmail}</strong></div>
          <div><span style="color:#64748B;">New email:</span> <strong style="color:#FF5500;">${newEmail}</strong></div>
        </div>
        ${renderPrimaryButtonHtml('Confirm New Email', safeActionUrl, 'orange')}
        <p style="margin:18px 0 0;font-size:12px;color:#94A3B8;line-height:1.6;">
          Didn&apos;t request this update? Do not click the link and secure your account right away.
        </p>
      `,
    });
    const textContent = `Hi ${payload.toName || 'there'}, confirm changing your ${rawBrand} email from ${payload.previousEmail} to ${payload.newEmail}: ${safeActionUrl}`;
    return { subject, htmlContent, textContent };
  }

  if (payload.type === 'test_email') {
    const sentAt = escapeHtml(payload.sentAt || new Date().toISOString());
    const triggeredBy = escapeHtml(payload.triggeredBy || 'Admin Console');
    const recipient = escapeHtml(payload.toEmail);
    const subject = `Email delivery check | ${rawBrand}`;
    const htmlContent = renderRodrowShell({
      brand,
      eyebrow: 'Store Diagnostics',
      statusLabel: 'Delivered',
      statusTone: 'emerald',
      branding,
      footerReason: `Triggered manually from your store admin console.`,
      bodyHtml: `
        <h1 style="margin:0 0 10px;font-size:22px;line-height:1.25;font-weight:700;color:#081B33;letter-spacing:-0.3px;">
          Your inbox is connected.
        </h1>
        <p style="margin:0 0 18px;font-size:14.5px;color:#475569;line-height:1.65;">
          Hi ${toName}, outgoing mail for ${brand} is working smoothly. Order receipts, shipping updates, and customer follow-ups will arrive looking just like this.
        </p>
        <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:16px 18px;font-size:13px;color:#334155;line-height:1.8;">
          <div><strong style="color:#081B33;">Recipient:</strong> ${recipient}</div>
          <div><strong style="color:#081B33;">Triggered by:</strong> ${triggeredBy}</div>
          <div><strong style="color:#081B33;">Timestamp:</strong> ${sentAt}</div>
        </div>
      `,
    });
    const textContent = `${rawBrand} email delivery check succeeded for ${payload.toEmail} at ${payload.sentAt}.`;
    return { subject, htmlContent, textContent };
  }

  const subject = `Glad you're here | ${rawBrand}`;
  const htmlContent = renderRodrowShell({
    brand,
    eyebrow: 'New Account',
    statusLabel: 'Welcome',
    statusTone: 'orange',
    branding,
    footerReason: `Sent because you just created an account with ${rawBrand}.`,
    bodyHtml: `
      <h1 style="margin:0 0 10px;font-size:22px;line-height:1.25;font-weight:700;color:#081B33;letter-spacing:-0.3px;">
        Glad you're here, ${toName}.
      </h1>
      <p style="margin:0 0 16px;font-size:14.5px;color:#475569;line-height:1.65;">
        Your ${brand} account is ready. Built for everyday carry, clean tech, and breathable essentials &mdash; delivered across all 64 districts with bKash, Nagad, Rocket, Upay, or Cash on Delivery.
      </p>
      <div style="background:#F8FAFC;border-radius:12px;padding:16px 18px;font-size:13px;color:#334155;line-height:1.75;">
        <div><strong style="color:#081B33;">Fast Dispatch:</strong> Inside Dhaka within 24–48 hours</div>
        <div><strong style="color:#081B33;">Easy Tracking:</strong> Live status anytime with your order ID</div>
        <div><strong style="color:#081B33;">7-Day Exchange:</strong> Hassle-free sizing &amp; defect replacement</div>
      </div>
      ${renderPrimaryButtonHtml('Explore the Shop', `${siteBase}/shop`, 'orange')}
    `,
  });
  const textContent = `Glad you're here, ${payload.toName || 'there'}! Your ${rawBrand} account is ready. Explore the shop: ${siteBase}/shop`;
  return { subject, htmlContent, textContent };
}

function mapOrderItemsForEmail(items: OrderItem[]): EmailOrderItemInput[] {
  return items.map((item) => ({
    name: item.name,
    ...(item.image ? { image: item.image } : {}),
    ...(item.variant ? { variant: item.variant } : {}),
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    lineTotal: item.lineTotal,
  }));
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
  couponCode?: string;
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
    ...(params.couponCode?.trim() ? { couponCode: params.couponCode.trim() } : {}),
    total: Number(params.total) || 0,
    district: params.district.trim(),
    address: params.address.trim(),
    phone: params.phone.trim(),
    items: mapOrderItemsForEmail(params.items),
  };
}

export function buildOrderInTransitEmailPayload(params: {
  toEmail: string;
  toName: string;
  orderNumber: string;
  statusLabel?: string;
  courierProvider?: string;
  trackingCode?: string;
  district: string;
  address: string;
  subtotal?: number;
  deliveryCharge?: number;
  codFee?: number;
  discount?: number;
  couponCode?: string;
  total: number;
  paymentMethod: PaymentMethodId;
  items: OrderItem[];
}): OrderInTransitEmailPayload {
  return {
    type: 'order_in_transit',
    toEmail: params.toEmail.trim(),
    toName: params.toName.trim() || 'RODROW Shopper',
    orderNumber: params.orderNumber.trim(),
    statusLabel: params.statusLabel?.trim() || 'Shipped',
    ...(params.courierProvider?.trim() ? { courierProvider: params.courierProvider.trim() } : {}),
    ...(params.trackingCode?.trim() ? { trackingCode: params.trackingCode.trim() } : {}),
    district: params.district.trim(),
    address: params.address.trim(),
    ...(typeof params.subtotal === 'number' ? { subtotal: params.subtotal } : {}),
    ...(typeof params.deliveryCharge === 'number' ? { deliveryCharge: params.deliveryCharge } : {}),
    ...(typeof params.codFee === 'number' ? { codFee: params.codFee } : {}),
    ...(typeof params.discount === 'number' ? { discount: params.discount } : {}),
    ...(params.couponCode?.trim() ? { couponCode: params.couponCode.trim() } : {}),
    total: Number(params.total) || 0,
    paymentMethod: params.paymentMethod,
    items: mapOrderItemsForEmail(params.items),
  };
}

export function buildOrderDeliveredEmailPayload(params: {
  toEmail: string;
  toName: string;
  orderNumber: string;
  district: string;
  subtotal?: number;
  deliveryCharge?: number;
  codFee?: number;
  discount?: number;
  couponCode?: string;
  total: number;
  paymentMethod: PaymentMethodId;
  items: OrderItem[];
}): OrderDeliveredEmailPayload {
  return {
    type: 'order_delivered',
    toEmail: params.toEmail.trim(),
    toName: params.toName.trim() || 'RODROW Shopper',
    orderNumber: params.orderNumber.trim(),
    district: params.district.trim(),
    ...(typeof params.subtotal === 'number' ? { subtotal: params.subtotal } : {}),
    ...(typeof params.deliveryCharge === 'number' ? { deliveryCharge: params.deliveryCharge } : {}),
    ...(typeof params.codFee === 'number' ? { codFee: params.codFee } : {}),
    ...(typeof params.discount === 'number' ? { discount: params.discount } : {}),
    ...(params.couponCode?.trim() ? { couponCode: params.couponCode.trim() } : {}),
    total: Number(params.total) || 0,
    paymentMethod: params.paymentMethod,
    items: mapOrderItemsForEmail(params.items),
  };
}

export function buildOrderOnHoldEmailPayload(params: {
  toEmail: string;
  toName: string;
  orderNumber: string;
  holdReason: string;
  total: number;
  paymentMethod: PaymentMethodId;
  supportPhone?: string;
  supportEmail?: string;
  items: OrderItem[];
}): OrderOnHoldEmailPayload {
  return {
    type: 'order_on_hold',
    toEmail: params.toEmail.trim(),
    toName: params.toName.trim() || 'RODROW Shopper',
    orderNumber: params.orderNumber.trim(),
    holdReason:
      params.holdReason.trim() ||
      'We are verifying payment or delivery details before dispatching your order.',
    total: Number(params.total) || 0,
    paymentMethod: params.paymentMethod,
    ...(params.supportPhone?.trim() ? { supportPhone: params.supportPhone.trim() } : {}),
    ...(params.supportEmail?.trim() ? { supportEmail: params.supportEmail.trim() } : {}),
    items: mapOrderItemsForEmail(params.items),
  };
}

export function buildOrderCancelledEmailPayload(params: {
  toEmail: string;
  toName: string;
  orderNumber: string;
  cancelReason: string;
  total: number;
  paymentMethod: PaymentMethodId;
  paymentStatus?: string;
  supportPhone?: string;
  supportEmail?: string;
  items: OrderItem[];
}): OrderCancelledEmailPayload {
  return {
    type: 'order_cancelled',
    toEmail: params.toEmail.trim(),
    toName: params.toName.trim() || 'RODROW Shopper',
    orderNumber: params.orderNumber.trim(),
    cancelReason:
      params.cancelReason.trim() ||
      'Cancelled by store administration or per customer request.',
    total: Number(params.total) || 0,
    paymentMethod: params.paymentMethod,
    ...(params.paymentStatus ? { paymentStatus: params.paymentStatus } : {}),
    ...(params.supportPhone?.trim() ? { supportPhone: params.supportPhone.trim() } : {}),
    ...(params.supportEmail?.trim() ? { supportEmail: params.supportEmail.trim() } : {}),
    items: mapOrderItemsForEmail(params.items),
  };
}

export function buildCustomManualEmailPayload(params: {
  toEmail: string;
  toName?: string;
  subject: string;
  badgeText?: string;
  headline?: string;
  message: string;
  orderNumber?: string;
  ctaLabel?: string;
  ctaUrl?: string;
}): CustomManualEmailPayload {
  return {
    type: 'custom_manual',
    toEmail: params.toEmail.trim(),
    toName: params.toName?.trim() || 'RODROW Customer',
    subject: params.subject.trim() || 'Message from RODROW',
    ...(params.badgeText?.trim() ? { badgeText: params.badgeText.trim() } : {}),
    headline: params.headline?.trim() || params.subject.trim() || 'Store Update',
    message: params.message.trim(),
    ...(params.orderNumber?.trim() ? { orderNumber: params.orderNumber.trim() } : {}),
    ...(params.ctaLabel?.trim() ? { ctaLabel: params.ctaLabel.trim() } : {}),
    ...(params.ctaUrl?.trim() ? { ctaUrl: params.ctaUrl.trim() } : {}),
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

export function buildVerifyEmailPayload(params: {
  toEmail: string;
  toName?: string;
  actionUrl: string;
}): VerifyEmailPayload {
  return {
    type: 'verify_email',
    toEmail: params.toEmail.trim(),
    toName: params.toName?.trim() || 'RODROW Shopper',
    actionUrl: params.actionUrl.trim(),
  };
}

export function buildPasswordResetLinkPayload(params: {
  toEmail: string;
  toName?: string;
  actionUrl: string;
}): PasswordResetLinkPayload {
  return {
    type: 'password_reset',
    toEmail: params.toEmail.trim(),
    toName: params.toName?.trim() || 'RODROW Customer',
    actionUrl: params.actionUrl.trim(),
  };
}

export function buildEmailChangeLinkPayload(params: {
  toEmail: string;
  toName?: string;
  previousEmail: string;
  newEmail: string;
  actionUrl: string;
}): EmailChangeLinkPayload {
  return {
    type: 'email_change',
    toEmail: params.toEmail.trim(),
    toName: params.toName?.trim() || 'RODROW Customer',
    previousEmail: params.previousEmail.trim(),
    newEmail: params.newEmail.trim(),
    actionUrl: params.actionUrl.trim(),
  };
}

export function buildTestEmailPayload(params: {
  toEmail: string;
  toName?: string;
  triggeredBy?: string;
}): TestEmailPayload {
  return {
    type: 'test_email',
    toEmail: params.toEmail.trim(),
    toName: params.toName?.trim() || 'RODROW Admin',
    triggeredBy: params.triggeredBy?.trim() || 'Admin Settings',
    sentAt: new Date().toISOString(),
  };
}

export interface EmailTemplateMeta {
  type: TransactionalEmailType;
  label: string;
  category: 'Orders' | 'Account' | 'Admin';
  description: string;
  createSamplePayload: (params: {
    toEmail: string;
    toName?: string;
    orderNumber?: string;
    note?: string;
    courierProvider?: string;
    trackingCode?: string;
    triggeredBy?: string;
  }) => TransactionalEmailPayload;
}

const SAMPLE_ITEMS: OrderItem[] = [
  {
    productId: 'sample-watch',
    name: 'RODROW Pulse AMOLED Smartwatch',
    image: '/src/assets/images/product_smartwatch_pro_1797511595020.jpg',
    variant: 'Matte Black',
    unitPrice: 2490,
    quantity: 1,
    lineTotal: 2490,
  },
];

export function getEmailTemplateCatalog(): EmailTemplateMeta[] {
  return [
    {
      type: 'order_confirmation',
      label: 'Order Confirmation',
      category: 'Orders',
      description: 'Sent automatically right after checkout with product thumbnails, discount details, and COD/Send Money totals.',
      createSamplePayload: ({ toEmail, toName }) =>
        buildOrderConfirmationEmailPayload({
          toEmail,
          toName: toName || 'Tanvir Ahmed',
          orderNumber: 'RDR-104281',
          paymentMethod: 'cod',
          subtotal: 2490,
          deliveryCharge: 60,
          codFee: 5,
          discount: 249,
          couponCode: 'RODROW10',
          total: 2306,
          district: 'Dhaka',
          address: 'House 14, Road 11, Banani',
          phone: '01712345678',
          items: SAMPLE_ITEMS,
        }),
    },
    {
      type: 'order_in_transit',
      label: 'Order Shipped / In Transit',
      category: 'Orders',
      description: 'Sent when an order moves to Shipped or Out for Delivery with Track button, courier, consignment ID, and item cards.',
      createSamplePayload: ({ toEmail, toName, orderNumber, courierProvider, trackingCode }) =>
        buildOrderInTransitEmailPayload({
          toEmail,
          toName: toName || 'Tanvir Ahmed',
          orderNumber: orderNumber || 'RDR-104281',
          statusLabel: 'Shipped',
          courierProvider: courierProvider || 'Pathao',
          trackingCode: trackingCode || 'PT-998812',
          district: 'Dhaka',
          address: 'House 14, Road 11, Banani',
          subtotal: 2490,
          deliveryCharge: 60,
          discount: 249,
          couponCode: 'RODROW10',
          total: 2301,
          paymentMethod: 'bkash',
          items: SAMPLE_ITEMS,
        }),
    },
    {
      type: 'order_delivered',
      label: 'Order Delivered',
      category: 'Orders',
      description: 'Sent once an order is marked Delivered with full item summary and review invite.',
      createSamplePayload: ({ toEmail, toName, orderNumber }) =>
        buildOrderDeliveredEmailPayload({
          toEmail,
          toName: toName || 'Tanvir Ahmed',
          orderNumber: orderNumber || 'RDR-104281',
          district: 'Dhaka',
          subtotal: 2490,
          deliveryCharge: 60,
          codFee: 5,
          discount: 249,
          couponCode: 'RODROW10',
          total: 2306,
          paymentMethod: 'cod',
          items: SAMPLE_ITEMS,
        }),
    },
    {
      type: 'order_on_hold',
      label: 'Order On Hold',
      category: 'Orders',
      description: 'Sent when an order is paused for TrxID verification, address confirmation, or stock check.',
      createSamplePayload: ({ toEmail, toName, orderNumber, note }) =>
        buildOrderOnHoldEmailPayload({
          toEmail,
          toName: toName || 'Tanvir Ahmed',
          orderNumber: orderNumber || 'RDR-104281',
          holdReason:
            note || 'Please confirm your bKash TrxID or alternative phone number so we can dispatch your parcel.',
          total: 2555,
          paymentMethod: 'bkash',
          items: SAMPLE_ITEMS,
        }),
    },
    {
      type: 'order_cancelled',
      label: 'Order Cancelled',
      category: 'Orders',
      description: 'Sent when an order is cancelled with an optional cancellation reason and refund guidance.',
      createSamplePayload: ({ toEmail, toName, orderNumber, note }) =>
        buildOrderCancelledEmailPayload({
          toEmail,
          toName: toName || 'Tanvir Ahmed',
          orderNumber: orderNumber || 'RDR-104281',
          cancelReason:
            note || 'Cancelled as requested before courier pickup.',
          total: 2555,
          paymentMethod: 'nagad',
          items: SAMPLE_ITEMS,
        }),
    },
    {
      type: 'email_change_alert',
      label: 'Email Change Alert',
      category: 'Account',
      description: 'Security notification sent to both old and new email addresses when a user requests an email change.',
      createSamplePayload: ({ toEmail, toName }) =>
        buildEmailChangeAlertPayload({
          toEmail,
          toName: toName || 'Tanvir Ahmed',
          previousEmail: toEmail,
          newEmail: 'updated-address@example.com',
        }),
    },
    {
      type: 'password_reset_notice',
      label: 'Password Reset Notice',
      category: 'Account',
      description: 'Branded security receipt sent alongside Firebase Auth password reset emails.',
      createSamplePayload: ({ toEmail, toName }) =>
        buildPasswordResetNoticePayload({
          toEmail,
          toName: toName || 'Tanvir Ahmed',
        }),
    },
    {
      type: 'verify_email',
      label: 'Email Verification (Action Link)',
      category: 'Account',
      description: 'Branded signup verification email containing the one-click confirmation button.',
      createSamplePayload: ({ toEmail, toName }) =>
        buildVerifyEmailPayload({
          toEmail,
          toName: toName || 'Tanvir Ahmed',
          actionUrl: 'https://rodrow.com/account?verify=sample',
        }),
    },
    {
      type: 'password_reset',
      label: 'Password Reset (Action Link)',
      category: 'Account',
      description: 'Branded password reset email featuring a prominent reset button and fallback URL.',
      createSamplePayload: ({ toEmail, toName }) =>
        buildPasswordResetLinkPayload({
          toEmail,
          toName: toName || 'Tanvir Ahmed',
          actionUrl: 'https://rodrow.com/login?reset=sample',
        }),
    },
    {
      type: 'email_change',
      label: 'Email Change (Action Link)',
      category: 'Account',
      description: 'Side-by-side previous and new email confirmation template with one-click approval button.',
      createSamplePayload: ({ toEmail, toName }) =>
        buildEmailChangeLinkPayload({
          toEmail,
          toName: toName || 'Tanvir Ahmed',
          previousEmail: toEmail,
          newEmail: 'updated-address@example.com',
          actionUrl: 'https://rodrow.com/account?emailChange=sample',
        }),
    },
    {
      type: 'welcome_notice',
      label: 'Welcome Notice',
      category: 'Account',
      description: 'Greeting email sent automatically through Brevo when a new shopper signs up.',
      createSamplePayload: ({ toEmail, toName }) => ({
        type: 'welcome_notice',
        toEmail: toEmail.trim(),
        toName: toName?.trim() || 'Tanvir Ahmed',
      }),
    },
    {
      type: 'custom_manual',
      label: 'Manual Custom Email',
      category: 'Admin',
      description: 'Clean personal email template for customer follow-ups, special updates, and order coordination.',
      createSamplePayload: ({ toEmail, toName, orderNumber, note }) =>
        buildCustomManualEmailPayload({
          toEmail,
          toName: toName || 'Tanvir Ahmed',
          subject: 'Quick note about your order',
          badgeText: 'NOTE',
          headline: 'A quick update on your order',
          message:
            note ||
            'Just checking in regarding your recent order. We are ready to pack and hand it to our courier as soon as you confirm.\n\nReply anytime or drop us a line on WhatsApp if anything changed.',
          orderNumber: orderNumber || 'RDR-104281',
          ctaLabel: 'Track Your Order',
          ctaUrl: 'https://rodrow.com/track',
        }),
    },
    {
      type: 'test_email',
      label: 'Brevo Connection Test',
      category: 'Admin',
      description: 'Diagnostics email confirming your Brevo v3 API key and verified sender configuration work properly.',
      createSamplePayload: ({ toEmail, toName, triggeredBy }) =>
        buildTestEmailPayload({
          toEmail,
          toName: toName || 'RODROW Admin',
          triggeredBy: triggeredBy || 'Email Template Tester',
        }),
    },
  ];
}

export async function sendTransactionalEmail(
  brevoConfig: BrevoRuntimeOptions | undefined,
  payload: TransactionalEmailPayload,
  options?: {
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  },
): Promise<SendEmailResult> {
  if (brevoConfig?.enabled === false) {
    return { sent: false, skipped: true, reason: 'Brevo transactional email is disabled in Store Settings' };
  }

  if (!isDeliverableCustomerEmail(payload.toEmail)) {
    return { sent: false, skipped: true, reason: 'Recipient email is not deliverable' };
  }

  const envCfg = getBrevoEnvConfig();
  const apiKey = normalizeBrevoApiKey(brevoConfig?.apiKey ?? envCfg.apiKey);
  const senderEmail = normalizeBrevoSenderEmail(brevoConfig?.senderEmail || envCfg.senderEmail);
  const senderName = (brevoConfig?.senderName || envCfg.senderName || 'RODROW').trim();

  if (!apiKey || !BASIC_EMAIL_REGEX.test(senderEmail)) {
    return { sent: false, skipped: true, reason: 'Brevo API key or sender email is not configured' };
  }

  const keyDiag = getBrevoKeyDiagnostics(apiKey);
  if (keyDiag.format === 'smtp_key') {
    return {
      sent: false,
      skipped: false,
      reason:
        'Wrong Brevo key type: BREVO_API_KEY is an SMTP key (xsmtpsib-...). Create an API v3 key starting with "xkeysib-" under Brevo → SMTP & API → API Keys.',
    };
  }
  if (keyDiag.format === 'masked') {
    return {
      sent: false,
      skipped: false,
      reason:
        'Masked Brevo API key detected. Generate a new v3 API key (xkeysib-...) in Brevo → SMTP & API → API Keys and copy the complete key.',
    };
  }

  const fetchFn = options?.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);
  if (!fetchFn) {
    return { sent: false, skipped: true, reason: 'Fetch API unavailable' };
  }

  const { subject, htmlContent, textContent } = renderBrevoEmailContent(payload, senderName, {
    siteUrl: brevoConfig?.siteUrl,
    logoUrl: brevoConfig?.logoUrl,
    cdnBase: brevoConfig?.cdnBase,
    supportPhone: brevoConfig?.supportPhone,
    supportEmail: brevoConfig?.supportEmail,
    supportAddress: brevoConfig?.supportAddress,
  });

  const candidateSupport = normalizeBrevoSenderEmail(brevoConfig?.supportEmail || '');
  const senderDomain = senderEmail.split('@')[1]?.toLowerCase() || '';
  const isUnconfiguredDefaultSupport =
    candidateSupport === 'support@rodrow.com' && senderDomain !== 'rodrow.com';
  const replyToEmail =
    candidateSupport && isDeliverableCustomerEmail(candidateSupport) && !isUnconfiguredDefaultSupport
      ? candidateSupport
      : senderEmail;

  const timeoutMs = options?.timeoutMs ?? 10000;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const response = await fetchFn(BREVO_SMTP_ENDPOINT, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'api-key': apiKey,
      },
      body: JSON.stringify({
        sender: {
          name: senderName,
          email: senderEmail,
        },
        replyTo: {
          name: senderName,
          email: replyToEmail,
        },
        to: [
          {
            email: payload.toEmail.trim(),
            name: (payload.toName || 'Customer').trim().slice(0, 100),
          },
        ],
        subject,
        htmlContent,
        textContent,
      }),
      ...(controller ? { signal: controller.signal } : {}),
    });

    if (!response.ok) {
      let detail = '';
      let errMessage = '';
      try {
        const errBody = (await response.json()) as { message?: string; code?: string };
        if (errBody?.message) {
          errMessage = errBody.message;
          detail = ` (${errBody.message})`;
        }
      } catch {
        // ignore non-JSON body
      }

      if (response.status === 401 && /key not found/i.test(errMessage)) {
        return {
          sent: false,
          skipped: false,
          reason:
            'Brevo responded with HTTP 401 (Key not found). Verify BREVO_API_KEY is an active Brevo v3 API key starting with "xkeysib-" (from SMTP & API → API Keys, not SMTP or MCP), without extra quotes or deleted keys.',
        };
      }

      if (response.status === 401 && /ip|unrecognised/i.test(errMessage)) {
        return {
          sent: false,
          skipped: false,
          reason: `Brevo blocked the server IP (${errMessage}). Disable "Authorized IPs" in Brevo → Security → Authorized IPs or add the server IP to the allowlist.`,
        };
      }

      if (response.status === 400 && /sender/i.test(errMessage)) {
        return {
          sent: false,
          skipped: false,
          reason: `Brevo rejected sender "${senderEmail}" (${errMessage}). Verify this email in Brevo → Senders, Domains & Dedicated IPs → Senders.`,
        };
      }

      return {
        sent: false,
        skipped: false,
        reason: `Brevo responded with HTTP ${response.status}${detail}`,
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
