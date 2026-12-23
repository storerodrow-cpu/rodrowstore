import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCleanSettingsWritePayload,
  composeOfferBannerText,
  encodePromoBanner,
  parsePromoBanner,
} from './promoBanner.ts';

test('parsePromoBanner and encodePromoBanner round-trip standard and alert modes cleanly', () => {
  assert.deepEqual(parsePromoBanner('Free delivery across Bangladesh on orders ৳3,500+'), {
    mode: 'banner',
    text: 'Free delivery across Bangladesh on orders ৳3,500+',
  });

  const encodedAlert = encodePromoBanner('Eid Flash Offer ends tonight!', 'alert');
  assert.equal(encodedAlert, '[ALERT] Eid Flash Offer ends tonight!');
  assert.deepEqual(parsePromoBanner(encodedAlert), {
    mode: 'alert',
    text: 'Eid Flash Offer ends tonight!',
  });
});

test('composeOfferBannerText combines free delivery threshold and active coupon cleanly', () => {
  assert.equal(
    composeOfferBannerText({
      freeDeliveryThreshold: 3500,
      coupon: { code: 'RODROW10', type: 'percent', value: 10, minOrder: 1000 },
    }),
    'Free delivery across Bangladesh on orders ৳3,500+ · Code RODROW10 for 10% off',
  );
  assert.equal(
    composeOfferBannerText({
      freeDeliveryThreshold: 0,
      coupon: { code: 'DHAKA200', type: 'fixed', value: 200, minOrder: 2500 },
    }),
    'Code DHAKA200 for ৳200 off',
  );
});

test('buildCleanSettingsWritePayload strips unknown keys and keeps required StoreSettings fields', () => {
  const payload = buildCleanSettingsWritePayload(
    {
      storeName: 'RODROW',
      cloudflareUploadEndpoint: 'https://legacy.invalid',
    } as Record<string, unknown>,
    {
      promoBannerActive: false,
      freeDeliveryThreshold: 4000,
    },
  );
  assert.equal('cloudflareUploadEndpoint' in payload, false);
  assert.equal(payload.promoBannerActive, false);
  assert.equal(payload.freeDeliveryThreshold, 4000);
  assert.ok(payload.paymentMethods);
});
