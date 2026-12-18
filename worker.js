/**
 * RODROW Transactional Email Cloudflare Worker (Brevo API v3)
 *
 * Required Worker Secrets / Environment Variables:
 * - BREVO_API_KEY    (Secret: wrangler secret put BREVO_API_KEY)
 * - SENDER_EMAIL     (Var/Secret: verified custom domain sender, e.g. orders@yourdomain.com)
 * - SENDER_NAME      (Var: display name, e.g. RODROW)
 * - ALLOWED_ORIGINS  (Var: comma-separated origins, e.g. https://youruser.github.io,https://yourdomain.com)
 */

const BREVO_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';
const MAX_PAYLOAD_BYTES = 32 * 1024;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatBdt(amount) {
  const num = Math.max(0, Math.round(Number(amount) || 0));
  return `৳${num.toLocaleString('en-US')}`;
}

function parseAllowedOrigins(env) {
  const configured = String(env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return new Set(['http://localhost:3000', 'http://127.0.0.1:3000', ...configured]);
}

function buildCorsHeaders(origin, allowedSet) {
  const normalized = origin ? origin.replace(/\/+$/, '') : '';
  const isAllowed = Boolean(normalized && allowedSet.has(normalized));
  return {
    isAllowed,
    headers: {
      ...(isAllowed ? { 'Access-Control-Allow-Origin': normalized } : {}),
      'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    },
  };
}

function jsonResponse(body, status, corsHeaders) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders,
    },
  });
}

function renderEmailContent(payload, senderName) {
  const brand = escapeHtml(senderName || 'RODROW');
  const toName = escapeHtml(payload.toName || 'Valued Customer');

  if (payload.type === 'order_confirmation') {
    const orderNumber = escapeHtml(payload.orderNumber);
    const paymentMethod = escapeHtml(String(payload.paymentMethod || 'cod').toUpperCase());
    const trxId = payload.trxId ? escapeHtml(payload.trxId) : '';
    const district = escapeHtml(payload.district || '');
    const address = escapeHtml(payload.address || '');
    const phone = escapeHtml(payload.phone || '');
    const items = Array.isArray(payload.items) ? payload.items.slice(0, 25) : [];

    const itemRowsHtml = items
      .map((item) => {
        const name = escapeHtml(item.name);
        const variant = item.variant ? ` (${escapeHtml(item.variant)})` : '';
        const qty = Math.max(1, Number(item.quantity) || 1);
        const lineTotal = formatBdt(item.lineTotal);
        return `
          <tr>
            <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;color:#081B33;font-size:13px;">${name}${variant}</td>
            <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:13px;text-align:center;">${qty}</td>
            <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;color:#081B33;font-size:13px;text-align:right;font-family:monospace;">${lineTotal}</td>
          </tr>
        `;
      })
      .join('');

    const codRow =
      Number(payload.codFee) > 0
        ? `<tr><td colspan="2" style="padding:6px 8px;color:#475569;font-size:13px;">Cash on Delivery Fee</td><td style="padding:6px 8px;text-align:right;font-family:monospace;font-size:13px;">+${formatBdt(payload.codFee)}</td></tr>`
        : '';

    const discountRow =
      Number(payload.discount) > 0
        ? `<tr><td colspan="2" style="padding:6px 8px;color:#047857;font-size:13px;">Voucher Discount</td><td style="padding:6px 8px;text-align:right;font-family:monospace;font-size:13px;color:#047857;">-${formatBdt(payload.discount)}</td></tr>`
        : '';

    const subject = `Order Confirmed: ${payload.orderNumber} | ${senderName || 'RODROW'}`;
    const htmlContent = `
      <div style="font-family:Arial,Helvetica,sans-serif;background:#f8fafc;padding:24px;color:#081B33;">
        <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
          <div style="background:#081B33;padding:20px 24px;color:#ffffff;">
            <div style="font-size:20px;font-weight:700;letter-spacing:0.5px;">${brand}</div>
            <div style="font-size:13px;color:#cbd5e1;margin-top:4px;">Order Confirmation · ${orderNumber}</div>
          </div>
          <div style="padding:24px;">
            <p style="margin:0 0 12px;font-size:14px;">Hi ${toName},</p>
            <p style="margin:0 0 18px;font-size:14px;color:#334155;line-height:1.5;">
              Thank you for shopping with ${brand}. Your order <strong>${orderNumber}</strong> has been received and is awaiting confirmation.
            </p>
            <table style="width:100%;border-collapse:collapse;margin-bottom:16px;">
              <thead>
                <tr style="background:#f1f5f9;">
                  <th style="padding:8px;text-align:left;font-size:12px;color:#475569;">Item</th>
                  <th style="padding:8px;text-align:center;font-size:12px;color:#475569;">Qty</th>
                  <th style="padding:8px;text-align:right;font-size:12px;color:#475569;">Total</th>
                </tr>
              </thead>
              <tbody>
                ${itemRowsHtml}
                <tr><td colspan="2" style="padding:8px 8px 4px;color:#475569;font-size:13px;">Subtotal</td><td style="padding:8px 8px 4px;text-align:right;font-family:monospace;font-size:13px;">${formatBdt(payload.subtotal)}</td></tr>
                <tr><td colspan="2" style="padding:4px 8px;color:#475569;font-size:13px;">Delivery (${district})</td><td style="padding:4px 8px;text-align:right;font-family:monospace;font-size:13px;">${Number(payload.deliveryCharge) === 0 ? 'Free' : formatBdt(payload.deliveryCharge)}</td></tr>
                ${codRow}
                ${discountRow}
                <tr><td colspan="2" style="padding:10px 8px;border-top:2px solid #081B33;font-weight:700;font-size:15px;">Total Payable</td><td style="padding:10px 8px;border-top:2px solid #081B33;text-align:right;font-family:monospace;font-weight:700;font-size:15px;color:#FF5500;">${formatBdt(payload.total)}</td></tr>
              </tbody>
            </table>
            <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:14px;font-size:13px;color:#334155;line-height:1.5;">
              <div><strong>Payment Method:</strong> ${paymentMethod}${trxId ? ` (TrxID: ${trxId})` : ''}</div>
              <div><strong>Delivery Address:</strong> ${address}, ${district}</div>
              <div><strong>Phone:</strong> ${phone}</div>
            </div>
          </div>
        </div>
      </div>
    `;
    const textContent = `Hi ${payload.toName || 'Customer'}, your ${senderName || 'RODROW'} order ${payload.orderNumber} (${formatBdt(payload.total)}) via ${String(payload.paymentMethod || 'cod').toUpperCase()} has been placed. Delivery to: ${payload.address}, ${payload.district}.`;
    return { subject, htmlContent, textContent };
  }

  if (payload.type === 'password_reset_notice') {
    const requestedAt = escapeHtml(payload.requestedAt || new Date().toISOString());
    const subject = `Password Reset Requested | ${senderName || 'RODROW'}`;
    const htmlContent = `
      <div style="font-family:Arial,Helvetica,sans-serif;background:#f8fafc;padding:24px;color:#081B33;">
        <div style="max-width:540px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:24px;">
          <h2 style="margin:0 0 12px;font-size:18px;color:#081B33;">Password Reset Requested</h2>
          <p style="font-size:14px;color:#334155;line-height:1.5;">
            Hi ${toName}, a password reset link was requested for your ${brand} account at <strong>${requestedAt}</strong>.
          </p>
          <p style="font-size:13px;color:#475569;line-height:1.5;">
            Use the secure link sent by Firebase Authentication in your inbox to set a new password. If you did not request this, you can safely ignore this message and review your account security.
          </p>
        </div>
      </div>
    `;
    const textContent = `Hi ${payload.toName || 'Customer'}, a password reset was requested for your ${senderName || 'RODROW'} account at ${payload.requestedAt || 'now'}. Use the Firebase Authentication reset link sent to your email.`;
    return { subject, htmlContent, textContent };
  }

  if (payload.type === 'email_change_alert') {
    const previousEmail = escapeHtml(payload.previousEmail || '');
    const newEmail = escapeHtml(payload.newEmail || '');
    const requestedAt = escapeHtml(payload.requestedAt || new Date().toISOString());
    const subject = `Security Alert: Email Change Initiated | ${senderName || 'RODROW'}`;
    const htmlContent = `
      <div style="font-family:Arial,Helvetica,sans-serif;background:#f8fafc;padding:24px;color:#081B33;">
        <div style="max-width:540px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:24px;">
          <h2 style="margin:0 0 12px;font-size:18px;color:#081B33;">Account Email Update Initiated</h2>
          <p style="font-size:14px;color:#334155;line-height:1.5;">
            Hi ${toName}, a request was made at <strong>${requestedAt}</strong> to update your ${brand} account email from <strong>${previousEmail}</strong> to <strong>${newEmail}</strong>.
          </p>
          <p style="font-size:13px;color:#475569;line-height:1.5;">
            The change completes only after confirming the verification link sent to ${newEmail}. If you did not authorize this change, sign in immediately and reset your password.
          </p>
        </div>
      </div>
    `;
    const textContent = `Security alert for ${senderName || 'RODROW'}: an email change from ${payload.previousEmail} to ${payload.newEmail} was initiated at ${payload.requestedAt}.`;
    return { subject, htmlContent, textContent };
  }

  const subject = `Welcome to ${senderName || 'RODROW'}`;
  const htmlContent = `
    <div style="font-family:Arial,Helvetica,sans-serif;background:#f8fafc;padding:24px;color:#081B33;">
      <div style="max-width:540px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:24px;">
        <h2 style="margin:0 0 12px;font-size:18px;color:#081B33;">Welcome to ${brand}</h2>
        <p style="font-size:14px;color:#334155;line-height:1.5;">Hi ${toName}, thanks for creating your ${brand} account!</p>
      </div>
    </div>
  `;
  const textContent = `Hi ${payload.toName || 'Customer'}, welcome to ${senderName || 'RODROW'}!`;
  return { subject, htmlContent, textContent };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';
    const allowedOrigins = parseAllowedOrigins(env);
    const { isAllowed, headers: corsHeaders } = buildCorsHeaders(origin, allowedOrigins);

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: isAllowed ? 204 : 403,
        headers: corsHeaders,
      });
    }

    if (request.method === 'GET' && url.pathname === '/health') {
      return jsonResponse({ ok: true, service: 'rodrow-brevo-email-worker' }, 200, corsHeaders);
    }

    if (request.method !== 'POST' || url.pathname !== '/send-email') {
      return jsonResponse({ error: 'Not Found' }, 404, corsHeaders);
    }

    if (origin && !isAllowed) {
      return jsonResponse({ error: 'Origin not allowed by CORS policy' }, 403, corsHeaders);
    }

    if (!env.BREVO_API_KEY || !env.SENDER_EMAIL) {
      return jsonResponse({ error: 'Worker email secrets are not configured' }, 503, corsHeaders);
    }

    const rawText = await request.text();
    if (rawText.length > MAX_PAYLOAD_BYTES) {
      return jsonResponse({ error: 'Payload too large' }, 413, corsHeaders);
    }

    let payload;
    try {
      payload = JSON.parse(rawText);
    } catch {
      return jsonResponse({ error: 'Invalid JSON body' }, 400, corsHeaders);
    }

    if (!payload || typeof payload !== 'object' || !EMAIL_REGEX.test(String(payload.toEmail || '').trim())) {
      return jsonResponse({ error: 'Valid recipient email (toEmail) is required' }, 400, corsHeaders);
    }

    const allowedTypes = new Set([
      'order_confirmation',
      'password_reset_notice',
      'email_change_alert',
      'welcome_notice',
    ]);
    if (!allowedTypes.has(payload.type)) {
      return jsonResponse({ error: 'Unsupported email template type' }, 400, corsHeaders);
    }

    if (payload.type === 'order_confirmation' && !String(payload.orderNumber || '').trim()) {
      return jsonResponse({ error: 'orderNumber is required for order confirmations' }, 400, corsHeaders);
    }

    const senderName = env.SENDER_NAME || 'RODROW';
    const { subject, htmlContent, textContent } = renderEmailContent(payload, senderName);

    const brevoRes = await fetch(BREVO_ENDPOINT, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'api-key': env.BREVO_API_KEY,
      },
      body: JSON.stringify({
        sender: {
          name: senderName,
          email: env.SENDER_EMAIL,
        },
        to: [
          {
            email: String(payload.toEmail).trim(),
            name: String(payload.toName || 'Customer').trim().slice(0, 100),
          },
        ],
        subject,
        htmlContent,
        textContent,
      }),
    });

    if (!brevoRes.ok) {
      return jsonResponse({ error: 'Upstream email provider rejected the request' }, 502, corsHeaders);
    }

    const brevoData = await brevoRes.json().catch(() => ({}));
    return jsonResponse({ ok: true, messageId: brevoData.messageId || null }, 200, corsHeaders);
  },
};
