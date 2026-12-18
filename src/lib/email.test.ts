import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEmailChangeAlertPayload,
  buildOrderConfirmationEmailPayload,
  buildPasswordResetNoticePayload,
  isDeliverableCustomerEmail,
  resolveBrevoWorkerEndpoint,
  sendTransactionalEmail,
} from './email.ts';

describe('Brevo Worker Endpoint Resolution', () => {
  it('returns null when worker URL is missing or blank', () => {
    assert.equal(resolveBrevoWorkerEndpoint(undefined), null);
    assert.equal(resolveBrevoWorkerEndpoint('   '), null);
  });

  it('rejects non-HTTPS remote URLs for transport security', () => {
    assert.equal(resolveBrevoWorkerEndpoint('http://mail.example.com/send-email'), null);
    assert.equal(resolveBrevoWorkerEndpoint('javascript:alert(1)'), null);
  });

  it('appends /send-email when given a Cloudflare Worker root URL', () => {
    assert.equal(
      resolveBrevoWorkerEndpoint('https://rodrow-email.example.workers.dev/'),
      'https://rodrow-email.example.workers.dev/send-email',
    );
  });

  it('preserves explicit /send-email path and allows localhost HTTP for dev testing', () => {
    assert.equal(
      resolveBrevoWorkerEndpoint('https://rodrow-email.example.workers.dev/send-email'),
      'https://rodrow-email.example.workers.dev/send-email',
    );
    assert.equal(
      resolveBrevoWorkerEndpoint('http://127.0.0.1:8787'),
      'http://127.0.0.1:8787/send-email',
    );
  });
});

describe('Customer Email Deliverable Check', () => {
  it('skips synthetic phone emails and accepts real emails', () => {
    assert.equal(isDeliverableCustomerEmail('8801712345678@phone.rodrow.com'), false);
    assert.equal(isDeliverableCustomerEmail('not-an-email'), false);
    assert.equal(isDeliverableCustomerEmail('tanvir@example.com'), true);
  });
});

describe('Transactional Email Sending & Payloads', () => {
  it('gracefully skips without throwing when worker URL is not configured', async () => {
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

    assert.equal(payload.codFee, 5);
    assert.equal(payload.total, 2065);

    const res = await sendTransactionalEmail(undefined, payload);
    assert.deepEqual(res, {
      sent: false,
      skipped: true,
      reason: 'Brevo email worker URL is not configured',
    });
  });

  it('posts JSON to resolved /send-email endpoint and handles HTTP failures safely', async () => {
    let capturedUrl = '';
    let capturedBody = '';
    const okResult = await sendTransactionalEmail(
      'https://mail.rodrow.workers.dev',
      buildPasswordResetNoticePayload({ toEmail: 'tanvir@example.com', toName: 'Tanvir' }),
      {
        fetchImpl: async (url, init) => {
          capturedUrl = String(url);
          capturedBody = String(init?.body || '');
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        },
      },
    );

    assert.equal(okResult.sent, true);
    assert.equal(capturedUrl, 'https://mail.rodrow.workers.dev/send-email');
    assert.match(capturedBody, /password_reset_notice/);

    const errResult = await sendTransactionalEmail(
      'https://mail.rodrow.workers.dev/send-email',
      buildEmailChangeAlertPayload({
        toEmail: 'old@example.com',
        toName: 'Tanvir',
        previousEmail: 'old@example.com',
        newEmail: 'new@example.com',
      }),
      {
        fetchImpl: async () => new Response('Bad Gateway', { status: 502 }),
      },
    );

    assert.equal(errResult.sent, false);
    assert.equal(errResult.skipped, false);
    assert.equal(errResult.reason, 'Worker responded with HTTP 502');
  });
});
