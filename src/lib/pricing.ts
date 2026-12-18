import type { CartItem, Coupon, OrderStatus, PaymentMethodId, Product, StoreSettings } from '../types/store';

export function getEffectivePrice(product: Pick<Product, 'price' | 'salePrice'>): number {
  if (typeof product.salePrice === 'number' && product.salePrice > 0 && product.salePrice < product.price) {
    return Math.round(product.salePrice);
  }
  return Math.round(product.price);
}

export function getDiscountPercent(product: Pick<Product, 'price' | 'salePrice'>): number {
  const effective = getEffectivePrice(product);
  if (effective >= product.price || product.price <= 0) return 0;
  return Math.round(((product.price - effective) / product.price) * 100);
}

export function calculateSubtotal(items: Array<Pick<CartItem, 'price' | 'salePrice' | 'quantity'>>): number {
  return items.reduce((sum, item) => {
    const qty = Math.max(0, Math.floor(item.quantity));
    return sum + getEffectivePrice(item) * qty;
  }, 0);
}

export function isDhakaDistrict(district: string): boolean {
  return district.trim().toLowerCase() === 'dhaka';
}

export function calculateDeliveryCharge(
  subtotal: number,
  district: string,
  settings: Pick<StoreSettings, 'dhakaDeliveryCharge' | 'outsideDhakaDeliveryCharge' | 'freeDeliveryThreshold'> & {
    districtCharges?: Record<string, number>;
  },
): number {
  if (subtotal <= 0) return 0;
  if (settings.freeDeliveryThreshold > 0 && subtotal >= settings.freeDeliveryThreshold) {
    return 0;
  }
  const override = settings.districtCharges?.[district];
  if (typeof override === 'number' && override >= 0) {
    return Math.round(override);
  }
  return isDhakaDistrict(district)
    ? Math.max(0, Math.round(settings.dhakaDeliveryCharge))
    : Math.max(0, Math.round(settings.outsideDhakaDeliveryCharge));
}

export interface CouponEvaluation {
  valid: boolean;
  discount: number;
  reason?: string;
}

export function evaluateCouponDiscount(
  subtotal: number,
  coupon: Coupon | null | undefined,
  nowMs: number = Date.now(),
): CouponEvaluation {
  if (!coupon) {
    return { valid: false, discount: 0, reason: 'Coupon not found.' };
  }
  if (!coupon.active) {
    return { valid: false, discount: 0, reason: 'This coupon is currently inactive.' };
  }
  if (coupon.usedCount >= coupon.maxUses) {
    return { valid: false, discount: 0, reason: 'Coupon usage limit has been reached.' };
  }
  const expiryMs = Date.parse(coupon.expiresAt);
  if (!Number.isNaN(expiryMs) && nowMs > expiryMs) {
    return { valid: false, discount: 0, reason: 'This coupon has expired.' };
  }
  if (subtotal < coupon.minOrder) {
    return {
      valid: false,
      discount: 0,
      reason: `Minimum order of ৳${coupon.minOrder.toLocaleString('en-US')} required.`,
    };
  }

  let discount = 0;
  if (coupon.type === 'percent') {
    discount = Math.round((subtotal * Math.min(100, Math.max(0, coupon.value))) / 100);
  } else {
    discount = Math.round(Math.max(0, coupon.value));
  }

  return {
    valid: true,
    discount: Math.min(subtotal, discount),
  };
}

export const COD_EXTRA_FEE = 5;

export function calculateOrderSummary(
  items: Array<Pick<CartItem, 'price' | 'salePrice' | 'quantity'>>,
  district: string,
  settings: Pick<StoreSettings, 'dhakaDeliveryCharge' | 'outsideDhakaDeliveryCharge' | 'freeDeliveryThreshold'> & {
    districtCharges?: Record<string, number>;
    codFee?: number;
  },
  coupon?: Coupon | null,
  nowMs: number = Date.now(),
  paymentMethod: PaymentMethodId = 'bkash',
) {
  const subtotal = calculateSubtotal(items);
  const couponResult = coupon ? evaluateCouponDiscount(subtotal, coupon, nowMs) : { valid: false, discount: 0 };
  const discount = couponResult.valid ? couponResult.discount : 0;
  const deliveryCharge = calculateDeliveryCharge(subtotal, district, settings);
  const codFee = subtotal > 0 && paymentMethod === 'cod' ? Math.max(0, Math.round(settings.codFee ?? COD_EXTRA_FEE)) : 0;
  const total = Math.max(0, subtotal + deliveryCharge + codFee - discount);

  return {
    subtotal,
    deliveryCharge,
    codFee,
    discount,
    total,
    couponApplied: couponResult.valid,
    couponReason: couponResult.reason,
  };
}

export function validateBdPhone(phone: string): boolean {
  const cleaned = phone.replace(/[\s\-()]/g, '');
  return /^(\+?88)?01[3-9][0-9]{8}$/.test(cleaned);
}

export function normalizeBdPhone(phone: string): string {
  const cleaned = phone.replace(/[\s\-()]/g, '');
  if (cleaned.startsWith('+88')) return cleaned.slice(3);
  if (cleaned.startsWith('88')) return cleaned.slice(2);
  return cleaned;
}

export function validateTrxId(trxId: string, method: PaymentMethodId): boolean {
  if (method === 'cod') return true;
  const trimmed = trxId.trim();
  return /^[A-Za-z0-9]{6,32}$/.test(trimmed);
}

export const ORDER_STATUS_FLOW: Record<OrderStatus, OrderStatus[]> = {
  pending: ['on_hold', 'confirmed', 'packed', 'shipped', 'cancelled'],
  on_hold: ['pending', 'confirmed', 'packed', 'cancelled'],
  confirmed: ['on_hold', 'packed', 'shipped', 'cancelled'],
  packed: ['on_hold', 'shipped', 'out_for_delivery', 'cancelled'],
  shipped: ['on_hold', 'out_for_delivery', 'delivered', 'cancelled'],
  out_for_delivery: ['on_hold', 'delivered', 'cancelled'],
  delivered: [],
  cancelled: [],
};

export function canTransitionOrderStatus(from: OrderStatus, to: OrderStatus): boolean {
  if (from === to) return true;
  return ORDER_STATUS_FLOW[from]?.includes(to) ?? false;
}
