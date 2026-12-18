import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCustomManualEmailPayload,
  buildEmailChangeAlertPayload,
  buildOrderCancelledEmailPayload,
  buildOrderConfirmationEmailPayload,
  buildOrderDeliveredEmailPayload,
  buildOrderInTransitEmailPayload,
  buildOrderOnHoldEmailPayload,
  buildPasswordResetNoticePayload,
  buildTestEmailPayload,
  getEmailTemplateCatalog,
  isDeliverableCustomerEmail,
  renderBrevoEmailContent,
  sendTransactionalEmail,
} from './email.ts';
import {
  getBrevoKeyDiagnostics,
  normalizeBrevoApiKey,
  normalizeBrevoSenderEmail,
} from './env.ts';

describe('Customer Email Deliverable Check', () => {
  it('skips synthetic phone emails and accepts real emails', () => {
    assert.equal(isDeliverableCustomerEmail('8801712345678@phone.rodrow.com'), false);
    assert.equal(isDeliverableCustomerEmail('not-an-email'), false);
    assert.equal(isDeliverableCustomerEmail('tanvir@example.com'), true);
  });
});

describe('HTML Escaping & Email Rendering', () => {
  it('escapes HTML tags in customer names and addresses inside Brevo templates', () => {
    const payload = buildOrderConfirmationEmailPayload({
      toEmail: 'tanvir@example.com',
      toName: '<script>alert(1)</script>',
      orderNumber: 'RDR-2026-009',
      paymentMethod: 'cod',
      subtotal: 2000,
      deliveryCharge: 60,
      codFee: 5,
      discount: 0,
      total: 2065,
      district: 'Dhaka',
      address: 'Road 11 <img src=x>',
      phone: '01712345678',
      items: [
        {
          productId: 'p1',
          name: 'Pulse Watch',
          image: '/src/assets/images/product_smartwatch_pro_1797511595020.jpg',
          unitPrice: 2000,
          quantity: 1,
          lineTotal: 2000,
        },
      ],
    });
    const rendered = renderBrevoEmailContent(payload, 'RODROW');
    assert.doesNotMatch(rendered.htmlContent, /<script>/);
    assert.match(rendered.htmlContent, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.match(rendered.htmlContent, /Cash on Delivery \(\+৳5 COD fee\)/);
  });

  it('renders order_in_transit, order_delivered, and test_email with escaped inputs and RODROW branding', () => {
    const transit = renderBrevoEmailContent(
      buildOrderInTransitEmailPayload({
        toEmail: 'tanvir@example.com',
        toName: 'Tanvir <b>Ahmed</b>',
        orderNumber: 'RDR-2026-101',
        statusLabel: 'Shipped',
        courierProvider: 'Pathao',
        trackingCode: 'PT-9988<script>',
        district: 'Sylhet',
        address: 'Zindabazar',
        total: 1560,
        paymentMethod: 'bkash',
        items: [
          {
            productId: 'p1',
            name: 'Smart Watch',
            image: '/img.jpg',
            unitPrice: 1500,
            quantity: 1,
            lineTotal: 1500,
          },
        ],
      }),
      'RODROW',
    );
    assert.match(transit.subject, /Order Shipped: RDR-2026-101/);
    assert.doesNotMatch(transit.htmlContent, /<script>/);
    assert.match(transit.htmlContent, /PT-9988&lt;script&gt;/);
    assert.match(transit.htmlContent, /#081B33/);
    assert.match(transit.htmlContent, /#FF5500/);

    const delivered = renderBrevoEmailContent(
      buildOrderDeliveredEmailPayload({
        toEmail: 'tanvir@example.com',
        toName: 'Tanvir Ahmed',
        orderNumber: 'RDR-2026-101',
        district: 'Sylhet',
        total: 1560,
        paymentMethod: 'nagad',
        items: [
          {
            productId: 'p1',
            name: 'Smart Watch',
            image: '/img.jpg',
            unitPrice: 1500,
            quantity: 1,
            lineTotal: 1500,
          },
        ],
      }),
      'RODROW',
    );
    assert.match(delivered.subject, /Order Delivered: RDR-2026-101/);
    assert.match(delivered.htmlContent, /DELIVERED/);

    const testMail = renderBrevoEmailContent(
      buildTestEmailPayload({
        toEmail: 'storerodrow@gmail.com',
        toName: 'RODROW Admin',
        triggeredBy: 'storerodrow@gmail.com',
      }),
      'RODROW',
    );
    assert.match(testMail.subject, /Brevo Test Email/);
    assert.match(testMail.htmlContent, /Brevo Transactional Email Connected/);
  });

  it('renders order_on_hold, order_cancelled, custom_manual safely and exposes complete template catalog', () => {
    const holdMail = renderBrevoEmailContent(
      buildOrderOnHoldEmailPayload({
        toEmail: 'tanvir@example.com',
        toName: 'Tanvir',
        orderNumber: 'RDR-555',
        holdReason: 'TrxID <script>bad</script> needs verification',
        total: 1850,
        paymentMethod: 'bkash',
        items: [
          {
            productId: 'p1',
            name: 'Earbuds',
            image: '',
            unitPrice: 1850,
            quantity: 1,
            lineTotal: 1850,
          },
        ],
      }),
      'RODROW',
    );
    assert.match(holdMail.subject, /Order On Hold: RDR-555/);
    assert.match(holdMail.htmlContent, /ON HOLD/);
    assert.doesNotMatch(holdMail.htmlContent, /<script>/);

    const cancelMail = renderBrevoEmailContent(
      buildOrderCancelledEmailPayload({
        toEmail: 'tanvir@example.com',
        toName: 'Tanvir',
        orderNumber: 'RDR-556',
        cancelReason: 'Out of stock in Dhaka warehouse',
        total: 950,
        paymentMethod: 'cod',
        items: [
          {
            productId: 'p2',
            name: 'Linen Shirt',
            image: '',
            unitPrice: 950,
            quantity: 1,
            lineTotal: 950,
          },
        ],
      }),
      'RODROW',
    );
    assert.match(cancelMail.subject, /Order Cancelled: RDR-556/);
    assert.match(cancelMail.htmlContent, /CANCELLED/);
    assert.match(cancelMail.htmlContent, /Out of stock in Dhaka warehouse/);

    const manualMail = renderBrevoEmailContent(
      buildCustomManualEmailPayload({
        toEmail: 'tanvir@example.com',
        toName: 'Tanvir',
        subject: 'Special Offer',
        headline: 'VIP Update',
        message: 'First paragraph\n\nSecond paragraph <b>escaped</b>',
        ctaLabel: 'Open',
        ctaUrl: 'javascript:alert(1)',
      }),
      'RODROW',
    );
    assert.match(manualMail.subject, /Special Offer \| RODROW/);
    assert.doesNotMatch(manualMail.htmlContent, /javascript:/);
    assert.match(manualMail.htmlContent, /&lt;b&gt;escaped&lt;\/b&gt;/);

    const catalog = getEmailTemplateCatalog();
    assert.equal(catalog.length, 10);
    for (const tpl of catalog) {
      const rendered = renderBrevoEmailContent(
        tpl.createSamplePayload({ toEmail: 'preview@example.com' }),
        'RODROW',
      );
      assert.ok(rendered.subject.length > 0);
      assert.match(rendered.htmlContent, /RODROW/);
    }
  });
});

describe('Direct Brevo Transactional Email Sending', () => {
  it('silently skips without throwing when Brevo API key or sender email is omitted', async () => {
    const payload = buildOrderConfirmationEmailPayload({
      toEmail: 'tanvir@example.com',
      toName: 'Tanvir Ahmed',
      orderNumber: 'RDR-2026-001',
      paymentMethod: 'cod',
      subtotal: 2000,
      deliveryCharge: 60,
      codFee: 5,
      discount: 0,
      total: 2065,
      district: 'Dhaka',
      address: 'Road 11, Banani',
      phone: '01712345678',
      items: [
        {
          productId: 'p1',
          name: 'Pulse Watch',
          image: '/src/assets/images/product_smartwatch_pro_1797511595020.jpg',
          unitPrice: 2000,
          quantity: 1,
          lineTotal: 2000,
        },
      ],
    });

    const res = await sendTransactionalEmail(undefined, payload);
    assert.deepEqual(res, {
      sent: false,
      skipped: true,
      reason: 'Brevo API key or sender email is not configured',
    });

    const disabledRes = await sendTransactionalEmail(
      { enabled: false, apiKey: 'test-key', senderEmail: 'orders@rodrow.com' },
      payload,
    );
    assert.equal(disabledRes.skipped, true);
  });

  it('posts directly to Brevo API v3 when key and sender email are provided, and handles errors safely', async () => {
    let capturedUrl = '';
    let capturedBody = '';
    const okResult = await sendTransactionalEmail(
      {
        enabled: true,
        apiKey: 'xkeysib-demo',
        senderEmail: 'orders@rodrow.com',
        senderName: 'RODROW',
      },
      buildPasswordResetNoticePayload({ toEmail: 'tanvir@example.com', toName: 'Tanvir' }),
      {
        fetchImpl: async (url, init) => {
          capturedUrl = String(url);
          capturedBody = String(init?.body || '');
          return new Response(JSON.stringify({ messageId: 'msg-1' }), { status: 201 });
        },
      },
    );

    assert.equal(okResult.sent, true);
    assert.equal(capturedUrl, 'https://api.brevo.com/v3/smtp/email');
    assert.match(capturedBody, /Password Reset Requested/);

    const errResult = await sendTransactionalEmail(
      {
        enabled: true,
        apiKey: 'xkeysib-demo',
        senderEmail: 'orders@rodrow.com',
      },
      buildEmailChangeAlertPayload({
        toEmail: 'old@example.com',
        toName: 'Tanvir',
        previousEmail: 'old@example.com',
        newEmail: 'new@example.com',
      }),
      {
        fetchImpl: async () => new Response('Unauthorized', { status: 401 }),
      },
    );

    assert.equal(errResult.sent, false);
    assert.equal(errResult.skipped, false);
    assert.equal(errResult.reason, 'Brevo responded with HTTP 401');
  });

  it('normalizes quoted/prefixed Brevo keys, rejects SMTP keys (xsmtpsib-), and surfaces clear 401 Key not found guidance', async () => {
    assert.equal(normalizeBrevoApiKey('  "xkeysib-abc123456789"  '), 'xkeysib-abc123456789');
    assert.equal(normalizeBrevoApiKey('VITE_BREVO_API_KEY="xkeysib-abc123456789"'), 'xkeysib-abc123456789');
    assert.equal(normalizeBrevoApiKey('api-key: Bearer xkeysib-abc\n123456789'), 'xkeysib-abc123456789');
    assert.equal(normalizeBrevoApiKey('"MY_BREVO_API_KEY"'), '');
    assert.equal(normalizeBrevoSenderEmail('"RODROW <orders@rodrow.com>"'), 'orders@rodrow.com');

    assert.equal(getBrevoKeyDiagnostics('xkeysib-abc123456789').format, 'v3_api');
    assert.equal(getBrevoKeyDiagnostics('xsmtpsib-abc123456789').format, 'smtp_key');
    assert.equal(getBrevoKeyDiagnostics('xkeysib-****1234').format, 'masked');

    let headerSent = '';
    const cleanedSend = await sendTransactionalEmail(
      {
        enabled: true,
        apiKey: '"Bearer xkeysib-validkey123456"',
        senderEmail: '"RODROW <storerodrow@gmail.com>"',
      },
      buildTestEmailPayload({ toEmail: 'storerodrow@gmail.com' }),
      {
        fetchImpl: async (_url, init) => {
          const headers = init?.headers as Record<string, string>;
          headerSent = headers['api-key'];
          return new Response(JSON.stringify({ messageId: 'ok' }), { status: 201 });
        },
      },
    );
    assert.equal(cleanedSend.sent, true);
    assert.equal(headerSent, 'xkeysib-validkey123456');

    const smtpKeyResult = await sendTransactionalEmail(
      {
        enabled: true,
        apiKey: 'xsmtpsib-1234567890abcdef',
        senderEmail: 'storerodrow@gmail.com',
      },
      buildTestEmailPayload({ toEmail: 'storerodrow@gmail.com' }),
    );
    assert.equal(smtpKeyResult.sent, false);
    assert.equal(smtpKeyResult.skipped, false);
    assert.match(smtpKeyResult.reason || '', /SMTP key \(xsmtpsib-\.\.\.\)/);

    const keyNotFoundResult = await sendTransactionalEmail(
      {
        enabled: true,
        apiKey: 'xkeysib-deletedkey123456',
        senderEmail: 'storerodrow@gmail.com',
      },
      buildTestEmailPayload({ toEmail: 'storerodrow@gmail.com' }),
      {
        fetchImpl: async () =>
          new Response(JSON.stringify({ message: 'Key not found', code: 'unauthorized' }), { status: 401 }),
      },
    );
    assert.equal(keyNotFoundResult.sent, false);
    assert.match(keyNotFoundResult.reason || '', /HTTP 401 \(Key not found\)/);
    assert.match(keyNotFoundResult.reason || '', /xkeysib-/);
  });
});
