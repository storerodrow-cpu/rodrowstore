import 'dotenv/config';
import dns from 'node:dns';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';

// Prefer IPv4 so Brevo API IP allowlists match IPv4 addresses reliably instead of drifting to IPv6.
try {
  dns.setDefaultResultOrder('ipv4first');
} catch {
  // ignore on runtimes that do not support setDefaultResultOrder
}
import {
  isDeliverableCustomerEmail,
  sendTransactionalEmail,
  type BrevoBrandingOptions,
  type TransactionalEmailPayload,
} from './src/lib/email.ts';
import {
  getBrevoKeyDiagnostics,
  normalizeBrevoApiKey,
  normalizeBrevoSenderEmail,
} from './src/lib/env.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const BOOTSTRAP_ADMIN_EMAIL = 'storerodrow@gmail.com';

interface FirebaseAppletConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseAppletConfig(): FirebaseAppletConfig {
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) return {};
    return JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as FirebaseAppletConfig;
  } catch {
    return {};
  }
}

const firebaseConfig = loadFirebaseAppletConfig();
const firebaseProjectId = firebaseConfig.projectId || process.env.FIREBASE_PROJECT_ID || '';
const firestoreDatabaseId = firebaseConfig.firestoreDatabaseId || '(default)';

// Initialize with projectId only — verifyIdToken() requires no IAM role or service account key.
const adminApp = firebaseProjectId
  ? getApps().length
    ? getApp()
    : initializeApp({ projectId: firebaseProjectId })
  : null;

function getServerBrevoConfig(req: Request, senderOverride?: { email?: string; name?: string }, branding?: Partial<BrevoBrandingOptions>) {
  const apiKey = normalizeBrevoApiKey(process.env.BREVO_API_KEY || process.env.VITE_BREVO_API_KEY || '');
  const envSenderEmail = normalizeBrevoSenderEmail(
    process.env.BREVO_SENDER_EMAIL || process.env.VITE_BREVO_SENDER_EMAIL || '',
  );
  const overrideEmail = normalizeBrevoSenderEmail(senderOverride?.email || '');
  const senderEmail = overrideEmail || envSenderEmail;
  const senderName = (
    senderOverride?.name ||
    process.env.BREVO_SENDER_NAME ||
    process.env.VITE_BREVO_SENDER_NAME ||
    'RODROW'
  )
    .toString()
    .trim()
    .slice(0, 80) || 'RODROW';

  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000';
  const fallbackBase = `${proto}://${host}`.replace(/\/+$/, '');
  const siteUrl = (process.env.APP_URL || branding?.siteUrl || fallbackBase).replace(/\/+$/, '');

  return {
    apiKey,
    senderEmail,
    senderName,
    siteUrl,
    supportPhone: typeof branding?.supportPhone === 'string' ? branding.supportPhone.slice(0, 40) : undefined,
    supportEmail: typeof branding?.supportEmail === 'string' ? branding.supportEmail.slice(0, 120) : undefined,
    supportAddress: typeof branding?.supportAddress === 'string' ? branding.supportAddress.slice(0, 200) : undefined,
  };
}

function maskEmail(email: string): string {
  const clean = email.trim();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 1) return clean ? '***' : '';
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx);
  return `${local[0]}***${local[local.length - 1]}${domain}`;
}

// Lightweight sliding-window in-memory rate limiter
const rateBuckets = new Map<string, number[]>();
const welcomeSentCache = new Map<string, number>();

function isRateLimited(bucketKey: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const existing = (rateBuckets.get(bucketKey) || []).filter((ts) => now - ts < windowMs);
  if (existing.length >= limit) {
    rateBuckets.set(bucketKey, existing);
    return true;
  }
  existing.push(now);
  rateBuckets.set(bucketKey, existing);
  if (rateBuckets.size > 2000) {
    for (const [k, list] of rateBuckets.entries()) {
      const fresh = list.filter((ts) => now - ts < windowMs);
      if (fresh.length === 0) rateBuckets.delete(k);
    }
  }
  return false;
}

async function extractVerifiedToken(req: Request): Promise<{ token: DecodedIdToken; raw: string } | null> {
  if (!adminApp) return null;
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const raw = authHeader.slice(7).trim();
  if (!raw) return null;
  try {
    const token = await getAuth(adminApp).verifyIdToken(raw);
    return { token, raw };
  } catch {
    return null;
  }
}

async function isCallerAdmin(decoded: DecodedIdToken, rawIdToken: string): Promise<boolean> {
  if (!decoded.email_verified) return false;
  if (decoded.email && decoded.email.trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
    return true;
  }
  if (!firebaseProjectId) return false;

  // Verify secondary admin docs via Firestore REST using the caller's own ID token (no IAM bypass).
  const dbSegment = encodeURIComponent(firestoreDatabaseId);
  const uidSegment = encodeURIComponent(decoded.uid);
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseProjectId)}/databases/${dbSegment}/documents`;
  const headers = { Authorization: `Bearer ${rawIdToken}` };

  try {
    const adminDocRes = await fetch(`${baseUrl}/admins/${uidSegment}`, { headers });
    if (adminDocRes.ok) return true;
  } catch {
    // ignore and check users doc fallback
  }

  try {
    const userDocRes = await fetch(`${baseUrl}/users/${uidSegment}`, { headers });
    if (userDocRes.ok) {
      const data = (await userDocRes.json()) as { fields?: { role?: { stringValue?: string } } };
      if (data.fields?.role?.stringValue === 'admin') return true;
    }
  } catch {
    // ignore
  }

  return false;
}

const VALID_EMAIL_TYPES = new Set<string>([
  'order_confirmation',
  'order_in_transit',
  'order_delivered',
  'order_on_hold',
  'order_cancelled',
  'password_reset_notice',
  'password_reset',
  'email_change_alert',
  'email_change',
  'verify_email',
  'welcome_notice',
  'custom_manual',
  'test_email',
]);

function isValidPayloadObject(raw: unknown): raw is TransactionalEmailPayload {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.type !== 'string' || !VALID_EMAIL_TYPES.has(obj.type)) return false;
  if (typeof obj.toEmail !== 'string' || !isDeliverableCustomerEmail(obj.toEmail)) return false;
  return true;
}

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

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'rodrow-api' });
  });

  interface BrevoLiveCheck {
    checkedAt: string;
    ok: boolean;
    httpStatus: number;
    code: string;
    message: string;
    outboundIp: string;
    senderConfigured: boolean;
    senderVerified: boolean | null;
    senderActive?: boolean | null;
    verifiedSenders?: Array<{ email: string; name: string; active: boolean }>;
    creditsRemaining?: number | null;
  }

  let cachedLiveCheck: { at: number; data: BrevoLiveCheck } | null = null;

  async function detectOutboundIpv4(): Promise<string> {
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 3000);
      const r = await fetch('https://api.ipify.org?format=json', { signal: controller.signal });
      clearTimeout(t);
      if (!r.ok) return '';
      const d = (await r.json()) as { ip?: string };
      return typeof d.ip === 'string' ? d.ip : '';
    } catch {
      return '';
    }
  }

  function sanitizePublicMessage(msg: string): string {
    return msg
      .replace(/xkeysib-[A-Za-z0-9_-]+/g, '[redacted-key]')
      .replace(/xsmtpsib-[A-Za-z0-9_-]+/g, '[redacted-key]')
      .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]');
  }

  async function runBrevoLiveCheck(cfg: ReturnType<typeof getServerBrevoConfig>, force = false): Promise<BrevoLiveCheck> {
    const now = Date.now();
    if (!force && cachedLiveCheck && now - cachedLiveCheck.at < 30_000) {
      return cachedLiveCheck.data;
    }

    const senderConfigured = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cfg.senderEmail);
    const diag = getBrevoKeyDiagnostics(cfg.apiKey);

    if (!cfg.apiKey) {
      return {
        checkedAt: new Date().toISOString(),
        ok: false,
        httpStatus: 0,
        code: 'missing_key',
        message: 'BREVO_API_KEY is not set in server environment variables.',
        outboundIp: '',
        senderConfigured,
        senderVerified: null,
      };
    }

    if (diag.format === 'smtp_key') {
      return {
        checkedAt: new Date().toISOString(),
        ok: false,
        httpStatus: 0,
        code: 'smtp_key',
        message: 'BREVO_API_KEY is an SMTP key (xsmtpsib-...). Use a v3 API key starting with xkeysib-.',
        outboundIp: '',
        senderConfigured,
        senderVerified: null,
      };
    }

    if (diag.format === 'masked') {
      return {
        checkedAt: new Date().toISOString(),
        ok: false,
        httpStatus: 0,
        code: 'masked_key',
        message: 'BREVO_API_KEY is masked. Paste the full unmasked xkeysib-... key.',
        outboundIp: '',
        senderConfigured,
        senderVerified: null,
      };
    }

    const outboundIpPromise = detectOutboundIpv4();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const acctRes = await fetch('https://api.brevo.com/v3/account', {
        headers: {
          accept: 'application/json',
          'api-key': cfg.apiKey,
        },
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!acctRes.ok) {
        let brevoCode = '';
        let brevoMessage = '';
        try {
          const body = (await acctRes.json()) as { code?: string; message?: string };
          brevoCode = body.code || '';
          brevoMessage = body.message || '';
        } catch {
          // non-JSON body
        }
        const outboundIp = await outboundIpPromise;
        const result: BrevoLiveCheck = {
          checkedAt: new Date().toISOString(),
          ok: false,
          httpStatus: acctRes.status,
          code: brevoCode || `http_${acctRes.status}`,
          message: brevoMessage || `Brevo returned HTTP ${acctRes.status}.`,
          outboundIp,
          senderConfigured,
          senderVerified: null,
        };
        cachedLiveCheck = { at: now, data: result };
        return result;
      }

      const acctData = (await acctRes.json()) as {
        plan?: Array<{ credits?: number; creditsType?: string }>;
      };
      const sendCredits = acctData.plan?.find((p) => p.creditsType === 'sendLimit')?.credits ?? acctData.plan?.[0]?.credits ?? null;

      let senderVerified: boolean | null = null;
      let senderActive: boolean | null = null;
      let verifiedSenders: Array<{ email: string; name: string; active: boolean }> = [];

      try {
        const senderRes = await fetch('https://api.brevo.com/v3/senders', {
          headers: { accept: 'application/json', 'api-key': cfg.apiKey },
        });
        if (senderRes.ok) {
          const senderJson = (await senderRes.json()) as {
            senders?: Array<{ email?: string; name?: string; active?: boolean }>;
          };
          verifiedSenders = (senderJson.senders || [])
            .filter((s) => typeof s.email === 'string')
            .map((s) => ({
              email: String(s.email).toLowerCase(),
              name: String(s.name || ''),
              active: Boolean(s.active),
            }));
          if (senderConfigured) {
            const match = verifiedSenders.find((s) => s.email === cfg.senderEmail.trim().toLowerCase());
            senderVerified = Boolean(match);
            senderActive = match ? match.active : false;
          }
        }
      } catch {
        // leave sender check null if endpoint unavailable
      }

      const outboundIp = await outboundIpPromise;
      const ok = senderConfigured && senderVerified !== false && senderActive !== false;
      let message = 'Connected to Brevo API v3 successfully.';
      let code = 'ok';
      if (!senderConfigured) {
        code = 'missing_sender';
        message = 'Brevo API key is valid, but BREVO_SENDER_EMAIL is missing.';
      } else if (senderVerified === false) {
        code = 'sender_not_found';
        message = 'Sender email is not registered in Brevo → Senders, Domains & Dedicated IPs → Senders.';
      } else if (senderActive === false) {
        code = 'sender_unverified';
        message = 'Sender email exists in Brevo but is not verified/active yet.';
      } else if (sendCredits !== null && sendCredits <= 0) {
        code = 'no_credits';
        message = 'Connected to Brevo, but daily/plan send credits are exhausted.';
      }

      const result: BrevoLiveCheck = {
        checkedAt: new Date().toISOString(),
        ok: ok && !(sendCredits !== null && sendCredits <= 0),
        httpStatus: 200,
        code,
        message,
        outboundIp,
        senderConfigured,
        senderVerified,
        senderActive,
        verifiedSenders,
        creditsRemaining: sendCredits,
      };
      cachedLiveCheck = { at: now, data: result };
      return result;
    } catch (err) {
      const outboundIp = await outboundIpPromise;
      const result: BrevoLiveCheck = {
        checkedAt: new Date().toISOString(),
        ok: false,
        httpStatus: 0,
        code: 'network_error',
        message: err instanceof Error ? err.message : 'Unable to reach Brevo API.',
        outboundIp,
        senderConfigured,
        senderVerified: null,
      };
      cachedLiveCheck = { at: now, data: result };
      return result;
    }
  }

  // Safe diagnostics for Admin Email Hub & Store Settings (never exposes key material or PII)
  app.get('/api/email/status', async (req: Request, res: Response) => {
    const cfg = getServerBrevoConfig(req);
    const diag = getBrevoKeyDiagnostics(cfg.apiKey);
    const senderConfigured = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cfg.senderEmail);
    const keyValid = diag.format === 'v3_api';
    const checkLive = req.query.live === 'true';

    let live: Omit<BrevoLiveCheck, 'verifiedSenders' | 'creditsRemaining'> | undefined;
    if (checkLive) {
      const full = await runBrevoLiveCheck(cfg, false);
      live = {
        checkedAt: full.checkedAt,
        ok: full.ok,
        httpStatus: full.httpStatus,
        code: full.code,
        message: sanitizePublicMessage(full.message),
        outboundIp: full.outboundIp,
        senderConfigured: full.senderConfigured,
        senderVerified: full.senderVerified,
        senderActive: full.senderActive,
      };
    }

    res.json({
      apiReachable: true,
      hasApiKey: Boolean(cfg.apiKey && keyValid),
      configured: Boolean(cfg.apiKey && keyValid && senderConfigured),
      keyFormat: diag.format,
      senderConfigured,
      senderEmailMasked: senderConfigured ? maskEmail(cfg.senderEmail) : '',
      senderName: cfg.senderName,
      deliveryMode: 'server',
      authActionMode: 'smtp_relay_required',
      ...(live ? { live } : {}),
    });
  });

  // Admin-only full live Brevo diagnostic (account auth + verified senders + outbound IP + remaining credits)
  app.get('/api/email/verify', async (req: Request, res: Response) => {
    const authResult = await extractVerifiedToken(req);
    if (!authResult) {
      res.status(401).json({ ok: false, error: 'Authentication required.' });
      return;
    }
    const adminAllowed = await isCallerAdmin(authResult.token, authResult.raw);
    if (!adminAllowed) {
      res.status(403).json({ ok: false, error: 'Verified admin access required.' });
      return;
    }

    const overrideEmail = typeof req.query.senderEmail === 'string' ? req.query.senderEmail : undefined;
    const cfg = getServerBrevoConfig(req, overrideEmail ? { email: overrideEmail } : undefined);
    const diag = getBrevoKeyDiagnostics(cfg.apiKey);
    const result = await runBrevoLiveCheck(cfg, true);

    if (!result.ok) {
      console.warn('[brevo-verify]', {
        httpStatus: result.httpStatus,
        code: result.code,
        outboundIp: result.outboundIp,
        senderVerified: result.senderVerified,
      });
    }

    res.json({
      ...result,
      keyFormat: diag.format,
      activeSenderSource: normalizeBrevoSenderEmail(overrideEmail || '') ? 'settings_override' : 'env',
      activeSenderMasked: cfg.senderEmail ? maskEmail(cfg.senderEmail) : '',
    });
  });

  // Admin-only server email sender (manual composer + full 13-template live tester)
  app.post('/api/email/send', async (req: Request, res: Response) => {
    const authResult = await extractVerifiedToken(req);
    if (!authResult) {
      res.status(401).json({ sent: false, error: 'Authentication required.' });
      return;
    }
    const adminAllowed = await isCallerAdmin(authResult.token, authResult.raw);
    if (!adminAllowed) {
      res.status(403).json({ sent: false, error: 'Verified admin access required to send store emails.' });
      return;
    }

    if (isRateLimited(`admin-email:${authResult.token.uid}`, 40, 15 * 60 * 1000)) {
      res.status(429).json({ sent: false, error: 'Rate limit reached. Please wait a few minutes and try again.' });
      return;
    }

    const payload = req.body?.payload;
    if (!isValidPayloadObject(payload)) {
      res.status(400).json({ sent: false, error: 'Invalid email template payload or recipient address.' });
      return;
    }

    const cfg = getServerBrevoConfig(req, req.body?.senderOverride, req.body?.branding);
    if (!cfg.apiKey || !cfg.senderEmail) {
      res.status(400).json({
        sent: false,
        skipped: true,
        reason: 'Set BREVO_API_KEY and BREVO_SENDER_EMAIL in server environment variables first.',
      });
      return;
    }

    const result = await sendTransactionalEmail(
      {
        enabled: true,
        apiKey: cfg.apiKey,
        senderEmail: cfg.senderEmail,
        senderName: cfg.senderName,
        siteUrl: cfg.siteUrl,
        supportPhone: cfg.supportPhone,
        supportEmail: cfg.supportEmail,
        supportAddress: cfg.supportAddress,
      },
      payload,
    );
    if (!result.sent) {
      console.warn('[email/send]', {
        type: payload.type,
        skipped: Boolean(result.skipped),
        reason: result.reason ? sanitizePublicMessage(result.reason) : 'unknown',
      });
    }
    res.status(result.sent ? 200 : result.skipped ? 200 : 502).json(result);
  });

  // Order lifecycle notifications (confirmation for buyer, status updates for admins)
  app.post('/api/orders/notify', async (req: Request, res: Response) => {
    const authResult = await extractVerifiedToken(req);
    if (!authResult) {
      res.status(401).json({ sent: false, error: 'Sign in required to send order notifications.' });
      return;
    }

    const payload = req.body?.payload;
    if (!isValidPayloadObject(payload)) {
      res.status(400).json({ sent: false, error: 'Invalid order email payload.' });
      return;
    }

    const allowedOrderTypes = new Set([
      'order_confirmation',
      'order_in_transit',
      'order_delivered',
      'order_on_hold',
      'order_cancelled',
    ]);
    if (!allowedOrderTypes.has(payload.type)) {
      res.status(400).json({ sent: false, error: 'Unsupported order notification type.' });
      return;
    }

    const adminAllowed = await isCallerAdmin(authResult.token, authResult.raw);
    const callerEmail = (authResult.token.email || '').trim().toLowerCase();
    const targetEmail = payload.toEmail.trim().toLowerCase();

    if (payload.type === 'order_confirmation') {
      if (!adminAllowed && (!authResult.token.email_verified || callerEmail !== targetEmail)) {
        res.status(403).json({ sent: false, error: 'You can only send order confirmations to your own verified email.' });
        return;
      }
    } else if (!adminAllowed) {
      res.status(403).json({ sent: false, error: 'Admin privileges required for order status emails.' });
      return;
    }

    if (isRateLimited(`order-email:${authResult.token.uid}`, 30, 15 * 60 * 1000)) {
      res.status(429).json({ sent: false, error: 'Too many email requests. Try again shortly.' });
      return;
    }

    const cfg = getServerBrevoConfig(req, req.body?.senderOverride, req.body?.branding);
    const result = await sendTransactionalEmail(
      {
        enabled: true,
        apiKey: cfg.apiKey,
        senderEmail: cfg.senderEmail,
        senderName: cfg.senderName,
        siteUrl: cfg.siteUrl,
        supportPhone: cfg.supportPhone,
        supportEmail: cfg.supportEmail,
        supportAddress: cfg.supportAddress,
      },
      payload,
    );
    if (!result.sent) {
      console.warn('[orders/notify]', {
        type: payload.type,
        skipped: Boolean(result.skipped),
        reason: result.reason ? sanitizePublicMessage(result.reason) : 'unknown',
      });
    }
    res.json(result);
  });

  // Branded Brevo welcome email right after new customer signup
  app.post('/api/auth/send-welcome', async (req: Request, res: Response) => {
    const authResult = await extractVerifiedToken(req);
    if (!authResult) {
      res.status(401).json({ sent: false, error: 'Authentication required.' });
      return;
    }
    const userEmail = (authResult.token.email || '').trim();
    if (!isDeliverableCustomerEmail(userEmail)) {
      res.json({ sent: false, skipped: true, reason: 'No deliverable email on account.' });
      return;
    }

    const now = Date.now();
    const lastSent = welcomeSentCache.get(authResult.token.uid) || 0;
    if (now - lastSent < 24 * 60 * 60 * 1000) {
      res.json({ sent: false, skipped: true, reason: 'Welcome email already sent recently.' });
      return;
    }

    const cfg = getServerBrevoConfig(req, req.body?.senderOverride, req.body?.branding);
    if (!cfg.apiKey || !cfg.senderEmail) {
      res.json({ sent: false, skipped: true, reason: 'Brevo server email is not configured.' });
      return;
    }

    const toName =
      (typeof req.body?.payload?.toName === 'string' && req.body.payload.toName.trim().slice(0, 100)) ||
      (typeof authResult.token.name === 'string' && authResult.token.name.trim().slice(0, 100)) ||
      'RODROW Shopper';

    welcomeSentCache.set(authResult.token.uid, now);
    const result = await sendTransactionalEmail(
      {
        enabled: true,
        apiKey: cfg.apiKey,
        senderEmail: cfg.senderEmail,
        senderName: cfg.senderName,
        siteUrl: cfg.siteUrl,
        supportPhone: cfg.supportPhone,
        supportEmail: cfg.supportEmail,
        supportAddress: cfg.supportAddress,
      },
      {
        type: 'welcome_notice',
        toEmail: userEmail,
        toName,
      },
    );
    if (!result.sent) {
      welcomeSentCache.delete(authResult.token.uid);
      console.warn('[auth/send-welcome]', {
        skipped: Boolean(result.skipped),
        reason: result.reason ? sanitizePublicMessage(result.reason) : 'unknown',
      });
    }
    res.json(result);
  });

  // Security notices (password reset notice & email change alert)
  app.post('/api/auth/send-security-notice', async (req: Request, res: Response) => {
    const payload = req.body?.payload;
    if (!isValidPayloadObject(payload)) {
      res.status(400).json({ sent: false, error: 'Invalid security notice payload.' });
      return;
    }
    if (payload.type !== 'password_reset_notice' && payload.type !== 'email_change_alert') {
      res.status(400).json({ sent: false, error: 'Unsupported security notice type.' });
      return;
    }

    const ip = req.ip || 'unknown';
    const targetEmail = payload.toEmail.trim().toLowerCase();

    if (payload.type === 'email_change_alert') {
      const authResult = await extractVerifiedToken(req);
      if (!authResult) {
        res.status(401).json({ sent: false, error: 'Authentication required.' });
        return;
      }
      if (isRateLimited(`email-change:${authResult.token.uid}`, 6, 15 * 60 * 1000)) {
        res.status(429).json({ sent: false, error: 'Too many requests. Please wait a bit.' });
        return;
      }
    } else {
      if (
        isRateLimited(`pw-notice-ip:${ip}`, 5, 15 * 60 * 1000) ||
        isRateLimited(`pw-notice-email:${targetEmail}`, 2, 15 * 60 * 1000)
      ) {
        res.json({ sent: false, skipped: true, reason: 'Request throttled.' });
        return;
      }
    }

    const cfg = getServerBrevoConfig(req, req.body?.senderOverride, req.body?.branding);
    const result = await sendTransactionalEmail(
      {
        enabled: true,
        apiKey: cfg.apiKey,
        senderEmail: cfg.senderEmail,
        senderName: cfg.senderName,
        siteUrl: cfg.siteUrl,
        supportPhone: cfg.supportPhone,
        supportEmail: cfg.supportEmail,
        supportAddress: cfg.supportAddress,
      },
      payload,
    );
    res.json(result);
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
