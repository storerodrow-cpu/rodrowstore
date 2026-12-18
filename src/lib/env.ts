import { isNativeCapacitor } from './platform';

let runtimeCdnBase = '';

const metaMode =
  typeof import.meta !== 'undefined' && import.meta.env && typeof import.meta.env.MODE === 'string'
    ? import.meta.env.MODE
    : 'production';

export const IS_CAPACITOR_BUILD = metaMode === 'capacitor' || isNativeCapacitor();
export const IS_ADMIN_ENABLED = metaMode !== 'capacitor' && !isNativeCapacitor();

export function setCloudflareCdnBase(url: string | undefined): void {
  runtimeCdnBase = (url || '').trim().replace(/\/+$/, '');
}

export function getCloudflareCdnBase(): string {
  if (runtimeCdnBase) return runtimeCdnBase;
  if (typeof window !== 'undefined') {
    const winOverride = (window as { __RODROW_CDN_BASE__?: string }).__RODROW_CDN_BASE__;
    if (typeof winOverride === 'string' && winOverride.trim()) {
      return winOverride.trim().replace(/\/+$/, '');
    }
  }
  return '';
}

export function apiUrl(path: string): string {
  return path.startsWith('/') ? path : `/${path}`;
}
