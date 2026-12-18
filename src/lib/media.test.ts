import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  deleteImageFromR2Worker,
  resolveCloudflareImageUrl,
  uploadImageToR2Worker,
} from './media.ts';

describe('Cloudflare R2 Public URL Resolution', () => {
  it('resolves relative product & banner paths against VITE_CLOUDFLARE_R2_PUBLIC_URL / cdnBase', () => {
    assert.equal(
      resolveCloudflareImageUrl('/products/watch.webp', 'https://pub-12345.r2.dev/'),
      'https://pub-12345.r2.dev/products/watch.webp',
    );
    assert.equal(
      resolveCloudflareImageUrl('banners/hero.webp', 'https://pub-12345.r2.dev'),
      'https://pub-12345.r2.dev/banners/hero.webp',
    );
  });

  it('keeps bundled local seed assets and full R2 / ImgBB URLs intact', () => {
    assert.equal(
      resolveCloudflareImageUrl('/src/assets/images/hero_rodrow_flagship_1797511596464.jpg', 'https://pub-12345.r2.dev'),
      '/src/assets/images/hero_rodrow_flagship_1797511596464.jpg',
    );
    assert.equal(
      resolveCloudflareImageUrl('https://i.ibb.co/xyz/review.webp', 'https://pub-12345.r2.dev'),
      'https://i.ibb.co/xyz/review.webp',
    );
    assert.equal(
      resolveCloudflareImageUrl('https://pub-12345.r2.dev/products/watch.webp', 'https://pub-12345.r2.dev'),
      'https://pub-12345.r2.dev/products/watch.webp',
    );
  });
});

describe('Cloudflare R2 Upload & Delete Worker Client', () => {
  it('uploads image to worker /upload and resolves imageUrl + imageKey', async () => {
    let calledUrl = '';
    const mockFetch = (async (input: RequestInfo | URL) => {
      calledUrl = String(input);
      return new Response(
        JSON.stringify({ key: 'products/123-watch.webp', url: 'https://pub-12345.r2.dev/products/123-watch.webp' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const blob = new Blob(['webp-bytes'], { type: 'image/webp' });
    const file = new File([blob], 'watch.webp', { type: 'image/webp' });
    const result = await uploadImageToR2Worker(file, {
      workerUrl: 'https://rodrow-r2-worker.example.workers.dev/',
      folder: 'products',
      blobOverride: blob,
      fetchImpl: mockFetch,
    });

    assert.equal(calledUrl, 'https://rodrow-r2-worker.example.workers.dev/upload');
    assert.equal(result.source, 'r2');
    assert.equal(result.imageKey, 'products/123-watch.webp');
    assert.equal(result.imageUrl, 'https://pub-12345.r2.dev/products/123-watch.webp');
  });

  it('calls worker DELETE /delete with imageKey', async () => {
    let method = '';
    let body = '';
    const mockFetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      method = init?.method || '';
      body = String(init?.body || '');
      return new Response(JSON.stringify({ deleted: true, key: 'products/123-watch.webp' }), { status: 200 });
    }) as typeof fetch;

    const res = await deleteImageFromR2Worker('products/123-watch.webp', {
      workerUrl: 'https://rodrow-r2-worker.example.workers.dev',
      fetchImpl: mockFetch,
    });

    assert.equal(method, 'DELETE');
    assert.equal(body, JSON.stringify({ key: 'products/123-watch.webp' }));
    assert.equal(res.deleted, true);
  });
});

describe('Cloudflare Worker (worker.js) R2 Endpoints', () => {
  it('handles OPTIONS CORS preflight, POST /upload, validation, and DELETE /delete', async () => {
    const mod = (await import('../../worker.js')) as {
      default: {
        fetch: (
          req: Request,
          env: { R2_BUCKET?: { put: Function; delete: Function }; R2_PUBLIC_URL?: string; ALLOWED_ORIGINS?: string },
        ) => Promise<Response>;
      };
    };
    const worker = mod.default;
    const stored = new Map<string, ArrayBuffer>();
    const env = {
      R2_BUCKET: {
        put: async (key: string, data: ArrayBuffer) => {
          stored.set(key, data);
        },
        delete: async (key: string) => {
          stored.delete(key);
        },
      },
      R2_PUBLIC_URL: 'https://pub-12345.r2.dev',
      ALLOWED_ORIGINS: 'https://shop.rodrow.com',
    };

    const preflight = await worker.fetch(
      new Request('https://r2-worker.example.workers.dev/upload', {
        method: 'OPTIONS',
        headers: { Origin: 'https://shop.rodrow.com' },
      }),
      env,
    );
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), 'https://shop.rodrow.com');

    const badType = await worker.fetch(
      new Request('https://r2-worker.example.workers.dev/upload', {
        method: 'POST',
        headers: { Origin: 'https://shop.rodrow.com', 'Content-Type': 'text/plain' },
        body: 'not an image',
      }),
      env,
    );
    assert.equal(badType.status, 400);

    const form = new FormData();
    form.append('folder', 'banners');
    form.append('file', new Blob(['webp-data'], { type: 'image/webp' }), 'banner.webp');
    const uploadRes = await worker.fetch(
      new Request('https://r2-worker.example.workers.dev/upload', {
        method: 'POST',
        headers: { Origin: 'https://shop.rodrow.com' },
        body: form,
      }),
      env,
    );
    assert.equal(uploadRes.status, 200);
    const uploadedJson = (await uploadRes.json()) as { key: string; url: string };
    assert.ok(uploadedJson.key.startsWith('banners/'));
    assert.equal(uploadedJson.url, `https://pub-12345.r2.dev/${uploadedJson.key}`);
    assert.equal(stored.has(uploadedJson.key), true);

    const badKeyDelete = await worker.fetch(
      new Request('https://r2-worker.example.workers.dev/delete', {
        method: 'DELETE',
        headers: { Origin: 'https://shop.rodrow.com', 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: '../secret' }),
      }),
      env,
    );
    assert.equal(badKeyDelete.status, 400);

    const delRes = await worker.fetch(
      new Request('https://r2-worker.example.workers.dev/delete', {
        method: 'DELETE',
        headers: { Origin: 'https://shop.rodrow.com', 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: uploadedJson.key }),
      }),
      env,
    );
    assert.equal(delRes.status, 200);
    assert.equal(stored.has(uploadedJson.key), false);
  });
});
