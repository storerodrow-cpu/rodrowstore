import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDeliveryCharge,
  calculateOrderSummary,
  calculateSubtotal,
  canTransitionOrderStatus,
  evaluateCouponDiscount,
  getEffectivePrice,
  normalizeBdPhone,
  validateBdPhone,
  validateTrxId,
} from './pricing';
import { formatBDT, toBanglaDigits } from './format';
import { getDistrictsForDivision, getUpazilasForDistrict } from './bdLocations';
import type { Coupon } from '../types/store';

const defaultSettings = {
  dhakaDeliveryCharge: 60,
  outsideDhakaDeliveryCharge: 120,
  freeDeliveryThreshold: 3500,
};

test('getEffectivePrice uses valid salePrice and falls back to regular price', () => {
  assert.equal(getEffectivePrice({ price: 2000, salePrice: 1490 }), 1490);
  assert.equal(getEffectivePrice({ price: 2000, salePrice: null }), 2000);
  assert.equal(getEffectivePrice({ price: 2000, salePrice: 2500 }), 2000);
});

test('calculateSubtotal sums line items using sale prices', () => {
  const subtotal = calculateSubtotal([
    { price: 2000, salePrice: 1500, quantity: 2 },
    { price: 800, salePrice: null, quantity: 1 },
  ]);
  assert.equal(subtotal, 3800);
});

test('calculateDeliveryCharge distinguishes Dhaka, custom district override, Outside Dhaka, and free threshold', () => {
  assert.equal(calculateDeliveryCharge(1200, 'Dhaka', defaultSettings), 60);
  assert.equal(calculateDeliveryCharge(1200, 'Chattogram', defaultSettings), 120);
  assert.equal(
    calculateDeliveryCharge(1200, 'Chattogram', { ...defaultSettings, districtCharges: { Chattogram: 95 } }),
    95,
  );
  assert.equal(calculateDeliveryCharge(3500, 'Sylhet', defaultSettings), 0);
  assert.equal(calculateDeliveryCharge(0, 'Dhaka', defaultSettings), 0);
});

test('evaluateCouponDiscount enforces active, expiry, usage limit, and minOrder', () => {
  const activeCoupon: Coupon = {
    code: 'RODROW10',
    type: 'percent',
    value: 10,
    minOrder: 1000,
    maxUses: 100,
    usedCount: 5,
    expiresAt: '2030-12-31T23:59:59.000Z',
    active: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  };

  const ok = evaluateCouponDiscount(2000, activeCoupon, Date.parse('2026-06-01T00:00:00Z'));
  assert.equal(ok.valid, true);
  assert.equal(ok.discount, 200);

  const belowMin = evaluateCouponDiscount(500, activeCoupon, Date.parse('2026-06-01T00:00:00Z'));
  assert.equal(belowMin.valid, false);

  const expired = evaluateCouponDiscount(2000, { ...activeCoupon, expiresAt: '2025-01-01T00:00:00Z' }, Date.parse('2026-06-01T00:00:00Z'));
  assert.equal(expired.valid, false);

  const exhausted = evaluateCouponDiscount(2000, { ...activeCoupon, usedCount: 100 }, Date.parse('2026-06-01T00:00:00Z'));
  assert.equal(exhausted.valid, false);
});

test('calculateOrderSummary computes total accurately', () => {
  const coupon: Coupon = {
    code: 'FLAT200',
    type: 'fixed',
    value: 200,
    minOrder: 1000,
    maxUses: 50,
    usedCount: 1,
    expiresAt: '2030-12-31T23:59:59.000Z',
    active: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  };

  const sendMoneySummary = calculateOrderSummary(
    [{ price: 2500, salePrice: 2000, quantity: 1 }],
    'Rajshahi',
    defaultSettings,
    coupon,
    Date.parse('2026-06-01T00:00:00Z'),
    'bkash',
  );

  assert.equal(sendMoneySummary.subtotal, 2000);
  assert.equal(sendMoneySummary.deliveryCharge, 120);
  assert.equal(sendMoneySummary.codFee, 0);
  assert.equal(sendMoneySummary.discount, 200);
  assert.equal(sendMoneySummary.total, 1920);

  const codSummary = calculateOrderSummary(
    [{ price: 2500, salePrice: 2000, quantity: 1 }],
    'Rajshahi',
    defaultSettings,
    coupon,
    Date.parse('2026-06-01T00:00:00Z'),
    'cod',
  );
  assert.equal(codSummary.codFee, 5);
  assert.equal(codSummary.total, 1925);
});

test('BD phone and trxId validators handle Bangladeshi formats and Send Money wallets', () => {
  assert.equal(validateBdPhone('01712345678'), true);
  assert.equal(validateBdPhone('+8801812345678'), true);
  assert.equal(validateBdPhone('01212345678'), false);
  assert.equal(normalizeBdPhone('+8801712-345678'), '01712345678');

  assert.equal(validateTrxId('BKS9A2K4L1', 'bkash'), true);
  assert.equal(validateTrxId('UPY8X2M9Q1', 'upay'), true);
  assert.equal(validateTrxId('123', 'nagad'), false);
  assert.equal(validateTrxId('', 'cod'), true);
});

test('order status workflow supports full lifecycle including on_hold and prevents illegal backwards transitions', () => {
  assert.equal(canTransitionOrderStatus('pending', 'on_hold'), true);
  assert.equal(canTransitionOrderStatus('on_hold', 'confirmed'), true);
  assert.equal(canTransitionOrderStatus('on_hold', 'cancelled'), true);
  assert.equal(canTransitionOrderStatus('pending', 'confirmed'), true);
  assert.equal(canTransitionOrderStatus('confirmed', 'packed'), true);
  assert.equal(canTransitionOrderStatus('packed', 'out_for_delivery'), true);
  assert.equal(canTransitionOrderStatus('out_for_delivery', 'delivered'), true);
  assert.equal(canTransitionOrderStatus('delivered', 'pending'), false);
});

test('Bangla digit conversion and BD Division/District/Upazila cascade work properly', () => {
  assert.equal(toBanglaDigits('1,490'), '১,৪৯০');
  assert.equal(formatBDT(1490, true), '৳১,৪৯০');
  assert.ok(getDistrictsForDivision('Chattogram').includes("Cox's Bazar"));
  assert.ok(getUpazilasForDistrict('Dhaka', 'Dhaka').includes('Dhanmondi'));
});
