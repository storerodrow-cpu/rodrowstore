import { auth } from './firebase';
import type {
  PathaoArea,
  PathaoCity,
  PathaoLiveStatusMapping,
  PathaoPipelineStageKey,
  PathaoStore,
  PathaoZone,
} from './pathao';
import type { OrderStatus } from '../types/store';

export interface PathaoServerStatus {
  apiReachable: boolean;
  configured: boolean;
  mode: 'production' | 'sandbox';
  baseUrlValid: boolean;
  autoBookOnCheckout: false;
  defaultStoreId: number | null;
  envFlags: {
    hasClientId: boolean;
    hasClientSecret: boolean;
    hasUsername: boolean;
    hasPassword: boolean;
    hasStoreId: boolean;
  };
  live?: {
    ok: boolean;
    message: string;
    storeCount?: number;
    stores?: PathaoStore[];
  };
  error?: string;
}

export interface PathaoBookInput {
  storeId?: number;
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

export interface PathaoBookResult {
  booked: boolean;
  consignmentId?: string;
  merchantOrderId?: string;
  orderStatus?: string;
  deliveryFee?: number | null;
  error?: string;
}

export interface PathaoBulkBookResult {
  accepted: boolean;
  count?: number;
  message?: string;
  error?: string;
}

export interface PathaoOrderInfoResult {
  ok: boolean;
  consignmentId?: string;
  orderStatus?: string;
  orderStatusSlug?: string;
  updatedAt?: string;
  mapped?: PathaoLiveStatusMapping;
  raw?: Record<string, unknown>;
  error?: string;
}

export interface PublicPathaoTrackResult {
  ok: boolean;
  configured?: boolean;
  consignmentId?: string;
  orderStatus?: string;
  orderStatusSlug?: string;
  updatedAt?: string;
  stageKey?: PathaoPipelineStageKey;
  stageIndex?: number;
  label?: string;
  subtitle?: string;
  mappedOrderStatus?: OrderStatus;
  alertKind?: 'hold' | 'return' | 'failed';
  error?: string;
}

export interface PathaoPriceEstimateResult {
  ok: boolean;
  price?: number;
  discount?: number;
  promoDiscount?: number;
  codEnabled?: boolean;
  codPercentage?: number;
  finalPrice?: number;
  error?: string;
}

export interface PathaoCreateStoreInput {
  name: string;
  contactName: string;
  contactNumber: string;
  secondaryContact?: string;
  address: string;
  cityId: number;
  zoneId: number;
  areaId: number;
}

async function getAdminAuthHeaders(): Promise<Record<string, string>> {
  const token = await auth.currentUser?.getIdToken().catch(() => '');
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// Public read-only Checkout location helpers (no credentials or merchant info exposed)
export async function fetchPublicPathaoCities(): Promise<{ available: boolean; cities: PathaoCity[] }> {
  try {
    const res = await fetch('/api/courier/pathao/public/cities', {
      headers: { accept: 'application/json' },
    });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!res.ok || !contentType.includes('application/json')) {
      return { available: false, cities: [] };
    }
    const data = (await res.json()) as { available?: boolean; cities?: PathaoCity[] };
    return {
      available: Boolean(data.available && Array.isArray(data.cities) && data.cities.length > 0),
      cities: Array.isArray(data.cities) ? data.cities : [],
    };
  } catch {
    return { available: false, cities: [] };
  }
}

export async function fetchPublicPathaoZones(cityId: number): Promise<PathaoZone[]> {
  try {
    const res = await fetch(`/api/courier/pathao/public/zones/${encodeURIComponent(String(cityId))}`, {
      headers: { accept: 'application/json' },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { zones?: PathaoZone[] };
    return Array.isArray(data.zones) ? data.zones : [];
  } catch {
    return [];
  }
}

export async function fetchPublicPathaoAreas(zoneId: number): Promise<PathaoArea[]> {
  try {
    const res = await fetch(`/api/courier/pathao/public/areas/${encodeURIComponent(String(zoneId))}`, {
      headers: { accept: 'application/json' },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { areas?: PathaoArea[] };
    return Array.isArray(data.areas) ? data.areas : [];
  } catch {
    return [];
  }
}

export async function fetchPublicPathaoTracking(
  consignmentId: string,
  forceRefresh = false,
): Promise<PublicPathaoTrackResult> {
  try {
    const clean = consignmentId.trim();
    if (!clean) return { ok: false, error: 'Missing consignment ID.' };
    const qs = forceRefresh ? '?refresh=true' : '';
    const res = await fetch(`/api/courier/pathao/public/track/${encodeURIComponent(clean)}${qs}`, {
      headers: { accept: 'application/json' },
    });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('application/json')) {
      return { ok: false, error: `HTTP ${res.status}` };
    }
    return (await res.json()) as PublicPathaoTrackResult;
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unable to reach live courier tracking.' };
  }
}

export async function fetchPathaoStatus(checkLive = false): Promise<PathaoServerStatus> {
  try {
    const authHeaders = await getAdminAuthHeaders();
    const res = await fetch(checkLive ? '/api/courier/pathao/status?live=true' : '/api/courier/pathao/status', {
      method: 'GET',
      headers: { accept: 'application/json', ...authHeaders },
    });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('application/json')) {
      return {
        apiReachable: false,
        configured: false,
        mode: 'production',
        baseUrlValid: true,
        autoBookOnCheckout: false,
        defaultStoreId: null,
        envFlags: {
          hasClientId: false,
          hasClientSecret: false,
          hasUsername: false,
          hasPassword: false,
          hasStoreId: false,
        },
        error: `Courier backend unreachable (HTTP ${res.status}).`,
      };
    }
    const data = (await res.json()) as Partial<PathaoServerStatus>;
    if (!res.ok) {
      return {
        apiReachable: true,
        configured: false,
        mode: data.mode || 'production',
        baseUrlValid: data.baseUrlValid ?? true,
        autoBookOnCheckout: false,
        defaultStoreId: null,
        envFlags: data.envFlags || {
          hasClientId: false,
          hasClientSecret: false,
          hasUsername: false,
          hasPassword: false,
          hasStoreId: false,
        },
        error: data.error || `Request failed (HTTP ${res.status}).`,
      };
    }
    return {
      apiReachable: true,
      configured: Boolean(data.configured),
      mode: data.mode === 'sandbox' ? 'sandbox' : 'production',
      baseUrlValid: data.baseUrlValid ?? true,
      autoBookOnCheckout: false,
      defaultStoreId: typeof data.defaultStoreId === 'number' ? data.defaultStoreId : null,
      envFlags: data.envFlags || {
        hasClientId: false,
        hasClientSecret: false,
        hasUsername: false,
        hasPassword: false,
        hasStoreId: false,
      },
      live: data.live,
    };
  } catch (err) {
    return {
      apiReachable: false,
      configured: false,
      mode: 'production',
      baseUrlValid: true,
      autoBookOnCheckout: false,
      defaultStoreId: null,
      envFlags: {
        hasClientId: false,
        hasClientSecret: false,
        hasUsername: false,
        hasPassword: false,
        hasStoreId: false,
      },
      error: err instanceof Error ? err.message : 'Unable to reach courier API.',
    };
  }
}

export async function fetchPathaoStores(): Promise<{ stores: PathaoStore[]; error?: string }> {
  try {
    const authHeaders = await getAdminAuthHeaders();
    const res = await fetch('/api/courier/pathao/stores', {
      headers: { accept: 'application/json', ...authHeaders },
    });
    const data = (await res.json().catch(() => ({}))) as { stores?: PathaoStore[]; error?: string };
    if (!res.ok) return { stores: [], error: data.error || `HTTP ${res.status}` };
    return { stores: Array.isArray(data.stores) ? data.stores : [] };
  } catch (err) {
    return { stores: [], error: err instanceof Error ? err.message : 'Failed to load Pathao stores.' };
  }
}

export async function createPathaoStore(
  input: PathaoCreateStoreInput,
): Promise<{ created: boolean; message?: string; error?: string }> {
  try {
    const authHeaders = await getAdminAuthHeaders();
    const res = await fetch('/api/courier/pathao/stores', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        ...authHeaders,
      },
      body: JSON.stringify(input),
    });
    const data = (await res.json().catch(() => ({}))) as {
      created?: boolean;
      message?: string;
      error?: string;
    };
    if (!res.ok || !data.created) {
      return { created: false, error: data.error || `Failed to create store (HTTP ${res.status}).` };
    }
    return { created: true, message: data.message };
  } catch (err) {
    return { created: false, error: err instanceof Error ? err.message : 'Network error creating Pathao store.' };
  }
}

export async function fetchPathaoCities(): Promise<{ cities: PathaoCity[]; error?: string }> {
  try {
    const authHeaders = await getAdminAuthHeaders();
    const res = await fetch('/api/courier/pathao/cities', {
      headers: { accept: 'application/json', ...authHeaders },
    });
    const data = (await res.json().catch(() => ({}))) as { cities?: PathaoCity[]; error?: string };
    if (!res.ok) return { cities: [], error: data.error || `HTTP ${res.status}` };
    return { cities: Array.isArray(data.cities) ? data.cities : [] };
  } catch (err) {
    return { cities: [], error: err instanceof Error ? err.message : 'Failed to load Pathao cities.' };
  }
}

export async function fetchPathaoZones(cityId: number): Promise<{ zones: PathaoZone[]; error?: string }> {
  try {
    const authHeaders = await getAdminAuthHeaders();
    const res = await fetch(`/api/courier/pathao/zones/${encodeURIComponent(String(cityId))}`, {
      headers: { accept: 'application/json', ...authHeaders },
    });
    const data = (await res.json().catch(() => ({}))) as { zones?: PathaoZone[]; error?: string };
    if (!res.ok) return { zones: [], error: data.error || `HTTP ${res.status}` };
    return { zones: Array.isArray(data.zones) ? data.zones : [] };
  } catch (err) {
    return { zones: [], error: err instanceof Error ? err.message : 'Failed to load Pathao zones.' };
  }
}

export async function fetchPathaoAreas(zoneId: number): Promise<{ areas: PathaoArea[]; error?: string }> {
  try {
    const authHeaders = await getAdminAuthHeaders();
    const res = await fetch(`/api/courier/pathao/areas/${encodeURIComponent(String(zoneId))}`, {
      headers: { accept: 'application/json', ...authHeaders },
    });
    const data = (await res.json().catch(() => ({}))) as { areas?: PathaoArea[]; error?: string };
    if (!res.ok) return { areas: [], error: data.error || `HTTP ${res.status}` };
    return { areas: Array.isArray(data.areas) ? data.areas : [] };
  } catch (err) {
    return { areas: [], error: err instanceof Error ? err.message : 'Failed to load Pathao areas.' };
  }
}

export async function calculatePathaoPrice(input: {
  storeId?: number;
  recipientCity: number;
  recipientZone: number;
  itemWeight: number;
  deliveryType?: 48 | 12;
  itemType?: 1 | 2;
}): Promise<PathaoPriceEstimateResult> {
  try {
    const authHeaders = await getAdminAuthHeaders();
    const res = await fetch('/api/courier/pathao/price', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        ...authHeaders,
      },
      body: JSON.stringify(input),
    });
    const data = (await res.json().catch(() => ({}))) as PathaoPriceEstimateResult;
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || `HTTP ${res.status}` };
    }
    return data;
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Price calculation failed.' };
  }
}

export async function bookPathaoParcel(input: PathaoBookInput): Promise<PathaoBookResult> {
  try {
    const authHeaders = await getAdminAuthHeaders();
    const res = await fetch('/api/courier/pathao/book', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        ...authHeaders,
      },
      body: JSON.stringify(input),
    });
    const data = (await res.json().catch(() => ({}))) as Partial<PathaoBookResult> & { error?: string };
    if (!res.ok || !data.booked) {
      return {
        booked: false,
        error: data.error || `Pathao booking failed (HTTP ${res.status}).`,
      };
    }
    return {
      booked: true,
      consignmentId: data.consignmentId,
      merchantOrderId: data.merchantOrderId,
      orderStatus: data.orderStatus,
      deliveryFee: data.deliveryFee ?? null,
    };
  } catch (err) {
    return {
      booked: false,
      error: err instanceof Error ? err.message : 'Network error booking Pathao parcel.',
    };
  }
}

export async function bookPathaoBulkParcels(orders: PathaoBookInput[]): Promise<PathaoBulkBookResult> {
  try {
    const authHeaders = await getAdminAuthHeaders();
    const res = await fetch('/api/courier/pathao/book-bulk', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        ...authHeaders,
      },
      body: JSON.stringify({ orders }),
    });
    const data = (await res.json().catch(() => ({}))) as Partial<PathaoBulkBookResult>;
    if (!res.ok || !data.accepted) {
      return {
        accepted: false,
        error: data.error || `Bulk booking failed (HTTP ${res.status}).`,
      };
    }
    return {
      accepted: true,
      count: data.count,
      message: data.message,
    };
  } catch (err) {
    return {
      accepted: false,
      error: err instanceof Error ? err.message : 'Network error during Pathao bulk booking.',
    };
  }
}

export async function fetchPathaoOrderInfo(consignmentId: string): Promise<PathaoOrderInfoResult> {
  try {
    const authHeaders = await getAdminAuthHeaders();
    const res = await fetch(`/api/courier/pathao/info/${encodeURIComponent(consignmentId.trim())}`, {
      headers: { accept: 'application/json', ...authHeaders },
    });
    const data = (await res.json().catch(() => ({}))) as Partial<PathaoOrderInfoResult>;
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || `HTTP ${res.status}` };
    }
    return {
      ok: true,
      consignmentId: data.consignmentId,
      orderStatus: data.orderStatus,
      orderStatusSlug: data.orderStatusSlug,
      updatedAt: data.updatedAt,
      mapped: data.mapped,
      raw: data.raw,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unable to fetch Pathao status.' };
  }
}
