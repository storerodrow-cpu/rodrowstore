import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPaymentReturnUrls, parsePaymentCallbackUrl } from './payment';
import { resolveCloudflareImageUrl } from './media';
import { calculateReviewSummary, findEligibleOrderForProduct } from './reviews';
import type { Order, Review } from '../types/store';

test('buildPaymentReturnUrls generates web URLs and Capacitor deep links cleanly', () => {
  const webUrls = buildPaymentReturnUrls('RDR-100001', false, 'https://rodrow.com');
  assert.equal(webUrls.successUrl, 'https://rodrow.com/order-success/RDR-100001');
  assert.equal(webUrls.cancelUrl, 'https://rodrow.com/checkout?payment=cancelled&order=RDR-100001');

  const apkUrls = buildPaymentReturnUrls('RDR-100001', true, 'http://localhost');
  assert.equal(apkUrls.successUrl, 'rodrow://payment/callback?order=RDR-100001&status=success');
});

test('parsePaymentCallbackUrl extracts orderNumber and status from deep link or web callback', () => {
  const parsed = parsePaymentCallbackUrl('rodrow://payment/callback?order=RDR-100001&status=success&paymentID=TR123');
  assert.equal(parsed.orderNumber, 'RDR-100001');
  assert.equal(parsed.status, 'success');
  assert.equal(parsed.paymentId, 'TR123');
});

test('resolveCloudflareImageUrl resolves R2 CDN paths without altering local assets or absolute URLs', () => {
  assert.equal(
    resolveCloudflareImageUrl('products/watch.jpg', 'https://pub-12345.r2.dev'),
    'https://pub-12345.r2.dev/products/watch.jpg',
  );
  assert.equal(
    resolveCloudflareImageUrl('/src/assets/images/watch.jpg', 'https://pub-12345.r2.dev'),
    '/src/assets/images/watch.jpg',
  );
  assert.equal(
    resolveCloudflareImageUrl('https://pub-12345.r2.dev/products/watch.webp', 'https://cdn.rodrow.com'),
    'https://pub-12345.r2.dev/products/watch.webp',
  );
});

test('findEligibleOrderForProduct only grants review eligibility to non-cancelled buyers of that product', () => {
  const orders: Order[] = [
    {
      id: 'RDR-1',
      orderNumber: 'RDR-1',
      uid: 'u1',
      customerName: 'A',
      phone: '01712345678',
      address: 'Dhaka',
      district: 'Dhaka',
      productIds: ['prod-a'],
      items: [{ productId: 'prod-a', name: 'A', image: '', unitPrice: 100, quantity: 1, lineTotal: 100 }],
      subtotal: 100,
      deliveryCharge: 60,
      discount: 0,
      total: 160,
      paymentMethod: 'cod',
      paymentStatus: 'cod_due',
      status: 'cancelled',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'RDR-2',
      orderNumber: 'RDR-2',
      uid: 'u1',
      customerName: 'A',
      phone: '01712345678',
      address: 'Dhaka',
      district: 'Dhaka',
      productIds: ['prod-b'],
      items: [{ productId: 'prod-b', name: 'B', image: '', unitPrice: 200, quantity: 1, lineTotal: 200 }],
      subtotal: 200,
      deliveryCharge: 60,
      discount: 0,
      total: 260,
      paymentMethod: 'cod',
      paymentStatus: 'cod_due',
      status: 'confirmed',
      createdAt: '',
      updatedAt: '',
    },
  ];

  assert.equal(findEligibleOrderForProduct(orders, 'prod-a'), null);
  assert.equal(findEligibleOrderForProduct(orders, 'prod-b')?.orderNumber, 'RDR-2');
});

test('calculateReviewSummary computes rounded average rating', () => {
  const reviews: Review[] = [
    { id: '1', productId: 'p1', uid: 'u1', userName: 'A', orderId: 'o1', rating: 5, comment: 'Great', images: [], verifiedPurchase: true, createdAt: '' },
    { id: '2', productId: 'p1', uid: 'u2', userName: 'B', orderId: 'o2', rating: 4, comment: 'Good', images: [], verifiedPurchase: true, createdAt: '' },
  ];
  assert.deepEqual(calculateReviewSummary(reviews), { averageRating: 4.5, totalReviews: 2 });
});
