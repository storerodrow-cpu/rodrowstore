import { getCloudflareCdnBase, getImgbbApiKey, getR2UploadWorkerUrl } from './env';
import { blobToBase64Payload, compressImageToWebP } from './imageCompress';

const IMGBB_UPLOAD_API = 'https://api.imgbb.com/1/upload';

/**
 * Resolves product and homepage banner image paths against the configured
 * Cloudflare R2 public URL (VITE_CLOUDFLARE_R2_PUBLIC_URL or Admin R2 URL),
 * while preserving bundled local assets and absolute URLs.
 */
export function resolveCloudflareImageUrl(
  src: string | undefined,
  cdnBase: string = getCloudflareCdnBase(),
): string {
  if (!src) return '';
  const trimmed = src.trim();
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('data:')) {
    return trimmed;
  }
  if (trimmed.startsWith('/src/assets/') || trimmed.startsWith('/assets/')) {
    return trimmed;
  }
  if (cdnBase) {
    const cleanPath = trimmed.replace(/^\/+/, '');
    return `${cdnBase.replace(/\/+$/, '')}/${cleanPath}`;
  }
  return trimmed;
}

/**
 * Compresses an admin product or banner image locally to WebP as a fallback
 * when no Cloudflare R2 upload worker is configured.
 */
export async function compressLocalPreviewWebP(
  file: File,
  options?: {
    maxWidth?: number;
    quality?: number;
  },
): Promise<{ url: string; compressedBytes: number }> {
  const compressed = await compressImageToWebP(
    file,
    options?.maxWidth ?? 480,
    options?.quality ?? 0.68,
  );
  return {
    url: compressed.dataUrl,
    compressedBytes: compressed.blob.size,
  };
}

/**
 * Uploads an admin product or banner image to the Cloudflare R2 Worker (POST /upload),
 * returning both imageUrl and imageKey (for later R2 DELETE /delete cleanup).
 * Falls back cleanly to compressed local WebP if no Worker URL is configured.
 */
export async function uploadImageToR2Worker(
  file: File,
  options?: {
    workerUrl?: string;
    cdnBase?: string;
    folder?: 'products' | 'banners' | 'categories' | 'uploads';
    maxWidth?: number;
    quality?: number;
    fetchImpl?: typeof fetch;
    blobOverride?: Blob;
  },
): Promise<{
  imageUrl: string;
  imageKey?: string;
  compressedBytes: number;
  source: 'r2' | 'local';
}> {
  const workerUrl = (options?.workerUrl ?? getR2UploadWorkerUrl()).trim().replace(/\/+$/, '');
  const fetchFn = options?.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);

  if (workerUrl && fetchFn) {
    let uploadBlob = options?.blobOverride;
    if (!uploadBlob) {
      const compressed = await compressImageToWebP(
        file,
        options?.maxWidth ?? 1200,
        options?.quality ?? 0.84,
      );
      uploadBlob = compressed.blob;
    }

    const folder = options?.folder ?? 'products';
    const formData = new FormData();
    formData.append('folder', folder);
    formData.append('file', uploadBlob, `${folder}-${Date.now()}.webp`);

    const response = await fetchFn(`${workerUrl}/upload`, {
      method: 'POST',
      body: formData,
    });

    const data = (await response.json().catch(() => ({}))) as {
      key?: string;
      url?: string;
      error?: string;
    };

    if (!response.ok || !data.key) {
      throw new Error(data.error || `R2 Worker upload failed (HTTP ${response.status}).`);
    }

    const resolvedUrl =
      data.url && /^https?:\/\//i.test(data.url)
        ? data.url
        : resolveCloudflareImageUrl(data.key, options?.cdnBase || getCloudflareCdnBase());

    return {
      imageUrl: resolvedUrl,
      imageKey: data.key,
      compressedBytes: uploadBlob.size,
      source: 'r2',
    };
  }

  const fallback = await compressLocalPreviewWebP(file, {
    maxWidth: 480,
    quality: 0.7,
  });
  return {
    imageUrl: fallback.url,
    compressedBytes: fallback.compressedBytes,
    source: 'local',
  };
}

/**
 * Deletes an uploaded object from Cloudflare R2 via the Worker DELETE /delete endpoint.
 */
export async function deleteImageFromR2Worker(
  imageKey: string | undefined,
  options?: {
    workerUrl?: string;
    fetchImpl?: typeof fetch;
  },
): Promise<{ deleted: boolean; skipped?: boolean; error?: string }> {
  const cleanKey = (imageKey || '').trim();
  const workerUrl = (options?.workerUrl ?? getR2UploadWorkerUrl()).trim().replace(/\/+$/, '');
  const fetchFn = options?.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);

  if (!cleanKey || !workerUrl || !fetchFn) {
    return { deleted: false, skipped: true };
  }

  try {
    const response = await fetchFn(`${workerUrl}/delete`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: cleanKey }),
    });
    if (!response.ok) {
      const errData = (await response.json().catch(() => ({}))) as { error?: string };
      return {
        deleted: false,
        error: errData.error || `R2 delete failed (HTTP ${response.status})`,
      };
    }
    return { deleted: true };
  } catch (err) {
    return {
      deleted: false,
      error: err instanceof Error ? err.message : 'Network error deleting from R2',
    };
  }
}

/**
 * Customer review photo uploader using ImgBB API directly via VITE_IMGBB_API_KEY
 * (with safe compressed WebP fallback if key is unset), never touching R2 storage.
 */
export async function uploadReviewImageToImgBB(
  file: File,
  options?: {
    apiKey?: string;
    maxWidth?: number;
    quality?: number;
    fetchImpl?: typeof fetch;
  },
): Promise<{ url: string; compressedBytes: number; source: 'imgbb' | 'local' }> {
  const apiKey = (options?.apiKey ?? getImgbbApiKey()).trim();
  const fetchFn = options?.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);

  if (apiKey && fetchFn) {
    const compressed = await compressImageToWebP(
      file,
      options?.maxWidth ?? 900,
      options?.quality ?? 0.8,
    );
    const base64Image = await blobToBase64Payload(compressed.blob);
    const body = new URLSearchParams();
    body.set('image', base64Image);

    const response = await fetchFn(`${IMGBB_UPLOAD_API}?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });

    if (!response.ok) {
      throw new Error(`ImgBB upload failed (HTTP ${response.status}). Check your VITE_IMGBB_API_KEY.`);
    }

    const payload = (await response.json().catch(() => ({}))) as {
      data?: { display_url?: string; url?: string };
    };
    const resolvedUrl = payload.data?.display_url || payload.data?.url;
    if (!resolvedUrl) {
      throw new Error('ImgBB did not return an image URL.');
    }

    return {
      url: resolvedUrl,
      compressedBytes: compressed.blob.size,
      source: 'imgbb',
    };
  }

  const compressed = await compressImageToWebP(
    file,
    options?.maxWidth ?? 420,
    options?.quality ?? 0.7,
  );
  return {
    url: compressed.dataUrl,
    compressedBytes: compressed.blob.size,
    source: 'local',
  };
}
