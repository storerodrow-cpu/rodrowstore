import {
  getBrevoEnvConfig,
  getBrevoKeyDiagnostics,
  normalizeBrevoApiKey,
  normalizeBrevoSenderEmail,
} from './env';
import type { OrderItem, PaymentMethodId } from '../types/store';

const BREVO_SMTP_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';

export type TransactionalEmailType =
  | 'order_confirmation'
  | 'order_in_transit'
  | 'order_delivered'
  | 'order_on_hold'
  | 'order_cancelled'
  | 'password_reset_notice'
  | 'email_change_alert'
  | 'welcome_notice'
  | 'custom_manual'
  | 'test_email';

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
  total: number;
  paymentMethod: PaymentMethodId;
  items: Array<{
    name: string;
    variant?: string;
    quantity: number;
    lineTotal: number;
  }>;
}

export interface OrderDeliveredEmailPayload {
  type: 'order_delivered';
  toEmail: string;
  toName: string;
  orderNumber: string;
  district: string;
  total: number;
  paymentMethod: PaymentMethodId;
  items: Array<{
    name: string;
    variant?: string;
    quantity: number;
    lineTotal: number;
  }>;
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
  items: Array<{
    name: string;
    variant?: string;
    quantity: number;
    lineTotal: number;
  }>;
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
  items: Array<{
    name: string;
    variant?: string;
    quantity: number;
    lineTotal: number;
  }>;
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
  | EmailChangeAlertPayload
  | WelcomeNoticePayload
  | CustomManualEmailPayload
  | TestEmailPayload;

export interface BrevoRuntimeOptions {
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

function renderItemRowsHtml(
  items: Array<{ name: string; variant?: string; quantity: number; lineTotal: number }>,
): string {
  return items
    .slice(0, 25)
    .map((item) => {
      const name = escapeHtml(item.name);
      const variant = item.variant ? ` <span style="color:#64748b;">(${escapeHtml(item.variant)})</span>` : '';
      const qty = Math.max(1, Number(item.quantity) || 1);
      const lineTotal = formatBdtEmail(item.lineTotal);
      return `
        <tr>
          <td style="padding:10px 10px;border-bottom:1px solid #e2e8f0;color:#081B33;font-size:13px;">${name}${variant}</td>
          <td style="padding:10px 10px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:13px;text-align:center;">${qty}</td>
          <td style="padding:10px 10px;border-bottom:1px solid #e2e8f0;color:#081B33;font-size:13px;text-align:right;font-family:monospace;font-weight:600;">${lineTotal}</td>
        </tr>
      `;
    })
    .join('');
}

function renderRodrowShell(params: {
  brand: string;
  headerSubtitle: string;
  badgeText: string;
  badgeTone: 'orange' | 'emerald' | 'navy' | 'amber' | 'rose';
  bodyHtml: string;
}): string {
  const badgeStyles =
    params.badgeTone === 'emerald'
      ? 'background:#ecfdf5;border:1px solid #a7f3d0;color:#047857;'
      : params.badgeTone === 'navy'
        ? 'background:#eff6ff;border:1px solid #bfdbfe;color:#1e3a8a;'
        : params.badgeTone === 'amber'
          ? 'background:#fffbeb;border:1px solid #fde68a;color:#b45309;'
          : params.badgeTone === 'rose'
            ? 'background:#fff1f2;border:1px solid #fecdd3;color:#be123c;'
            : 'background:#fff7ed;border:1px solid #fed7aa;color:#c2410c;';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
</head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#081B33;">
  <div style="background:#f8fafc;padding:24px 12px;">
    <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;">
      <div style="background:#081B33;padding:22px 24px;border-bottom:4px solid #FF5500;">
        <table style="width:100%;border-collapse:collapse;">
          <tr>
            <td>
              <div style="font-size:21px;font-weight:800;letter-spacing:1.2px;color:#ffffff;">${params.brand}</div>
              <div style="font-size:12px;color:#cbd5e1;margin-top:4px;">${params.headerSubtitle}</div>
            </td>
            <td style="text-align:right;vertical-align:middle;">
              <span style="display:inline-block;padding:5px 10px;border-radius:6px;font-size:11px;font-weight:700;letter-spacing:0.4px;${badgeStyles}">${params.badgeText}</span>
            </td>
          </tr>
        </table>
      </div>
      <div style="padding:24px;">
        ${params.bodyHtml}
      </div>
      <div style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:16px 24px;font-size:11px;color:#64748b;line-height:1.5;">
        <div style="font-weight:700;color:#081B33;margin-bottom:2px;">${params.brand} Bangladesh</div>
        <div>Nationwide delivery across 64 districts · Send Money (bKash, Nagad, Rocket, Upay) &amp; Cash on Delivery</div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

export function renderBrevoEmailContent(
  payload: TransactionalEmailPayload,
  senderName: string,
): { subject: string; htmlContent: string; textContent: string } {
  const rawBrand = senderName || 'RODROW';
  const brand = escapeHtml(rawBrand);
  const toName = escapeHtml(payload.toName || 'Valued Customer');

  if (payload.type === 'order_confirmation') {
    const orderNumber = escapeHtml(payload.orderNumber);
    const paymentLabel = escapeHtml(formatPaymentLabel(payload.paymentMethod));
    const trxId = payload.trxId ? escapeHtml(payload.trxId) : '';
    const district = escapeHtml(payload.district || '');
    const address = escapeHtml(payload.address || '');
    const phone = escapeHtml(payload.phone || '');
    const itemRowsHtml = renderItemRowsHtml(payload.items);

    const codRow =
      payload.codFee > 0
        ? `<tr><td colspan="2" style="padding:6px 10px;color:#475569;font-size:13px;">Cash on Delivery Fee</td><td style="padding:6px 10px;text-align:right;font-family:monospace;font-size:13px;">+${formatBdtEmail(payload.codFee)}</td></tr>`
        : '';

    const discountRow =
      payload.discount > 0
        ? `<tr><td colspan="2" style="padding:6px 10px;color:#047857;font-size:13px;">Voucher Discount</td><td style="padding:6px 10px;text-align:right;font-family:monospace;font-size:13px;color:#047857;">-${formatBdtEmail(payload.discount)}</td></tr>`
        : '';

    const subject = `Order Confirmed: ${payload.orderNumber} | ${rawBrand}`;
    const htmlContent = renderRodrowShell({
      brand,
      headerSubtitle: `Order Confirmation · ${orderNumber}`,
      badgeText: 'ORDER PLACED',
      badgeTone: 'orange',
      bodyHtml: `
        <p style="margin:0 0 10px;font-size:14px;font-weight:600;">Hi ${toName},</p>
        <p style="margin:0 0 18px;font-size:14px;color:#334155;line-height:1.6;">
          Thank you for shopping with ${brand}. We have received your order <strong style="font-family:monospace;">${orderNumber}</strong> and will confirm dispatch shortly.
        </p>
        <table style="width:100%;border-collapse:collapse;margin-bottom:16px;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
          <thead>
            <tr style="background:#f1f5f9;">
              <th style="padding:9px 10px;text-align:left;font-size:11px;text-transform:uppercase;color:#475569;">Item</th>
              <th style="padding:9px 10px;text-align:center;font-size:11px;text-transform:uppercase;color:#475569;">Qty</th>
              <th style="padding:9px 10px;text-align:right;font-size:11px;text-transform:uppercase;color:#475569;">Total</th>
            </tr>
          </thead>
          <tbody>
            ${itemRowsHtml}
            <tr><td colspan="2" style="padding:8px 10px 4px;color:#475569;font-size:13px;">Subtotal</td><td style="padding:8px 10px 4px;text-align:right;font-family:monospace;font-size:13px;">${formatBdtEmail(payload.subtotal)}</td></tr>
            <tr><td colspan="2" style="padding:4px 10px;color:#475569;font-size:13px;">Delivery (${district})</td><td style="padding:4px 10px;text-align:right;font-family:monospace;font-size:13px;">${payload.deliveryCharge === 0 ? 'Free' : formatBdtEmail(payload.deliveryCharge)}</td></tr>
            ${codRow}
            ${discountRow}
            <tr><td colspan="2" style="padding:12px 10px;border-top:2px solid #081B33;font-weight:700;font-size:15px;">Total Payable</td><td style="padding:12px 10px;border-top:2px solid #081B33;text-align:right;font-family:monospace;font-weight:800;font-size:15px;color:#FF5500;">${formatBdtEmail(payload.total)}</td></tr>
          </tbody>
        </table>
        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px;font-size:13px;color:#334155;line-height:1.6;">
          <div><strong>Payment Method:</strong> ${paymentLabel}${trxId ? ` · <span style="font-family:monospace;">TrxID: ${trxId}</span>` : ''}</div>
          <div><strong>Delivery Address:</strong> ${address}, ${district}</div>
          <div><strong>Contact Phone:</strong> <span style="font-family:monospace;">${phone}</span></div>
        </div>
      `,
    });
    const textContent = `Hi ${payload.toName || 'Customer'}, your ${rawBrand} order ${payload.orderNumber} (${formatBdtEmail(payload.total)}) via ${formatPaymentLabel(payload.paymentMethod)} has been placed. Delivery to: ${payload.address}, ${payload.district}.`;
    return { subject, htmlContent, textContent };
  }

  if (payload.type === 'order_in_transit') {
    const orderNumber = escapeHtml(payload.orderNumber);
    const statusLabel = escapeHtml(payload.statusLabel || 'In Transit');
    const courierProvider = payload.courierProvider ? escapeHtml(payload.courierProvider) : 'Partner Courier';
    const trackingCode = payload.trackingCode ? escapeHtml(payload.trackingCode) : '';
    const district = escapeHtml(payload.district || '');
    const address = escapeHtml(payload.address || '');
    const paymentLabel = escapeHtml(formatPaymentLabel(payload.paymentMethod));
    const itemRowsHtml = renderItemRowsHtml(payload.items);

    const subject = `Order ${payload.statusLabel || 'In Transit'}: ${payload.orderNumber} | ${rawBrand}`;
    const htmlContent = renderRodrowShell({
      brand,
      headerSubtitle: `Shipping Update · ${orderNumber}`,
      badgeText: statusLabel.toUpperCase(),
      badgeTone: 'orange',
      bodyHtml: `
        <p style="margin:0 0 10px;font-size:14px;font-weight:600;">Hi ${toName},</p>
        <p style="margin:0 0 16px;font-size:14px;color:#334155;line-height:1.6;">
          Great news! Your ${brand} order <strong style="font-family:monospace;">${orderNumber}</strong> is now <strong>${statusLabel}</strong> and on its way to ${district}.
        </p>
        <div style="background:#fff7ed;border:1px solid #fed7aa;border-radius:10px;padding:14px;margin-bottom:16px;font-size:13px;color:#081B33;line-height:1.6;">
          <div><strong>Courier Partner:</strong> ${courierProvider}</div>
          ${trackingCode ? `<div><strong>Tracking / Consignment ID:</strong> <span style="font-family:monospace;font-weight:700;color:#FF5500;">${trackingCode}</span></div>` : ''}
          <div><strong>Destination:</strong> ${address}, ${district}</div>
          <div><strong>Order Total:</strong> <span style="font-family:monospace;font-weight:700;">${formatBdtEmail(payload.total)}</span> (${paymentLabel})</div>
        </div>
        <table style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
          <thead>
            <tr style="background:#f1f5f9;">
              <th style="padding:9px 10px;text-align:left;font-size:11px;text-transform:uppercase;color:#475569;">Item</th>
              <th style="padding:9px 10px;text-align:center;font-size:11px;text-transform:uppercase;color:#475569;">Qty</th>
              <th style="padding:9px 10px;text-align:right;font-size:11px;text-transform:uppercase;color:#475569;">Total</th>
            </tr>
          </thead>
          <tbody>
            ${itemRowsHtml}
          </tbody>
        </table>
      `,
    });
    const textContent = `Hi ${payload.toName || 'Customer'}, your ${rawBrand} order ${payload.orderNumber} is ${payload.statusLabel || 'In Transit'} via ${payload.courierProvider || 'Courier'}${payload.trackingCode ? ` (Tracking: ${payload.trackingCode})` : ''}. Delivery to: ${payload.address}, ${payload.district}.`;
    return { subject, htmlContent, textContent };
  }

  if (payload.type === 'order_delivered') {
    const orderNumber = escapeHtml(payload.orderNumber);
    const district = escapeHtml(payload.district || '');
    const paymentLabel = escapeHtml(formatPaymentLabel(payload.paymentMethod));
    const itemRowsHtml = renderItemRowsHtml(payload.items);

    const subject = `Order Delivered: ${payload.orderNumber} | ${rawBrand}`;
    const htmlContent = renderRodrowShell({
      brand,
      headerSubtitle: `Delivery Completed · ${orderNumber}`,
      badgeText: 'DELIVERED',
      badgeTone: 'emerald',
      bodyHtml: `
        <p style="margin:0 0 10px;font-size:14px;font-weight:600;">Hi ${toName},</p>
        <p style="margin:0 0 16px;font-size:14px;color:#334155;line-height:1.6;">
          Your ${brand} order <strong style="font-family:monospace;">${orderNumber}</strong> has been marked as <strong>Delivered</strong> in ${district}. We hope you love your items!
        </p>
        <div style="background:#ecfdf5;border:1px solid #a7f3d0;border-radius:10px;padding:14px;margin-bottom:16px;font-size:13px;color:#065f46;line-height:1.6;">
          <div><strong>Order Total:</strong> <span style="font-family:monospace;font-weight:700;">${formatBdtEmail(payload.total)}</span></div>
          <div><strong>Payment Method:</strong> ${paymentLabel}</div>
          <div><strong>Verified Buyer Review:</strong> You can now leave a rating &amp; photo review on your purchased products from your account.</div>
        </div>
        <table style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
          <thead>
            <tr style="background:#f1f5f9;">
              <th style="padding:9px 10px;text-align:left;font-size:11px;text-transform:uppercase;color:#475569;">Item</th>
              <th style="padding:9px 10px;text-align:center;font-size:11px;text-transform:uppercase;color:#475569;">Qty</th>
              <th style="padding:9px 10px;text-align:right;font-size:11px;text-transform:uppercase;color:#475569;">Total</th>
            </tr>
          </thead>
          <tbody>
            ${itemRowsHtml}
          </tbody>
        </table>
      `,
    });
    const textContent = `Hi ${payload.toName || 'Customer'}, your ${rawBrand} order ${payload.orderNumber} (${formatBdtEmail(payload.total)}) has been delivered to ${payload.district}. Thank you for shopping with ${rawBrand}!`;
    return { subject, htmlContent, textContent };
  }

  if (payload.type === 'order_on_hold') {
    const orderNumber = escapeHtml(payload.orderNumber);
    const holdReason = escapeHtml(
      payload.holdReason || 'We are temporarily holding your order to verify payment or delivery details.',
    );
    const paymentLabel = escapeHtml(formatPaymentLabel(payload.paymentMethod));
    const itemRowsHtml = renderItemRowsHtml(payload.items);
    const supportPhone = escapeHtml(payload.supportPhone || '+880 1700-000000');
    const supportEmail = escapeHtml(payload.supportEmail || 'support@rodrow.com');

    const subject = `Order On Hold: ${payload.orderNumber} | ${rawBrand}`;
    const htmlContent = renderRodrowShell({
      brand,
      headerSubtitle: `Action or Verification Needed · ${orderNumber}`,
      badgeText: 'ON HOLD',
      badgeTone: 'amber',
      bodyHtml: `
        <p style="margin:0 0 10px;font-size:14px;font-weight:600;">Hi ${toName},</p>
        <p style="margin:0 0 16px;font-size:14px;color:#334155;line-height:1.6;">
          Your ${brand} order <strong style="font-family:monospace;">${orderNumber}</strong> is currently placed <strong>On Hold</strong> before dispatch.
        </p>
        <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:14px;margin-bottom:16px;font-size:13px;color:#78350f;line-height:1.6;">
          <div><strong>Hold Note / Reason:</strong> ${holdReason}</div>
          <div><strong>Order Total:</strong> <span style="font-family:monospace;font-weight:700;">${formatBdtEmail(payload.total)}</span> (${paymentLabel})</div>
        </div>
        <table style="width:100%;border-collapse:collapse;margin-bottom:16px;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
          <thead>
            <tr style="background:#f1f5f9;">
              <th style="padding:9px 10px;text-align:left;font-size:11px;text-transform:uppercase;color:#475569;">Item</th>
              <th style="padding:9px 10px;text-align:center;font-size:11px;text-transform:uppercase;color:#475569;">Qty</th>
              <th style="padding:9px 10px;text-align:right;font-size:11px;text-transform:uppercase;color:#475569;">Total</th>
            </tr>
          </thead>
          <tbody>
            ${itemRowsHtml}
          </tbody>
        </table>
        <p style="margin:0;font-size:12.5px;color:#475569;line-height:1.6;">
          Need to confirm a TrxID or update your delivery address? Reply to this email or contact us at <strong style="font-family:monospace;">${supportPhone}</strong> / <strong style="font-family:monospace;">${supportEmail}</strong>.
        </p>
      `,
    });
    const textContent = `Hi ${payload.toName || 'Customer'}, your ${rawBrand} order ${payload.orderNumber} (${formatBdtEmail(payload.total)}) is currently ON HOLD. Reason: ${payload.holdReason}. Contact ${payload.supportPhone || '+880 1700-000000'} or ${payload.supportEmail || 'support@rodrow.com'} if assistance is needed.`;
    return { subject, htmlContent, textContent };
  }

  if (payload.type === 'order_cancelled') {
    const orderNumber = escapeHtml(payload.orderNumber);
    const cancelReason = escapeHtml(
      payload.cancelReason || 'Your order was cancelled as requested or due to verification / stock availability.',
    );
    const paymentLabel = escapeHtml(formatPaymentLabel(payload.paymentMethod));
    const itemRowsHtml = renderItemRowsHtml(payload.items);
    const supportPhone = escapeHtml(payload.supportPhone || '+880 1700-000000');
    const supportEmail = escapeHtml(payload.supportEmail || 'support@rodrow.com');
    const refundNote =
      payload.paymentMethod !== 'cod'
        ? 'If you already sent payment via Send Money, our billing team will verify and process any eligible refund within 24–48 hours.'
        : 'Since this order used Cash on Delivery, no payment was charged.';

    const subject = `Order Cancelled: ${payload.orderNumber} | ${rawBrand}`;
    const htmlContent = renderRodrowShell({
      brand,
      headerSubtitle: `Order Cancellation Notice · ${orderNumber}`,
      badgeText: 'CANCELLED',
      badgeTone: 'rose',
      bodyHtml: `
        <p style="margin:0 0 10px;font-size:14px;font-weight:600;">Hi ${toName},</p>
        <p style="margin:0 0 16px;font-size:14px;color:#334155;line-height:1.6;">
          Your ${brand} order <strong style="font-family:monospace;">${orderNumber}</strong> has been <strong>Cancelled</strong>.
        </p>
        <div style="background:#fff1f2;border:1px solid #fecdd3;border-radius:10px;padding:14px;margin-bottom:16px;font-size:13px;color:#881337;line-height:1.6;">
          <div><strong>Reason:</strong> ${cancelReason}</div>
          <div><strong>Order Value:</strong> <span style="font-family:monospace;font-weight:700;">${formatBdtEmail(payload.total)}</span> (${paymentLabel})</div>
          <div style="margin-top:4px;font-size:12px;color:#9f1239;">${refundNote}</div>
        </div>
        <table style="width:100%;border-collapse:collapse;margin-bottom:16px;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
          <thead>
            <tr style="background:#f1f5f9;">
              <th style="padding:9px 10px;text-align:left;font-size:11px;text-transform:uppercase;color:#475569;">Item</th>
              <th style="padding:9px 10px;text-align:center;font-size:11px;text-transform:uppercase;color:#475569;">Qty</th>
              <th style="padding:9px 10px;text-align:right;font-size:11px;text-transform:uppercase;color:#475569;">Total</th>
            </tr>
          </thead>
          <tbody>
            ${itemRowsHtml}
          </tbody>
        </table>
        <p style="margin:0;font-size:12.5px;color:#475569;line-height:1.6;">
          Questions about this cancellation? Reach us anytime at <strong style="font-family:monospace;">${supportPhone}</strong> or <strong style="font-family:monospace;">${supportEmail}</strong>.
        </p>
      `,
    });
    const textContent = `Hi ${payload.toName || 'Customer'}, your ${rawBrand} order ${payload.orderNumber} (${formatBdtEmail(payload.total)}) has been cancelled. Reason: ${payload.cancelReason}. ${refundNote}`;
    return { subject, htmlContent, textContent };
  }

  if (payload.type === 'custom_manual') {
    const cleanSubject = (payload.subject || '').trim() || `Update from ${rawBrand}`;
    const headline = escapeHtml((payload.headline || '').trim() || cleanSubject);
    const badgeText = escapeHtml((payload.badgeText || 'STORE UPDATE').trim().toUpperCase().slice(0, 24));
    const orderNumber = payload.orderNumber?.trim() ? escapeHtml(payload.orderNumber.trim()) : '';
    const paragraphsHtml = String(payload.message || '')
      .split(/\n{2,}/)
      .map((block) => block.trim())
      .filter(Boolean)
      .map((block) => {
        const lines = block.split('\n').map((line) => escapeHtml(line)).join('<br />');
        return `<p style="margin:0 0 12px;font-size:14px;color:#334155;line-height:1.65;">${lines}</p>`;
      })
      .join('');

    const rawCtaUrl = (payload.ctaUrl || '').trim();
    const safeCtaUrl = /^https?:\/\/[^\s"'<>]+$/i.test(rawCtaUrl) ? escapeHtml(rawCtaUrl) : '';
    const safeCtaLabel = escapeHtml((payload.ctaLabel || 'Visit Store').trim());

    const htmlContent = renderRodrowShell({
      brand,
      headerSubtitle: orderNumber ? `Direct Message · Order ${orderNumber}` : `Direct Message from ${brand}`,
      badgeText,
      badgeTone: 'orange',
      bodyHtml: `
        <h2 style="margin:0 0 12px;font-size:18px;color:#081B33;">${headline}</h2>
        <p style="margin:0 0 12px;font-size:14px;font-weight:600;color:#081B33;">Hi ${toName},</p>
        ${paragraphsHtml || '<p style="margin:0 0 12px;font-size:14px;color:#334155;line-height:1.65;">Thank you for shopping with us.</p>'}
        ${
          orderNumber
            ? `<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px 14px;margin:14px 0;font-size:12.5px;color:#334155;"><strong>Reference Order:</strong> <span style="font-family:monospace;font-weight:700;color:#081B33;">${orderNumber}</span></div>`
            : ''
        }
        ${
          safeCtaUrl
            ? `<div style="margin-top:18px;"><a href="${safeCtaUrl}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#FF5500;color:#ffffff;font-size:13px;font-weight:700;text-decoration:none;">${safeCtaLabel}</a></div>`
            : ''
        }
      `,
    });
    const textContent = `Hi ${payload.toName || 'Customer'}, ${cleanSubject}\n\n${payload.message}${payload.orderNumber ? `\nReference Order: ${payload.orderNumber}` : ''}${safeCtaUrl ? `\n${payload.ctaLabel || 'Link'}: ${rawCtaUrl}` : ''}`;
    return { subject: `${cleanSubject} | ${rawBrand}`, htmlContent, textContent };
  }

  if (payload.type === 'password_reset_notice') {
    const requestedAt = escapeHtml(payload.requestedAt || new Date().toISOString());
    const subject = `Password Reset Requested | ${rawBrand}`;
    const htmlContent = renderRodrowShell({
      brand,
      headerSubtitle: 'Account Security Notice',
      badgeText: 'SECURITY',
      badgeTone: 'navy',
      bodyHtml: `
        <h2 style="margin:0 0 12px;font-size:18px;color:#081B33;">Password Reset Requested</h2>
        <p style="font-size:14px;color:#334155;line-height:1.6;">
          Hi ${toName}, a password reset link was requested for your ${brand} account at <strong style="font-family:monospace;">${requestedAt}</strong>.
        </p>
        <p style="font-size:13px;color:#475569;line-height:1.6;">
          Please use the official verification link sent by Firebase Authentication in your inbox to choose a new password. If you did not request this, you can safely ignore this notice.
        </p>
      `,
    });
    const textContent = `Hi ${payload.toName || 'Customer'}, a password reset was requested for your ${rawBrand} account at ${payload.requestedAt}.`;
    return { subject, htmlContent, textContent };
  }

  if (payload.type === 'email_change_alert') {
    const previousEmail = escapeHtml(payload.previousEmail || '');
    const newEmail = escapeHtml(payload.newEmail || '');
    const requestedAt = escapeHtml(payload.requestedAt || new Date().toISOString());
    const subject = `Security Alert: Email Change Initiated | ${rawBrand}`;
    const htmlContent = renderRodrowShell({
      brand,
      headerSubtitle: 'Account Security Alert',
      badgeText: 'EMAIL CHANGE',
      badgeTone: 'navy',
      bodyHtml: `
        <h2 style="margin:0 0 12px;font-size:18px;color:#081B33;">Account Email Update Initiated</h2>
        <p style="font-size:14px;color:#334155;line-height:1.6;">
          Hi ${toName}, a request was made at <strong style="font-family:monospace;">${requestedAt}</strong> to change your ${brand} account email:
        </p>
        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px;margin:14px 0;font-size:13px;color:#081B33;line-height:1.6;">
          <div><strong>Previous Email:</strong> <span style="font-family:monospace;">${previousEmail}</span></div>
          <div><strong>New Email:</strong> <span style="font-family:monospace;">${newEmail}</span></div>
        </div>
        <p style="font-size:13px;color:#475569;line-height:1.6;">
          Please follow the official Firebase verification link sent to your new email address to finalize this update. If you did not authorize this change, reset your password immediately.
        </p>
      `,
    });
    const textContent = `Security alert for ${rawBrand}: an email change from ${payload.previousEmail} to ${payload.newEmail} was initiated at ${payload.requestedAt}.`;
    return { subject, htmlContent, textContent };
  }

  if (payload.type === 'test_email') {
    const sentAt = escapeHtml(payload.sentAt || new Date().toISOString());
    const triggeredBy = escapeHtml(payload.triggeredBy || 'Admin Panel');
    const recipient = escapeHtml(payload.toEmail);
    const subject = `Brevo Test Email | ${rawBrand}`;
    const htmlContent = renderRodrowShell({
      brand,
      headerSubtitle: 'Brevo v3 SMTP Delivery Check',
      badgeText: 'TEST PASSED',
      badgeTone: 'emerald',
      bodyHtml: `
        <h2 style="margin:0 0 12px;font-size:18px;color:#081B33;">Brevo Transactional Email Connected</h2>
        <p style="font-size:14px;color:#334155;line-height:1.6;">
          Hi ${toName}, this test message confirms that your ${brand} storefront is successfully sending transactional emails through the Brevo v3 API.
        </p>
        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px;margin-top:14px;font-size:13px;color:#334155;line-height:1.6;">
          <div><strong>Recipient:</strong> <span style="font-family:monospace;">${recipient}</span></div>
          <div><strong>Triggered By:</strong> <span style="font-family:monospace;">${triggeredBy}</span></div>
          <div><strong>Timestamp:</strong> <span style="font-family:monospace;">${sentAt}</span></div>
        </div>
      `,
    });
    const textContent = `Success! ${rawBrand} Brevo test email delivered to ${payload.toEmail} at ${payload.sentAt}.`;
    return { subject, htmlContent, textContent };
  }

  const subject = `Welcome to ${rawBrand}`;
  const htmlContent = renderRodrowShell({
    brand,
    headerSubtitle: 'Welcome to the Storefront',
    badgeText: 'WELCOME',
    badgeTone: 'orange',
    bodyHtml: `
      <h2 style="margin:0 0 12px;font-size:18px;color:#081B33;">Welcome to ${brand}</h2>
      <p style="font-size:14px;color:#334155;line-height:1.6;">Hi ${toName}, thank you for creating your ${brand} account!</p>
    `,
  });
  const textContent = `Hi ${payload.toName || 'Customer'}, welcome to ${rawBrand}!`;
  return { subject, htmlContent, textContent };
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

export function buildOrderInTransitEmailPayload(params: {
  toEmail: string;
  toName: string;
  orderNumber: string;
  statusLabel?: string;
  courierProvider?: string;
  trackingCode?: string;
  district: string;
  address: string;
  total: number;
  paymentMethod: PaymentMethodId;
  items: OrderItem[];
}): OrderInTransitEmailPayload {
  return {
    type: 'order_in_transit',
    toEmail: params.toEmail.trim(),
    toName: params.toName.trim() || 'RODROW Shopper',
    orderNumber: params.orderNumber.trim(),
    statusLabel: params.statusLabel?.trim() || 'In Transit',
    ...(params.courierProvider?.trim() ? { courierProvider: params.courierProvider.trim() } : {}),
    ...(params.trackingCode?.trim() ? { trackingCode: params.trackingCode.trim() } : {}),
    district: params.district.trim(),
    address: params.address.trim(),
    total: Number(params.total) || 0,
    paymentMethod: params.paymentMethod,
    items: params.items.map((item) => ({
      name: item.name,
      ...(item.variant ? { variant: item.variant } : {}),
      quantity: item.quantity,
      lineTotal: item.lineTotal,
    })),
  };
}

export function buildOrderDeliveredEmailPayload(params: {
  toEmail: string;
  toName: string;
  orderNumber: string;
  district: string;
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
    total: Number(params.total) || 0,
    paymentMethod: params.paymentMethod,
    items: params.items.map((item) => ({
      name: item.name,
      ...(item.variant ? { variant: item.variant } : {}),
      quantity: item.quantity,
      lineTotal: item.lineTotal,
    })),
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
    items: params.items.map((item) => ({
      name: item.name,
      ...(item.variant ? { variant: item.variant } : {}),
      quantity: item.quantity,
      lineTotal: item.lineTotal,
    })),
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
    items: params.items.map((item) => ({
      name: item.name,
      ...(item.variant ? { variant: item.variant } : {}),
      quantity: item.quantity,
      lineTotal: item.lineTotal,
    })),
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
    image: '',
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
      description: 'Sent automatically right after checkout with itemized receipt, delivery charge, and COD/Send Money totals.',
      createSamplePayload: ({ toEmail, toName }) =>
        buildOrderConfirmationEmailPayload({
          toEmail,
          toName: toName || 'Tanvir Ahmed',
          orderNumber: 'RDR-104281',
          paymentMethod: 'cod',
          subtotal: 2490,
          deliveryCharge: 60,
          codFee: 5,
          discount: 0,
          total: 2555,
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
      description: 'Sent when an order moves to Shipped or Out for Delivery with courier partner and consignment code.',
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
          total: 2555,
          paymentMethod: 'bkash',
          items: SAMPLE_ITEMS,
        }),
    },
    {
      type: 'order_delivered',
      label: 'Order Delivered',
      category: 'Orders',
      description: 'Sent once an order is marked Delivered, inviting the buyer to post a verified review.',
      createSamplePayload: ({ toEmail, toName, orderNumber }) =>
        buildOrderDeliveredEmailPayload({
          toEmail,
          toName: toName || 'Tanvir Ahmed',
          orderNumber: orderNumber || 'RDR-104281',
          district: 'Dhaka',
          total: 2555,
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
      type: 'welcome_notice',
      label: 'Welcome Notice',
      category: 'Account',
      description: 'Greeting template for newly registered RODROW shoppers.',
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
      description: 'Branded custom email template for manual admin messages, special announcements, and customer support.',
      createSamplePayload: ({ toEmail, toName, orderNumber, note }) =>
        buildCustomManualEmailPayload({
          toEmail,
          toName: toName || 'Tanvir Ahmed',
          subject: 'Update Regarding Your RODROW Order',
          badgeText: 'SUPPORT',
          headline: 'Quick Update from RODROW Support',
          message:
            note ||
            'Hello! We wanted to share a quick update regarding your recent inquiry with RODROW Bangladesh.\n\nReply directly to this message or reach us on WhatsApp if you need anything else.',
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
        'Wrong Brevo key type: VITE_BREVO_API_KEY is an SMTP key (xsmtpsib-...). Create an API v3 key starting with "xkeysib-" under Brevo → SMTP & API → API Keys.',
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

  const { subject, htmlContent, textContent } = renderBrevoEmailContent(payload, senderName);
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
            'Brevo responded with HTTP 401 (Key not found). Verify VITE_BREVO_API_KEY is an active Brevo v3 API key starting with "xkeysib-" (from SMTP & API → API Keys, not SMTP or MCP), without extra quotes or deleted keys.',
        };
      }

      if (response.status === 401 && /ip|unrecognised/i.test(errMessage)) {
        return {
          sent: false,
          skipped: false,
          reason: `Brevo blocked the IP (${errMessage}). Disable "Authorized IPs" in Brevo → Security → Authorized IPs so storefront emails work from user browsers.`,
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
