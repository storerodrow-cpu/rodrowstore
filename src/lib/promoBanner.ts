import { DEFAULT_SETTINGS } from './seedData';
import type { Coupon, StoreSettings } from '../types/store';

export type PromoBannerMode = 'banner' | 'alert';

const ALERT_PREFIX = '[ALERT]';

export function parsePromoBanner(rawText: string | null | undefined): {
  mode: PromoBannerMode;
  text: string;
} {
  const trimmed = String(rawText || '').trim();
  if (/^\[ALERT\]\s*/i.test(trimmed)) {
    return {
      mode: 'alert',
      text: trimmed.replace(/^\[ALERT\]\s*/i, '').trim(),
    };
  }
  return {
    mode: 'banner',
    text: trimmed,
  };
}

export function encodePromoBanner(text: string, mode: PromoBannerMode): string {
  const cleaned = text.replace(/^\[ALERT\]\s*/i, '').trim();
  if (!cleaned) return '';
  if (mode === 'alert') {
    const body = cleaned.slice(0, 152).trim();
    return `${ALERT_PREFIX} ${body}`;
  }
  return cleaned.slice(0, 160);
}

export function composeOfferBannerText(params: {
  freeDeliveryThreshold: number;
  coupon?: Pick<Coupon, 'code' | 'type' | 'value' | 'minOrder'> | null;
}): string {
  const parts: string[] = [];
  const threshold = Math.max(0, Math.round(Number(params.freeDeliveryThreshold) || 0));
  if (threshold > 0) {
    parts.push(`Free delivery across Bangladesh on orders ৳${threshold.toLocaleString('en-US')}+`);
  }
  if (params.coupon?.code) {
    const discountLabel =
      params.coupon.type === 'percent'
        ? `${params.coupon.value}% off`
        : `৳${Math.round(params.coupon.value).toLocaleString('en-US')} off`;
    parts.push(`Code ${params.coupon.code} for ${discountLabel}`);
  }
  return parts.join(' · ').slice(0, 152);
}

const ALLOWED_SETTINGS_KEYS: Array<keyof StoreSettings> = [
  'storeName',
  'tagline',
  'supportPhone',
  'supportEmail',
  'supportAddress',
  'whatsappNumber',
  'messengerUsername',
  'gaMeasurementId',
  'metaPixelId',
  'heroTitle',
  'heroSubtitle',
  'heroCtaText',
  'heroImage',
  'heroSlides',
  'flashSaleActive',
  'flashSaleEndTime',
  'promoBannerText',
  'promoBannerActive',
  'dhakaDeliveryCharge',
  'outsideDhakaDeliveryCharge',
  'freeDeliveryThreshold',
  'districtCharges',
  'paymentMethods',
  'cloudflareCdnBase',
  'r2UploadWorkerUrl',
  'brevoEnabled',
  'brevoSenderEmail',
  'brevoSenderName',
];

export function buildCleanSettingsWritePayload(
  current: Partial<StoreSettings> | undefined,
  patch: Partial<StoreSettings>,
): Record<string, unknown> {
  const merged: StoreSettings = {
    ...DEFAULT_SETTINGS,
    ...(current || {}),
    ...patch,
    paymentMethods: {
      ...DEFAULT_SETTINGS.paymentMethods,
      ...(current?.paymentMethods || {}),
      ...(patch.paymentMethods || {}),
      cod: {
        ...DEFAULT_SETTINGS.paymentMethods.cod,
        ...(current?.paymentMethods?.cod || {}),
        ...(patch.paymentMethods?.cod || {}),
      },
    },
  };

  const out: Record<string, unknown> = {};
  for (const key of ALLOWED_SETTINGS_KEYS) {
    const val = merged[key];
    if (val !== undefined) {
      out[key] = val;
    }
  }
  return out;
}
