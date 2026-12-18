import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

async function createServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Allow Capacitor native origins and same-origin requests
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (
      origin &&
      (origin === 'capacitor://localhost' ||
        origin === 'http://localhost' ||
        origin === 'https://localhost' ||
        origin === process.env.APP_URL)
    ) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'rodrow-api' });
  });

  // Dynamic XML Sitemap for SEO
  app.get('/sitemap.xml', (req: Request, res: Response) => {
    const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
    const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000';
    const base = (process.env.APP_URL || `${proto}://${host}`).replace(/\/+$/, '');
    const staticUrls = ['/', '/shop', '/track', '/cart'];
    const productSlugs = [
      'rodrow-pulse-amoled-watch-pro',
      'rodrow-airbuds-anc-s2-wireless',
      'rodrow-metro-20l-commuter-pack',
      'rodrow-midnight-linen-cotton-shirt',
      'rodrow-velocity-knit-sneakers',
      'rodrow-everyday-executive-kit',
    ];
    const allPaths = [...staticUrls, ...productSlugs.map((s) => `/product/${s}`)];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${allPaths
      .map((p) => `  <url><loc>${base}${p}</loc><changefreq>daily</changefreq></url>`)
      .join('\n')}\n</urlset>`;
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.send(xml);
  });

  // Optional TrxID format verification endpoint (client also validates directly)
  app.post('/api/payment/verify-trx', (req: Request, res: Response) => {
    const method = typeof req.body?.paymentMethod === 'string' ? req.body.paymentMethod : '';
    const trxId = typeof req.body?.trxId === 'string' ? req.body.trxId.trim().toUpperCase() : '';
    const amount = Number(req.body?.amount || 0);

    if (!['bkash', 'nagad', 'rocket', 'upay'].includes(method)) {
      res.status(400).json({ valid: false, error: 'Unsupported mobile wallet method.' });
      return;
    }
    if (!/^[A-Z0-9]{6,32}$/.test(trxId)) {
      res.status(400).json({ valid: false, error: 'Transaction ID must be 6–32 alphanumeric characters.' });
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ valid: false, error: 'Order amount must be positive.' });
      return;
    }

    res.json({
      valid: true,
      trxId,
      method,
      verificationMode: 'manual_queue',
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RODROW server running at http://localhost:${PORT}`);
  });
}

void createServer();
