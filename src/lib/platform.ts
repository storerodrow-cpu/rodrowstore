export interface CapacitorWindow {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => string;
    Plugins?: {
      Browser?: {
        open: (options: { url: string }) => Promise<void>;
      };
    };
  };
}

export function isNativeCapacitor(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as CapacitorWindow).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

export async function openExternalUrl(url: string): Promise<void> {
  if (typeof window === 'undefined') return;
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) return;

  const cap = (window as unknown as CapacitorWindow).Capacitor;
  if (cap?.isNativePlatform?.() && cap.Plugins?.Browser?.open) {
    await cap.Plugins.Browser.open({ url: trimmed });
    return;
  }

  window.location.assign(trimmed);
}

export async function copyText(text: string): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  if (typeof document !== 'undefined') {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'absolute';
    el.style.left = '-9999px';
    document.body.appendChild(el);
    el.select();
    document.execCommand('copy');
    document.body.removeChild(el);
  }
}

export function printPage(): void {
  if (typeof window !== 'undefined' && typeof window.print === 'function') {
    window.print();
  }
}

export function downloadFile(filename: string, content: string, mimeType = 'text/csv;charset=utf-8'): void {
  if (typeof document === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function getAppOrigin(): string {
  if (typeof window === 'undefined') return '';
  return window.location.origin;
}

export function resetToHome(): void {
  if (typeof window === 'undefined') return;
  window.location.assign('/');
}
