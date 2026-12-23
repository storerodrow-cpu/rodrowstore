import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApiApp } from './serverApp';

let cachedApp: ReturnType<typeof createApiApp> | null = null;

function getApp() {
  if (!cachedApp) {
    cachedApp = createApiApp();
  }
  return cachedApp;
}

export default function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  return new Promise<void>((resolve) => {
    let settled = false;
    const done = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    res.once('finish', done);
    res.once('close', done);

    try {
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

      getApp()(
        req as unknown as Parameters<ReturnType<typeof createApiApp>>[0],
        res as unknown as Parameters<ReturnType<typeof createApiApp>>[1],
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!res.headersSent) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ ok: false, apiReachable: false, error: msg }));
      }
      done();
    }
  });
}
