export async function compressImageToWebP(
  file: File,
  maxWidth = 1200,
  quality = 0.82,
): Promise<{ blob: Blob; dataUrl: string; width: number; height: number }> {
  const imageBitmap = await createImageBitmap(file);
  const scale = imageBitmap.width > maxWidth ? maxWidth / imageBitmap.width : 1;
  const targetWidth = Math.round(imageBitmap.width * scale);
  const targetHeight = Math.round(imageBitmap.height * scale);

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not create canvas context for WebP compression.');
  }

  ctx.drawImage(imageBitmap, 0, 0, targetWidth, targetHeight);
  imageBitmap.close();

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) resolve(result);
        else reject(new Error('WebP conversion failed.'));
      },
      'image/webp',
      quality,
    );
  });

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read compressed image.'));
    reader.readAsDataURL(blob);
  });

  return { blob, dataUrl, width: targetWidth, height: targetHeight };
}

export async function uploadProductImageToCloudflare(
  file: File,
  cloudflareUploadEndpoint?: string,
): Promise<{ url: string; compressedBytes: number }> {
  const endpoint = cloudflareUploadEndpoint?.trim();
  if (!endpoint) {
    const fallback = await compressImageToWebP(file, 480, 0.7);
    return { url: fallback.dataUrl, compressedBytes: fallback.blob.size };
  }

  const { blob } = await compressImageToWebP(file);
  const formData = new FormData();
  const safeName = file.name.replace(/\.[^/.]+$/, '') + '.webp';
  formData.append('file', blob, safeName);

  const response = await fetch(endpoint, {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`Cloudflare R2 upload failed (${response.status}): ${text || 'Check Worker CORS'}`);
  }

  const payload = (await response.json()) as {
    url?: string;
    publicUrl?: string;
    result?: { variants?: string[] };
  };
  const resolvedUrl = payload.url || payload.publicUrl || payload.result?.variants?.[0];
  if (!resolvedUrl) {
    throw new Error('Cloudflare R2 endpoint did not return an image URL.');
  }

  return { url: resolvedUrl, compressedBytes: blob.size };
}
