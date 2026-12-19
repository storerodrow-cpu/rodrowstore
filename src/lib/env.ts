import { isNativeCapacitor } from './platform';

let runtimeCdnBase = '';
let runtimeR2UploadWorkerUrl = '';

function normalizeEnvValue(raw: unknown, envKeyName?: string): string {
  if (typeof raw !== 'string') return '';
  let val = raw.trim();
  if (!val) return '';

  // Strip optional accidental `ENV_KEY=` assignment pasted into env prompts
  if (envKeyName) {
    const eqPrefix = `${envKeyName}=`;
    if (val.toUpperCase().startsWith(eqPrefix.toUpperCase())) {
      val = val.slice(eqPrefix.length).trim();
    }
  }

  // Strip matching surrounding quotes ('...', "...", `...`) repeatedly
  let prev = '';
  while (val.length >= 2 && val !== prev) {
    prev = val;
    const first = val[0];
    const last = val[val.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'") || (first === '`' && last === '`')) {
      val = val.slice(1, -1).trim();
    }
  }

  if (!val) return '';
  if (/^(?:MY|YOUR|REPLACE|PLACEHOLDER)_[A-Z0-9_]+$/i.test(val)) return '';
  if (/^<[^>]+>$/.test(val)) return '';
  return val;
}

export function normalizeBrevoApiKey(raw: unknown): string {
  let val = normalizeEnvValue(raw, 'BREVO_API_KEY');
  val = normalizeEnvValue(val, 'VITE_BREVO_API_KEY');
  if (!val) return '';

  // Strip accidental header prefixes pasted alongside key
  val = val.replace(/^(?:api-key|x-sib-api-key)\s*:\s*/i, '');
  val = val.replace(/^bearer\s+/i, '');
  val = normalizeEnvValue(val, 'BREVO_API_KEY');
  val = normalizeEnvValue(val, 'VITE_BREVO_API_KEY');

  // Remove accidental spaces/newlines inside copied API keys
  val = val.replace(/\s+/g, '');
  return val;
}

export function normalizeBrevoSenderEmail(raw: unknown): string {
  let val = normalizeEnvValue(raw, 'BREVO_SENDER_EMAIL');
  val = normalizeEnvValue(val, 'VITE_BREVO_SENDER_EMAIL');
  if (!val) return '';
  const angleMatch = val.match(/<([^<>\s]+@[^<>\s]+)>/);
  return (angleMatch ? angleMatch[1] : val).trim();
}

export type BrevoKeyFormat = 'missing' | 'v3_api' | 'smtp_key' | 'masked' | 'unrecognized';

export interface BrevoKeyDiagnostics {
  configured: boolean;
  format: BrevoKeyFormat;
}

export function getBrevoKeyDiagnostics(rawKey?: string): BrevoKeyDiagnostics {
  const key = normalizeBrevoApiKey(rawKey ?? readViteEnv('VITE_BREVO_API_KEY'));
  if (!key) {
    return { configured: false, format: 'missing' };
  }
  if (/[*•…]/.test(key)) {
    return { configured: true, format: 'masked' };
  }
  if (/^xsmtpsib-/i.test(key)) {
    return { configured: true, format: 'smtp_key' };
  }
  if (/^xkeysib-\S{8,}$/.test(key)) {
    return { configured: true, format: 'v3_api' };
  }
  return { configured: true, format: 'unrecognized' };
}

function readViteEnv(key: string): string {
  if (typeof import.meta !== 'undefined' && import.meta.env) {
    const val = (import.meta.env as Record<string, unknown>)[key];
    return normalizeEnvValue(val, key);
  }
  return '';
}

const metaMode = readViteEnv('MODE') || 'production';

export const IS_CAPACITOR_BUILD = metaMode === 'capacitor' || isNativeCapacitor();
export const IS_ADMIN_ENABLED = metaMode !== 'capacitor' && !isNativeCapacitor();

export function setCloudflareCdnBase(url: string | undefined): void {
  runtimeCdnBase = normalizeEnvValue(url).replace(/\/+$/, '');
}

export function getCloudflareCdnBase(): string {
  const envUrl = readViteEnv('VITE_CLOUDFLARE_R2_PUBLIC_URL').replace(/\/+$/, '');
  if (runtimeCdnBase) return runtimeCdnBase;
  if (envUrl) return envUrl;
  if (typeof window !== 'undefined') {
    const winOverride = (window as { __RODROW_CDN_BASE__?: string }).__RODROW_CDN_BASE__;
    if (typeof winOverride === 'string' && winOverride.trim()) {
      return winOverride.trim().replace(/\/+$/, '');
    }
  }
  return '';
}

export function setR2UploadWorkerUrl(url: string | undefined): void {
  runtimeR2UploadWorkerUrl = normalizeEnvValue(url).replace(/\/+$/, '');
}

export function getR2UploadWorkerUrl(): string {
  if (runtimeR2UploadWorkerUrl) return runtimeR2UploadWorkerUrl;
  return readViteEnv('VITE_R2_UPLOAD_WORKER_URL').replace(/\/+$/, '');
}

export function getImgbbApiKey(): string {
  return readViteEnv('VITE_IMGBB_API_KEY');
}

export function getBrevoEnvConfig(): {
  apiKey: string;
  senderEmail: string;
  senderName: string;
} {
  return {
    apiKey: normalizeBrevoApiKey(readViteEnv('VITE_BREVO_API_KEY')),
    senderEmail: normalizeBrevoSenderEmail(readViteEnv('VITE_BREVO_SENDER_EMAIL')),
    senderName: readViteEnv('VITE_BREVO_SENDER_NAME') || 'RODROW',
  };
}
