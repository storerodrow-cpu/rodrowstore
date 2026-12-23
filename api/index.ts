import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApiApp } from '../src/serverApp.ts';

const app = createApiApp();

export default function handler(req: IncomingMessage, res: ServerResponse) {
  const parsed = new URL(req.url || '/api/health', 'http://localhost');
  const vercelSubPath = parsed.searchParams.get('__vercel_path');

  if (vercelSubPath !== null) {
    parsed.searchParams.delete('__vercel_path');
    const cleanSub = vercelSubPath.replace(/^\/+/, '');
    const qs = parsed.searchParams.toString();
    if (cleanSub === 'sitemap' || cleanSub === 'sitemap.xml') {
      req.url = `/sitemap.xml${qs ? `?${qs}` : ''}`;
    } else {
      req.url = cleanSub ? `/api/${cleanSub}${qs ? `?${qs}` : ''}` : `/api/health${qs ? `?${qs}` : ''}`;
    }
  } else if (parsed.pathname === '/api/index' || parsed.pathname === '/api') {
    const qs = parsed.searchParams.toString();
    req.url = `/api/health${qs ? `?${qs}` : ''}`;
  } else if (!parsed.pathname.startsWith('/api') && parsed.pathname !== '/sitemap.xml') {
    const qs = parsed.searchParams.toString();
    req.url = `/api${parsed.pathname === '/' ? '/health' : parsed.pathname}${qs ? `?${qs}` : ''}`;
  }

  return app(req as unknown as Parameters<typeof app>[0], res as unknown as Parameters<typeof app>[1]);
}
