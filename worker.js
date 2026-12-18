// @ts-nocheck
/**
 * RODROW Cloudflare Worker for R2 Product & Banner Image Uploads and Deletes
 *
 * Bindings (wrangler.toml / Cloudflare Dashboard -> Settings -> Variables and Secrets):
 * - R2 Bucket Binding: R2_BUCKET (your Cloudflare R2 bucket)
 * - Optional Text Variable: R2_PUBLIC_URL (e.g. https://pub-xxxx.r2.dev)
 * - Optional Text Variable: ALLOWED_ORIGINS (comma-separated, e.g. https://shop.example.com,http://localhost:3000)
 * - Optional Secret: UPLOAD_SECRET (if set, clients must send Authorization: Bearer <UPLOAD_SECRET>)
 */

const ALLOWED_IMAGE_TYPES = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/avif': 'avif',
};

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
const SAFE_KEY_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9/_\-.]{1,200}$/;
const SAFE_FOLDER_REGEX = /^[a-z0-9_-]{1,32}$/;

function isOriginAllowed(origin, allowedRaw) {
  if (!origin) return true;
  if (!allowedRaw || !String(allowedRaw).trim()) {
    return true;
  }
  const allowlist = String(allowedRaw)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  for (const pattern of allowlist) {
    if (pattern === '*' || pattern === origin) return true;
    if (pattern.startsWith('https://*.') && origin.startsWith('https://')) {
      const suffix = pattern.slice('https://*'.length);
      if (origin.endsWith(suffix)) return true;
    }
  }
  return false;
}

function buildCorsHeaders(origin, allowedRaw) {
  const allowed = isOriginAllowed(origin, allowedRaw);
  const headers = new Headers({
    'Access-Control-Allow-Methods': 'POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-File-Name, X-Upload-Secret',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  });

  if (allowed) {
    headers.set('Access-Control-Allow-Origin', origin || '*');
  }
  return { headers, allowed };
}

function jsonResponse(data, status, corsHeaders) {
  const headers = new Headers(corsHeaders);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(data), { status, headers });
}

function sanitizeFolder(rawFolder) {
  const cleaned = String(rawFolder || 'uploads')
    .trim()
    .toLowerCase();
  return SAFE_FOLDER_REGEX.test(cleaned) ? cleaned : 'uploads';
}

function isAuthorized(request, env) {
  const secret = (env.UPLOAD_SECRET || '').trim();
  if (!secret) return true;
  const authHeader = request.headers.get('Authorization') || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const altHeader = (request.headers.get('X-Upload-Secret') || '').trim();
  return bearer === secret || altHeader === secret;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';
    const { headers: corsHeaders, allowed } = buildCorsHeaders(origin, env.ALLOWED_ORIGINS);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: allowed ? 204 : 403, headers: corsHeaders });
    }

    if (!allowed) {
      return jsonResponse({ error: 'Origin not allowed by CORS policy.' }, 403, corsHeaders);
    }

    if (!env.R2_BUCKET) {
      return jsonResponse({ error: 'R2_BUCKET binding is not configured on this Worker.' }, 500, corsHeaders);
    }

    if (!isAuthorized(request, env)) {
      return jsonResponse({ error: 'Unauthorized request.' }, 401, corsHeaders);
    }

    if (url.pathname === '/upload' && request.method === 'POST') {
      try {
        const reqType = (request.headers.get('Content-Type') || '').toLowerCase();
        let fileBuffer;
        let mimeType = '';
        let folder = sanitizeFolder(url.searchParams.get('folder') || 'products');

        if (reqType.includes('multipart/form-data')) {
          const formData = await request.formData();
          const uploaded = formData.get('file');
          const formFolder = formData.get('folder');
          if (typeof formFolder === 'string' && formFolder.trim()) {
            folder = sanitizeFolder(formFolder);
          }

          if (!uploaded || typeof uploaded === 'string') {
            return jsonResponse({ error: 'Missing image "file" field in form-data.' }, 400, corsHeaders);
          }
          mimeType = (uploaded.type || '').toLowerCase();
          fileBuffer = await uploaded.arrayBuffer();
        } else {
          mimeType = reqType.split(';')[0].trim();
          fileBuffer = await request.arrayBuffer();
        }

        const ext = ALLOWED_IMAGE_TYPES[mimeType];
        if (!ext) {
          return jsonResponse(
            { error: 'Unsupported image type. Allowed: WebP, JPEG, PNG, GIF, AVIF.' },
            400,
            corsHeaders,
          );
        }

        if (!fileBuffer || fileBuffer.byteLength === 0) {
          return jsonResponse({ error: 'Image file is empty.' }, 400, corsHeaders);
        }

        if (fileBuffer.byteLength > MAX_FILE_BYTES) {
          return jsonResponse({ error: 'Image exceeds maximum 5 MB upload limit.' }, 413, corsHeaders);
        }

        const randomPart = crypto.randomUUID().replace(/-/g, '').slice(0, 10);
        const key = `${folder}/${Date.now()}-${randomPart}.${ext}`;

        await env.R2_BUCKET.put(key, fileBuffer, {
          httpMetadata: {
            contentType: mimeType,
            cacheControl: 'public, max-age=31536000, immutable',
          },
        });

        const publicBase = String(env.R2_PUBLIC_URL || '')
          .trim()
          .replace(/\/+$/, '');
        const publicUrl = publicBase ? `${publicBase}/${key}` : key;

        return jsonResponse({ key, url: publicUrl }, 200, corsHeaders);
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Failed to upload image to R2.' },
          500,
          corsHeaders,
        );
      }
    }

    if (url.pathname === '/delete' && request.method === 'DELETE') {
      try {
        let key = (url.searchParams.get('key') || '').trim();
        if (!key) {
          const body = await request.json().catch(() => ({}));
          if (body && typeof body.key === 'string') {
            key = body.key.trim();
          }
        }

        if (!key || key.includes('..') || !SAFE_KEY_REGEX.test(key)) {
          return jsonResponse({ error: 'Invalid or missing R2 object key.' }, 400, corsHeaders);
        }

        await env.R2_BUCKET.delete(key);
        return jsonResponse({ deleted: true, key }, 200, corsHeaders);
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Failed to delete image from R2.' },
          500,
          corsHeaders,
        );
      }
    }

    return jsonResponse({ error: 'Not found. Use POST /upload or DELETE /delete.' }, 404, corsHeaders);
  },
};
