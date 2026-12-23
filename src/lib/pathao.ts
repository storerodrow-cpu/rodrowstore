import type { Order, OrderStatus } from '../types/store';

export const PATHAO_PRODUCTION_BASE_URL = 'https://api-hermes.pathao.com';
export const PATHAO_SANDBOX_BASE_URL = 'https://courier-api-sandbox.pathao.com';

export interface PathaoCity {
  city_id: number;
  city_name: string;
}

export interface PathaoZone {
  zone_id: number;
  zone_name: string;
}

export interface PathaoArea {
  area_id: number;
  area_name: string;
  home_delivery_available?: boolean;
  pickup_available?: boolean;
}

export interface PathaoStore {
  store_id: number;
  store_name: string;
  store_address?: string;
  is_default_store?: boolean;
  is_active?: number | boolean;
  city_id?: number;
  zone_id?: number;
}

export interface PathaoBaseUrlResolution {
  baseUrl: string;
  mode: 'production' | 'sandbox';
  valid: boolean;
}

/**
 * Strictly allowlists only official Pathao Merchant API HTTPS origins to block SSRF.
 */
export function resolvePathaoBaseUrl(raw?: string): PathaoBaseUrlResolution {
  const cleaned = (raw || '').trim().replace(/\/+$/, '');
  if (!cleaned || /^prod(uction)?$/i.test(cleaned)) {
    return { baseUrl: PATHAO_PRODUCTION_BASE_URL, mode: 'production', valid: true };
  }
  if (/^sandbox$/i.test(cleaned)) {
    return { baseUrl: PATHAO_SANDBOX_BASE_URL, mode: 'sandbox', valid: true };
  }

  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:') {
      return { baseUrl: PATHAO_PRODUCTION_BASE_URL, mode: 'production', valid: false };
    }
    const origin = parsed.origin.toLowerCase();
    if (origin === PATHAO_PRODUCTION_BASE_URL) {
      return { baseUrl: PATHAO_PRODUCTION_BASE_URL, mode: 'production', valid: true };
    }
    if (origin === PATHAO_SANDBOX_BASE_URL) {
      return { baseUrl: PATHAO_SANDBOX_BASE_URL, mode: 'sandbox', valid: true };
    }
    return { baseUrl: PATHAO_PRODUCTION_BASE_URL, mode: 'production', valid: false };
  } catch {
    return { baseUrl: PATHAO_PRODUCTION_BASE_URL, mode: 'production', valid: false };
  }
}

/**
 * Normalizes Bangladeshi mobile numbers to Pathao's 11-digit local format (01XXXXXXXXX).
 */
export function normalizePathaoPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('8801') && digits.length === 13) {
    return `0${digits.slice(3)}`;
  }
  if (digits.startsWith('01') && digits.length === 11) {
    return digits;
  }
  if (digits.startsWith('1') && digits.length === 10) {
    return `0${digits}`;
  }
  return digits.slice(0, 14);
}

export function isValidPathaoPhone(phone: string): boolean {
  return /^01[3-9]\d{8}$/.test(normalizePathaoPhone(phone));
}

export function isValidPathaoConsignmentId(id: string): boolean {
  return /^[A-Za-z0-9_-]{4,40}$/.test(id.trim());
}

/**
 * Builds Pathao's public customer tracking URL (auto-populated from consignment ID, no merchant login needed).
 */
export function getPathaoPublicTrackingUrl(consignmentId: string): string {
  const cleaned = consignmentId.trim();
  return `https://merchant.pathao.com/public-tracking?consignment_id=${encodeURIComponent(cleaned)}`;
}

/**
 * Computes Cash-on-Delivery collection amount for Pathao.
 * Prepaid verified orders collect 0 BDT; COD orders collect the payable total.
 */
export function calculatePathaoCollectAmount(
  order: Pick<Order, 'paymentMethod' | 'paymentStatus' | 'total'>,
): number {
  if (order.paymentMethod === 'cod') {
    return Math.max(0, Math.round(Number(order.total) || 0));
  }
  if (order.paymentStatus === 'verified' || order.paymentStatus === 'refunded') {
    return 0;
  }
  // Unverified online TrxID: still default to 0 only after admin verifies, or keep full amount if not verified yet.
  return Math.max(0, Math.round(Number(order.total) || 0));
}

const DISTRICT_ALIASES: Record<string, string[]> = {
  dhaka: ['dhaka'],
  chattogram: ['chattogram', 'chittagong'],
  cumilla: ['cumilla', 'comilla'],
  bogura: ['bogura', 'bogra'],
  barishal: ['barishal', 'barisal'],
  jashore: ['jashore', 'jessore'],
  "cox's bazar": ["cox's bazar", 'coxs bazar', 'cox bazar'],
  sylhet: ['sylhet'],
  rajshahi: ['rajshahi'],
  khulna: ['khulna'],
  rangpur: ['rangpur'],
  mymensingh: ['mymensingh'],
  gazipur: ['gazipur'],
  narayanganj: ['narayanganj'],
  savar: ['savar'],
};

export function suggestPathaoCityId(district: string, cities: PathaoCity[]): number | null {
  if (!district || cities.length === 0) return null;
  const norm = district.trim().toLowerCase();
  const candidates = DISTRICT_ALIASES[norm] || [norm];

  for (const cand of candidates) {
    const exact = cities.find((c) => c.city_name.trim().toLowerCase() === cand);
    if (exact) return exact.city_id;
  }
  for (const cand of candidates) {
    const partial = cities.find((c) => c.city_name.trim().toLowerCase().includes(cand));
    if (partial) return partial.city_id;
  }
  return null;
}

export interface PathaoOrderCreateInput {
  storeId: number;
  merchantOrderId: string;
  recipientName: string;
  recipientPhone: string;
  recipientAddress: string;
  recipientCity?: number;
  recipientZone?: number;
  recipientArea?: number;
  deliveryType?: 48 | 12;
  itemType?: 1 | 2;
  itemQuantity: number;
  itemWeight: number;
  itemDescription?: string;
  specialInstruction?: string;
  amountToCollect: number;
}

export interface PathaoOrderApiPayload {
  store_id: number;
  merchant_order_id: string;
  recipient_name: string;
  recipient_phone: string;
  recipient_address: string;
  recipient_city?: number;
  recipient_zone?: number;
  recipient_area?: number;
  delivery_type: 48 | 12;
  item_type: 1 | 2;
  special_instruction?: string;
  item_quantity: number;
  item_weight: string;
  item_description?: string;
  amount_to_collect: number;
}

export function buildPathaoOrderPayload(
  input: PathaoOrderCreateInput,
): { ok: true; payload: PathaoOrderApiPayload } | { ok: false; error: string } {
  const storeId = Math.floor(Number(input.storeId));
  if (!Number.isFinite(storeId) || storeId <= 0) {
    return { ok: false, error: 'A valid Pathao pickup Store ID is required.' };
  }

  const merchantOrderId = input.merchantOrderId.trim().slice(0, 40);
  if (!merchantOrderId) {
    return { ok: false, error: 'Merchant order number is required.' };
  }

  const recipientName = input.recipientName.trim().slice(0, 100);
  if (recipientName.length < 2) {
    return { ok: false, error: 'Recipient name must be at least 2 characters.' };
  }

  const recipientPhone = normalizePathaoPhone(input.recipientPhone);
  if (!/^01[3-9]\d{8}$/.test(recipientPhone)) {
    return { ok: false, error: 'Recipient phone must be a valid 11-digit Bangladeshi mobile number (01XXXXXXXXX).' };
  }

  const recipientAddress = input.recipientAddress.trim().slice(0, 220);
  if (recipientAddress.length < 10) {
    return {
      ok: false,
      error: 'Recipient address must be at least 10 characters for Pathao booking (include house/road/area).',
    };
  }

  const qty = Math.max(1, Math.min(500, Math.floor(Number(input.itemQuantity) || 1)));
  const weightNum = Number(input.itemWeight);
  const clampedWeight = Number.isFinite(weightNum) ? Math.min(10, Math.max(0.5, weightNum)) : 0.5;
  const amountToCollect = Math.max(0, Math.round(Number(input.amountToCollect) || 0));

  const payload: PathaoOrderApiPayload = {
    store_id: storeId,
    merchant_order_id: merchantOrderId,
    recipient_name: recipientName,
    recipient_phone: recipientPhone,
    recipient_address: recipientAddress,
    delivery_type: input.deliveryType === 12 ? 12 : 48,
    item_type: input.itemType === 1 ? 1 : 2,
    item_quantity: qty,
    item_weight: clampedWeight.toFixed(2).replace(/\.00$/, ''),
    amount_to_collect: amountToCollect,
  };

  if (input.recipientCity && Number(input.recipientCity) > 0) {
    payload.recipient_city = Math.floor(Number(input.recipientCity));
  }
  if (input.recipientZone && Number(input.recipientZone) > 0) {
    payload.recipient_zone = Math.floor(Number(input.recipientZone));
  }
  if (input.recipientArea && Number(input.recipientArea) > 0) {
    payload.recipient_area = Math.floor(Number(input.recipientArea));
  }
  if (input.specialInstruction?.trim()) {
    payload.special_instruction = input.specialInstruction.trim().slice(0, 200);
  }
  if (input.itemDescription?.trim()) {
    payload.item_description = input.itemDescription.trim().slice(0, 200);
  }

  return { ok: true, payload };
}

export interface PathaoStoreCreateInput {
  name: string;
  contactName: string;
  contactNumber: string;
  secondaryContact?: string;
  address: string;
  cityId: number;
  zoneId: number;
  areaId: number;
}

export function buildPathaoStorePayload(input: PathaoStoreCreateInput):
  | {
      ok: true;
      payload: {
        name: string;
        contact_name: string;
        contact_number: string;
        secondary_contact?: string;
        address: string;
        city_id: number;
        zone_id: number;
        area_id: number;
      };
    }
  | { ok: false; error: string } {
  const name = input.name.trim().slice(0, 50);
  if (name.length < 3) {
    return { ok: false, error: 'Store name must be 3–50 characters.' };
  }
  const contactName = input.contactName.trim().slice(0, 50);
  if (contactName.length < 3) {
    return { ok: false, error: 'Contact person name must be 3–50 characters.' };
  }
  const contactNumber = normalizePathaoPhone(input.contactNumber);
  if (!/^01[3-9]\d{8}$/.test(contactNumber)) {
    return { ok: false, error: 'Contact phone must be a valid 11-digit BD number (01XXXXXXXXX).' };
  }
  const address = input.address.trim().slice(0, 120);
  if (address.length < 15) {
    return { ok: false, error: 'Pickup store address must be 15–120 characters.' };
  }
  const cityId = Math.floor(Number(input.cityId));
  const zoneId = Math.floor(Number(input.zoneId));
  const areaId = Math.floor(Number(input.areaId));
  if (!cityId || !zoneId || !areaId) {
    return { ok: false, error: 'City, Zone, and Area are required to create a Pathao pickup store.' };
  }

  const secondaryContact = input.secondaryContact ? normalizePathaoPhone(input.secondaryContact) : '';
  return {
    ok: true,
    payload: {
      name,
      contact_name: contactName,
      contact_number: contactNumber,
      ...(secondaryContact && /^01[3-9]\d{8}$/.test(secondaryContact)
        ? { secondary_contact: secondaryContact }
        : {}),
      address,
      city_id: cityId,
      zone_id: zoneId,
      area_id: areaId,
    },
  };
}

export interface PathaoPriceInput {
  storeId: number;
  itemType?: 1 | 2;
  deliveryType?: 48 | 12;
  itemWeight: number;
  recipientCity: number;
  recipientZone: number;
}

export function buildPathaoPricePayload(input: PathaoPriceInput):
  | {
      ok: true;
      payload: {
        store_id: number;
        item_type: 1 | 2;
        delivery_type: 48 | 12;
        item_weight: number;
        recipient_city: number;
        recipient_zone: number;
      };
    }
  | { ok: false; error: string } {
  const storeId = Math.floor(Number(input.storeId));
  const cityId = Math.floor(Number(input.recipientCity));
  const zoneId = Math.floor(Number(input.recipientZone));
  if (!storeId || !cityId || !zoneId) {
    return { ok: false, error: 'Store ID, City, and Zone are required for Pathao price calculation.' };
  }
  const weight = Math.min(10, Math.max(0.5, Number(input.itemWeight) || 0.5));
  return {
    ok: true,
    payload: {
      store_id: storeId,
      item_type: input.itemType === 1 ? 1 : 2,
      delivery_type: input.deliveryType === 12 ? 12 : 48,
      item_weight: Number(weight.toFixed(2)),
      recipient_city: cityId,
      recipient_zone: zoneId,
    },
  };
}

export type PathaoPipelineStageKey =
  | 'pickup_requested'
  | 'picked'
  | 'sorting_hub'
  | 'in_transit'
  | 'last_mile_hub'
  | 'out_for_delivery'
  | 'delivered';

export interface PathaoPipelineStep {
  key: PathaoPipelineStageKey;
  label: string;
  shortLabel: string;
  description: string;
}

export const PATHAO_PIPELINE_STEPS: PathaoPipelineStep[] = [
  {
    key: 'pickup_requested',
    label: 'Pickup Requested',
    shortLabel: 'Pickup Req.',
    description: 'Booked with Pathao; pickup rider queued for collection from RODROW.',
  },
  {
    key: 'picked',
    label: 'Picked Up',
    shortLabel: 'Picked',
    description: 'Pathao rider collected the parcel from RODROW warehouse.',
  },
  {
    key: 'sorting_hub',
    label: 'At Sorting Hub',
    shortLabel: 'Sorting Hub',
    description: 'Parcel scanned and sorted at Pathao central sorting facility.',
  },
  {
    key: 'in_transit',
    label: 'Shipped / In Transit',
    shortLabel: 'In Transit',
    description: 'Moving between hubs toward the destination city.',
  },
  {
    key: 'last_mile_hub',
    label: 'Received at Delivery Hub',
    shortLabel: 'Dest. Hub',
    description: 'Arrived at the Pathao last-mile hub near your delivery address.',
  },
  {
    key: 'out_for_delivery',
    label: 'Out for Delivery',
    shortLabel: 'With Rider',
    description: 'Assigned to a Pathao delivery rider for doorstep drop-off.',
  },
  {
    key: 'delivered',
    label: 'Delivered',
    shortLabel: 'Delivered',
    description: 'Parcel successfully handed over by Pathao.',
  },
];

export interface PathaoLiveStatusMapping {
  rawStatus: string;
  rawSlug: string;
  stageKey: PathaoPipelineStageKey;
  stageIndex: number;
  label: string;
  subtitle: string;
  mappedOrderStatus: OrderStatus;
  alertKind?: 'hold' | 'return' | 'failed';
}

export function mapPathaoStatusToPipeline(
  orderStatusSlug?: string,
  orderStatus?: string,
): PathaoLiveStatusMapping {
  const rawSlug = (orderStatusSlug || '').trim();
  const rawStatus = (orderStatus || '').trim();
  const token = `${rawSlug} ${rawStatus}`.toLowerCase().replace(/[\s-]+/g, '_');

  const build = (
    stageKey: PathaoPipelineStageKey,
    label: string,
    subtitle: string,
    mappedOrderStatus: OrderStatus,
    alertKind?: 'hold' | 'return' | 'failed',
  ): PathaoLiveStatusMapping => ({
    rawStatus: rawStatus || rawSlug || label,
    rawSlug: rawSlug || stageKey,
    stageKey,
    stageIndex: PATHAO_PIPELINE_STEPS.findIndex((s) => s.key === stageKey),
    label,
    subtitle,
    mappedOrderStatus,
    ...(alertKind ? { alertKind } : {}),
  });

  if (token.includes('partial_delivery')) {
    return build(
      'delivered',
      'Partially Delivered',
      'Pathao marked this consignment as partially delivered.',
      'delivered',
    );
  }
  if (token.includes('payment_invoice') || token === 'delivered' || token.includes('delivered')) {
    return build(
      'delivered',
      'Delivered by Pathao',
      'Your parcel was delivered successfully by Pathao Courier.',
      'delivered',
    );
  }
  if (token.includes('pickup_cancel') || token.includes('cancelled') || token.includes('canceled')) {
    return build(
      'pickup_requested',
      'Pickup Cancelled',
      'Pathao pickup request was cancelled before collection.',
      'cancelled',
      'failed',
    );
  }
  if (token.includes('return_ongoing') || token.includes('returned') || token.includes('return')) {
    return build(
      'last_mile_hub',
      rawStatus || 'Returning to Merchant',
      'Pathao is returning this parcel back to the merchant hub.',
      'on_hold',
      'return',
    );
  }
  if (token.includes('delivery_failed') || token.includes('pickup_failed') || token.includes('hold')) {
    const isPickupStage = token.includes('pickup_failed');
    return build(
      isPickupStage ? 'pickup_requested' : 'last_mile_hub',
      rawStatus || (isPickupStage ? 'Pickup Attempt Failed' : 'On Hold at Pathao Hub'),
      isPickupStage
        ? 'Pathao could not complete pickup on the first attempt and will retry.'
        : 'Delivery is temporarily on hold at Pathao hub (rider may call to reschedule).',
      'on_hold',
      'hold',
    );
  }
  if (token.includes('assigned_for_delivery') || token.includes('out_for_delivery')) {
    return build(
      'out_for_delivery',
      'Out for Delivery',
      'Pathao delivery rider is on the way with your parcel.',
      'out_for_delivery',
    );
  }
  if (token.includes('last_mile') || token.includes('destination_hub')) {
    return build(
      'last_mile_hub',
      'Received at Delivery Hub',
      'Arrived at the local Pathao destination hub; awaiting delivery rider assignment.',
      'shipped',
    );
  }
  if (token.includes('in_transit') || token.includes('transit')) {
    return build(
      'in_transit',
      'Shipped · In Transit',
      'Parcel is in transit between Pathao hubs toward the destination city.',
      'shipped',
    );
  }
  if (token.includes('sorting_hub') || token.includes('received_at_hub') || token.includes('at_hub')) {
    return build(
      'sorting_hub',
      'Received at Pathao Sorting Hub',
      'Scanned at Pathao sorting hub for dispatch routing.',
      'shipped',
    );
  }
  if (token.includes('picked')) {
    return build(
      'picked',
      'Picked Up by Pathao',
      'Pathao pickup agent has collected the parcel from RODROW warehouse.',
      'shipped',
    );
  }
  if (token.includes('assigned_for_pickup')) {
    return build(
      'pickup_requested',
      'Rider Assigned for Pickup',
      'Pathao rider is assigned to collect the parcel from RODROW warehouse.',
      'shipped',
    );
  }

  return build(
    'pickup_requested',
    rawStatus || 'Pickup Requested',
    'Order registered on Pathao Courier; awaiting rider pickup.',
    'shipped',
  );
}


