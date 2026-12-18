import { getCloudflareCdnBase } from './env';
import { compressImageToWebP } from './imageCompress';

export function resolveCloudflareImageUrl(
  src: string | undefined,
  cdnBase: string = getCloudflareCdnBase(),
): string {
  if (!src) return '';
  const trimmed = src.trim();
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('data:')) {
    return trimmed;
  }
  if (cdnBase) {
    const cleanPath = trimmed.replace(/^\/+/, '');
    return `${cdnBase.replace(/\/+$/, '')}/${cleanPath}`;
  }
  return trimmed;
}

export async function uploadImageWithR2Fallback(
  file: File,
  options?: {
    uploadEndpoint?: string;
    maxWidth?: number;
    quality?: number;
  },
): Promise<{ url: string; compressedBytes: number; source: 'r2' | 'local' }> {
  const endpoint = options?.uploadEndpoint?.trim();
  if (endpoint) {
    const compressed = await compressImageToWebP(
      file,
      options?.maxWidth ?? 1200,
      options?.quality ?? 0.84,
    );
    const formData = new FormData();
    const safeName = `${file.name.replace(/\.[^/.]+$/, '')}.webp`;
    formData.append('file', compressed.blob, safeName);

    const response = await fetch(endpoint, {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(`Cloudflare R2 upload failed (${response.status}): ${text || 'Check Worker CORS & URL'}`);
    }

    const payload = (await response.json().catch(() => ({}))) as {
      url?: string;
      publicUrl?: string;
      result?: { variants?: string[] };
    };
    const resolvedUrl = payload.url || payload.publicUrl || payload.result?.variants?.[0];
    if (!resolvedUrl) {
      throw new Error('Cloudflare R2 upload endpoint did not return an image URL.');
    }

    return {
      url: resolvedUrl,
      compressedBytes: compressed.blob.size,
      source: 'r2',
    };
  }

  // Local compressed WebP fallback for static/Firebase deployments without a media worker
  const compressed = await compressImageToWebP(
    file,
    options?.maxWidth ?? 420,
    options?.quality ?? 0.68,
  );
  return {
    url: compressed.dataUrl,
    compressedBytes: compressed.blob.size,
    source: 'local',
  };
}
