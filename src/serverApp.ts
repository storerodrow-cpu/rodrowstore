import crypto from 'node:crypto';
import dns from 'node:dns';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';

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
} from './lib/email';
import {
  getBrevoKeyDiagnostics,
  normalizeBrevoApiKey,
  normalizeBrevoSenderEmail,
} from './lib/env';
import {
  buildPathaoOrderPayload,
  buildPathaoPricePayload,
  buildPathaoStorePayload,
  isValidPathaoConsignmentId,
  mapPathaoStatusToPipeline,
  resolvePathaoBaseUrl,
  type PathaoArea,
  type PathaoCity,
  type PathaoLiveStatusMapping,
  type PathaoStore,
  type PathaoZone,
} from './lib/pathao';

const appBaseDir =
  typeof __dirname === 'string' && __dirname ? __dirname : process.cwd();

const BOOTSTRAP_ADMIN_EMAIL = 'storerodrow@gmail.com';

interface FirebaseAppletConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseAppletConfig(): FirebaseAppletConfig {
  const candidates = [
    path.resolve(appBaseDir, 'firebase-applet-config.json'),
    path.resolve(appBaseDir, '..', 'firebase-applet-config.json'),
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
  ];
  for (const cfgPath of candidates) {
    try {
      if (fs.existsSync(cfgPath)) {
        return JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as FirebaseAppletConfig;
      }
    } catch {
      // Try next candidate
    }
  }
  return {};
}

const firebaseConfig = loadFirebaseAppletConfig();
const firebaseProjectId =
  firebaseConfig.projectId ||
  process.env.FIREBASE_PROJECT_ID ||
  process.env.VITE_FIREBASE_PROJECT_ID ||
  'gen-lang-client-0462987006';
const firestoreDatabaseId =
  firebaseConfig.firestoreDatabaseId || 'ai-studio-ec0b6b54-065a-4bd2-8563-d7a9f8349a5e';

interface VerifiedFirebaseUser {
  uid: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
}

const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
let cachedFirebaseCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

async function getFirebasePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedFirebaseCerts && cachedFirebaseCerts.expiresAt > now) {
    return cachedFirebaseCerts.certs;
  }
  const res = await fetch(FIREBASE_CERTS_URL, { headers: { accept: 'application/json' } });
  if (!res.ok) {
    throw new Error(`Failed to load Firebase public certificates (HTTP ${res.status})`);
  }
  const certs = (await res.json()) as Record<string, string>;
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) : 3600;
  cachedFirebaseCerts = { certs, expiresAt: now + maxAgeSec * 1000 };
  return certs;
}

async function verifyFirebaseIdToken(rawToken: string): Promise<VerifiedFirebaseUser | null> {
  if (!firebaseProjectId) return null;
  const parts = rawToken.split('.');
  if (parts.length !== 3) return null;

  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return null;

  let header: { alg?: string; kid?: string };
  let payload: {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
  };
  try {
    header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf-8')) as typeof header;
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8')) as typeof payload;
  } catch {
    return null;
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return null;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIss = `https://securetoken.google.com/${firebaseProjectId}`;
  if (
    payload.aud !== firebaseProjectId ||
    payload.iss !== expectedIss ||
    typeof payload.sub !== 'string' ||
    payload.sub.length === 0 ||
    payload.sub.length > 128 ||
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSec ||
    typeof payload.iat !== 'number' ||
    payload.iat > nowSec + 300 ||
    (typeof payload.auth_time === 'number' && payload.auth_time > nowSec + 300)
  ) {
    return null;
  }

  let certs = await getFirebasePublicCerts(false);
  let certPem = certs[header.kid];
  if (!certPem) {
    certs = await getFirebasePublicCerts(true);
    certPem = certs[header.kid];
  }
  if (!certPem) return null;

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signatureOk = verifier.verify(certPem, Buffer.from(sigB64, 'base64url'));
  if (!signatureOk) return null;

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : undefined,
    email_verified: Boolean(payload.email_verified),
    name: typeof payload.name === 'string' ? payload.name : undefined,
  };
}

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

  const isUnreachableOrigin = (url: string) =>
    /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(?:\/|$)/i.test(url) ||
    /^https?:\/\/(?:ais-dev-|ais-pre-)[^/]+/i.test(url) ||
    /^https?:\/\/(?:www\.)?rodrow\.com(?:\/|$)/i.test(url);

  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000';
  const fallbackBase = `${proto}://${host}`.replace(/\/+$/, '');
  const brandingSite = typeof branding?.siteUrl === 'string' ? branding.siteUrl.trim().replace(/\/+$/, '') : '';
  const envSite = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  const candidateSites = [envSite, brandingSite, fallbackBase].filter(Boolean);
  const siteUrl = candidateSites.find((u) => !isUnreachableOrigin(u)) || 'https://rodrowstore.vercel.app';
  const cdnBase = (
    (typeof branding?.cdnBase === 'string' ? branding.cdnBase.trim() : '') ||
    (process.env.VITE_CLOUDFLARE_R2_PUBLIC_URL || '').trim()
  ).replace(/\/+$/, '');

  const rawSupportEmail = typeof branding?.supportEmail === 'string' ? branding.supportEmail.trim().slice(0, 120) : '';
  const senderDomain = senderEmail.split('@')[1]?.toLowerCase() || '';
  const supportEmail =
    !rawSupportEmail || (rawSupportEmail.toLowerCase() === 'support@rodrow.com' && senderDomain !== 'rodrow.com')
      ? senderEmail || rawSupportEmail || undefined
      : rawSupportEmail;

  return {
    apiKey,
    senderEmail,
    senderName,
    siteUrl,
    cdnBase: /^https?:\/\//i.test(cdnBase) ? cdnBase : undefined,
    logoUrl: typeof branding?.logoUrl === 'string' ? branding.logoUrl.trim().slice(0, 400) : undefined,
    supportPhone: typeof branding?.supportPhone === 'string' ? branding.supportPhone.slice(0, 40) : undefined,
    supportEmail,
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

async function extractVerifiedToken(req: Request): Promise<{ token: VerifiedFirebaseUser; raw: string } | null> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const raw = authHeader.slice(7).trim();
  if (!raw) return null;
  try {
    const token = await verifyFirebaseIdToken(raw);
    return token ? { token, raw } : null;
  } catch {
    return null;
  }
}

async function isCallerAdmin(decoded: VerifiedFirebaseUser, rawIdToken: string): Promise<boolean> {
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

export function createApiApp() {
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

  const jsonParser = express.json({ limit: '1mb' });
  app.use((req, res, next) => {
    if (req.body !== undefined) {
      next();
      return;
    }
    jsonParser(req, res, next);
  });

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
    freeWebmailSender?: boolean;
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

      const senderDomain = cfg.senderEmail.trim().toLowerCase().split('@')[1] || '';
      const freeWebmailSender = ['gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'live.com', 'icloud.com'].includes(
        senderDomain,
      );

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
        freeWebmailSender,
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
        freeWebmailSender: full.freeWebmailSender,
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
        cdnBase: cfg.cdnBase,
        logoUrl: cfg.logoUrl,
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
        cdnBase: cfg.cdnBase,
        logoUrl: cfg.logoUrl,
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
        cdnBase: cfg.cdnBase,
        logoUrl: cfg.logoUrl,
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
        cdnBase: cfg.cdnBase,
        logoUrl: cfg.logoUrl,
        supportPhone: cfg.supportPhone,
        supportEmail: cfg.supportEmail,
        supportAddress: cfg.supportAddress,
      },
      payload,
    );
    res.json(result);
  });

  // Dynamic XML Sitemap for SEO
  app.get(['/sitemap.xml', '/api/sitemap'], (req: Request, res: Response) => {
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

  // ---------------------------------------------------------------------------
  // Pathao Courier Merchant API v1 (Admin-only, Manual Booking After Order Review)
  // Checkout NEVER auto-books parcels; admins trigger booking explicitly from AdminOrders.
  // ---------------------------------------------------------------------------
  interface PathaoTokenCache {
    accessToken: string;
    refreshToken?: string;
    expiresAt: number;
    cacheKey: string;
  }

  let pathaoTokenCache: PathaoTokenCache | null = null;
  let pathaoCitiesCache: { at: number; mode: string; data: PathaoCity[] } | null = null;
  let pathaoStoresCache: { at: number; mode: string; data: PathaoStore[] } | null = null;
  const pathaoZonesCache = new Map<string, { at: number; data: PathaoZone[] }>();
  const pathaoAreasCache = new Map<string, { at: number; data: PathaoArea[] }>();
  const pathaoTrackCache = new Map<
    string,
    {
      at: number;
      payload: {
        consignmentId: string;
        orderStatus?: string;
        orderStatusSlug?: string;
        updatedAt?: string;
        mapped: PathaoLiveStatusMapping;
      };
    }
  >();

  function getServerPathaoConfig() {
    const rawBaseUrl = process.env.PATHAO_BASE_URL || '';
    const resolvedBase = resolvePathaoBaseUrl(rawBaseUrl);
    const clientId = (process.env.PATHAO_CLIENT_ID || '').trim();
    const clientSecret = (process.env.PATHAO_CLIENT_SECRET || '').trim();
    const username = (process.env.PATHAO_USERNAME || '').trim();
    const password = (process.env.PATHAO_PASSWORD || '').trim();
    const rawStoreId = (process.env.PATHAO_STORE_ID || '').trim();
    const parsedStoreId = /^\d+$/.test(rawStoreId) ? Number(rawStoreId) : null;

    const hasClientId = Boolean(clientId);
    const hasClientSecret = Boolean(clientSecret);
    const hasUsername = Boolean(username);
    const hasPassword = Boolean(password);
    const hasStoreId = Boolean(parsedStoreId && parsedStoreId > 0);
    const configured = resolvedBase.valid && hasClientId && hasClientSecret && hasUsername && hasPassword;

    return {
      baseUrl: resolvedBase.baseUrl,
      mode: resolvedBase.mode,
      baseUrlValid: resolvedBase.valid,
      clientId,
      clientSecret,
      username,
      password,
      defaultStoreId: parsedStoreId,
      hasClientId,
      hasClientSecret,
      hasUsername,
      hasPassword,
      hasStoreId,
      configured,
    };
  }

  async function requireVerifiedAdmin(req: Request, res: Response) {
    const authResult = await extractVerifiedToken(req);
    if (!authResult) {
      res.status(401).json({ ok: false, error: 'Authentication required.' });
      return null;
    }
    const adminAllowed = await isCallerAdmin(authResult.token, authResult.raw);
    if (!adminAllowed) {
      res.status(403).json({ ok: false, error: 'Verified admin access required.' });
      return null;
    }
    return authResult;
  }

  async function getPathaoAccessToken(
    cfg: ReturnType<typeof getServerPathaoConfig>,
    forceRefresh = false,
  ): Promise<{ ok: true; token: string } | { ok: false; error: string; status?: number }> {
    if (!cfg.baseUrlValid) {
      return {
        ok: false,
        error: 'PATHAO_BASE_URL must be https://api-hermes.pathao.com or https://courier-api-sandbox.pathao.com.',
        status: 400,
      };
    }
    if (!cfg.configured) {
      return {
        ok: false,
        error: 'Missing Pathao server env vars (PATHAO_CLIENT_ID, PATHAO_CLIENT_SECRET, PATHAO_USERNAME, PATHAO_PASSWORD).',
        status: 400,
      };
    }

    const cacheKey = `${cfg.baseUrl}:${cfg.clientId}:${cfg.username}`;
    const now = Date.now();
    if (
      !forceRefresh &&
      pathaoTokenCache &&
      pathaoTokenCache.cacheKey === cacheKey &&
      pathaoTokenCache.expiresAt > now + 60_000
    ) {
      return { ok: true, token: pathaoTokenCache.accessToken };
    }

    // Try refresh_token grant first if we have a cached refreshToken for the same credentials
    const cachedRefreshToken =
      pathaoTokenCache && pathaoTokenCache.cacheKey === cacheKey ? pathaoTokenCache.refreshToken : undefined;

    if (cachedRefreshToken) {
      const refreshCtrl = new AbortController();
      const refreshTimer = setTimeout(() => refreshCtrl.abort(), 8_000);
      try {
        const refreshRes = await fetch(`${cfg.baseUrl}/aladdin/api/v1/issue-token`, {
          method: 'POST',
          headers: {
            accept: 'application/json',
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            client_id: cfg.clientId,
            client_secret: cfg.clientSecret,
            grant_type: 'refresh_token',
            refresh_token: cachedRefreshToken,
          }),
          signal: refreshCtrl.signal,
        });
        const refreshBody = (await refreshRes.json().catch(() => ({}))) as {
          access_token?: string;
          refresh_token?: string;
          expires_in?: number;
        };
        if (refreshRes.ok && refreshBody.access_token) {
          const expiresInSec = Number(refreshBody.expires_in) || 432_000;
          pathaoTokenCache = {
            accessToken: refreshBody.access_token,
            refreshToken: refreshBody.refresh_token || cachedRefreshToken,
            expiresAt: now + Math.max(300, expiresInSec - 300) * 1000,
            cacheKey,
          };
          return { ok: true, token: refreshBody.access_token };
        }
      } catch {
        // fallback cleanly to password grant below
      } finally {
        clearTimeout(refreshTimer);
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const tokenRes = await fetch(`${cfg.baseUrl}/aladdin/api/v1/issue-token`, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          client_id: cfg.clientId,
          client_secret: cfg.clientSecret,
          username: cfg.username,
          password: cfg.password,
          grant_type: 'password',
        }),
        signal: controller.signal,
      });

      const body = (await tokenRes.json().catch(() => ({}))) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        message?: string;
        error?: string;
      };

      if (!tokenRes.ok || !body.access_token) {
        return {
          ok: false,
          status: tokenRes.status || 502,
          error: sanitizePublicMessage(
            body.message || body.error || `Pathao authentication failed (HTTP ${tokenRes.status}).`,
          ),
        };
      }

      const expiresInSec = Number(body.expires_in) || 432_000;
      pathaoTokenCache = {
        accessToken: body.access_token,
        refreshToken: body.refresh_token,
        expiresAt: now + Math.max(300, expiresInSec - 300) * 1000,
        cacheKey,
      };
      return { ok: true, token: body.access_token };
    } catch (err) {
      return {
        ok: false,
        status: 502,
        error: err instanceof Error ? err.message : 'Unable to connect to Pathao authentication server.',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async function pathaoApiRequest<T = Record<string, unknown>>(
    cfg: ReturnType<typeof getServerPathaoConfig>,
    endpoint: string,
    init?: { method?: 'GET' | 'POST'; body?: unknown },
    retryOn401 = true,
  ): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string }> {
    const tokenResult = await getPathaoAccessToken(cfg, false);
    if (!tokenResult.ok) {
      return { ok: false, status: tokenResult.status || 400, error: tokenResult.error };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    try {
      const response = await fetch(`${cfg.baseUrl}${endpoint}`, {
        method: init?.method || 'GET',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          authorization: `Bearer ${tokenResult.token}`,
        },
        ...(init?.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
        signal: controller.signal,
      });

      if (response.status === 401 && retryOn401) {
        clearTimeout(timer);
        pathaoTokenCache = null;
        const fresh = await getPathaoAccessToken(cfg, true);
        if (!fresh.ok) {
          return { ok: false, status: fresh.status || 401, error: fresh.error };
        }
        return pathaoApiRequest<T>(cfg, endpoint, init, false);
      }

      const json = (await response.json().catch(() => ({}))) as {
        message?: string;
        errors?: Record<string, unknown>;
        data?: T;
      } & T;

      if (!response.ok) {
        const flatErrors =
          json.errors && typeof json.errors === 'object'
            ? Object.values(json.errors)
                .flatMap((v) => (Array.isArray(v) ? v : [v]))
                .filter(Boolean)
                .join(' ')
            : '';
        return {
          ok: false,
          status: response.status,
          error: sanitizePublicMessage(
            flatErrors || json.message || `Pathao returned HTTP ${response.status}.`,
          ),
        };
      }

      return { ok: true, data: json };
    } catch (err) {
      return {
        ok: false,
        status: 502,
        error: err instanceof Error ? err.message : 'Network error calling Pathao API.',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  app.get('/api/courier/pathao/status', async (req: Request, res: Response) => {
    const admin = await requireVerifiedAdmin(req, res);
    if (!admin) return;

    const cfg = getServerPathaoConfig();
    const checkLive = req.query.live === 'true';

    let live:
      | { ok: boolean; message: string; storeCount?: number; stores?: PathaoStore[] }
      | undefined;

    if (checkLive) {
      const tokenCheck = await getPathaoAccessToken(cfg, true);
      if (!tokenCheck.ok) {
        live = { ok: false, message: tokenCheck.error };
      } else {
        const storesRes = await pathaoApiRequest<{ data?: { data?: PathaoStore[] } | PathaoStore[] }>(
          cfg,
          '/aladdin/api/v1/stores',
        );
        if (!storesRes.ok) {
          live = { ok: false, message: storesRes.error };
        } else {
          const rawOuter = (storesRes.data as { data?: { data?: PathaoStore[] } | PathaoStore[] }).data;
          const storesList = Array.isArray(rawOuter)
            ? rawOuter
            : Array.isArray(rawOuter?.data)
              ? rawOuter.data
              : [];
          pathaoStoresCache = { at: Date.now(), mode: cfg.mode, data: storesList };
          live = {
            ok: true,
            message: `Connected to Pathao (${cfg.mode}) · ${storesList.length} pickup store${storesList.length === 1 ? '' : 's'} found.`,
            storeCount: storesList.length,
            stores: storesList,
          };
        }
      }
    }

    res.json({
      apiReachable: true,
      configured: cfg.configured,
      mode: cfg.mode,
      baseUrlValid: cfg.baseUrlValid,
      autoBookOnCheckout: false,
      defaultStoreId: cfg.defaultStoreId,
      envFlags: {
        hasClientId: cfg.hasClientId,
        hasClientSecret: cfg.hasClientSecret,
        hasUsername: cfg.hasUsername,
        hasPassword: cfg.hasPassword,
        hasStoreId: cfg.hasStoreId,
      },
      ...(live ? { live } : {}),
    });
  });

  app.get('/api/courier/pathao/stores', async (req: Request, res: Response) => {
    const admin = await requireVerifiedAdmin(req, res);
    if (!admin) return;
    const cfg = getServerPathaoConfig();

    const now = Date.now();
    if (pathaoStoresCache && pathaoStoresCache.mode === cfg.mode && now - pathaoStoresCache.at < 5 * 60_000) {
      res.json({ stores: pathaoStoresCache.data });
      return;
    }

    const r = await pathaoApiRequest<{ data?: { data?: PathaoStore[] } | PathaoStore[] }>(
      cfg,
      '/aladdin/api/v1/stores',
    );
    if (!r.ok) {
      res.status(r.status >= 400 ? r.status : 502).json({ stores: [], error: r.error });
      return;
    }
    const rawOuter = (r.data as { data?: { data?: PathaoStore[] } | PathaoStore[] }).data;
    const stores = Array.isArray(rawOuter) ? rawOuter : Array.isArray(rawOuter?.data) ? rawOuter.data : [];
    pathaoStoresCache = { at: now, mode: cfg.mode, data: stores };
    res.json({ stores });
  });

  app.get('/api/courier/pathao/cities', async (req: Request, res: Response) => {
    const admin = await requireVerifiedAdmin(req, res);
    if (!admin) return;
    const cfg = getServerPathaoConfig();

    const now = Date.now();
    if (pathaoCitiesCache && pathaoCitiesCache.mode === cfg.mode && now - pathaoCitiesCache.at < 60 * 60_000) {
      res.json({ cities: pathaoCitiesCache.data });
      return;
    }

    const r = await pathaoApiRequest<{ data?: { data?: PathaoCity[] } | PathaoCity[] }>(
      cfg,
      '/aladdin/api/v1/city-list',
    );
    if (!r.ok) {
      res.status(r.status >= 400 ? r.status : 502).json({ cities: [], error: r.error });
      return;
    }
    const rawOuter = (r.data as { data?: { data?: PathaoCity[] } | PathaoCity[] }).data;
    const cities = Array.isArray(rawOuter) ? rawOuter : Array.isArray(rawOuter?.data) ? rawOuter.data : [];
    pathaoCitiesCache = { at: now, mode: cfg.mode, data: cities };
    res.json({ cities });
  });

  app.get('/api/courier/pathao/zones/:cityId', async (req: Request, res: Response) => {
    const admin = await requireVerifiedAdmin(req, res);
    if (!admin) return;
    const cityId = Number(req.params.cityId);
    if (!Number.isInteger(cityId) || cityId <= 0) {
      res.status(400).json({ zones: [], error: 'Invalid Pathao cityId.' });
      return;
    }

    const cfg = getServerPathaoConfig();
    const cacheKey = `${cfg.mode}:${cityId}`;
    const now = Date.now();
    const cached = pathaoZonesCache.get(cacheKey);
    if (cached && now - cached.at < 60 * 60_000) {
      res.json({ zones: cached.data });
      return;
    }

    const r = await pathaoApiRequest<{ data?: { data?: PathaoZone[] } | PathaoZone[] }>(
      cfg,
      `/aladdin/api/v1/cities/${cityId}/zone-list`,
    );
    if (!r.ok) {
      res.status(r.status >= 400 ? r.status : 502).json({ zones: [], error: r.error });
      return;
    }
    const rawOuter = (r.data as { data?: { data?: PathaoZone[] } | PathaoZone[] }).data;
    const zones = Array.isArray(rawOuter) ? rawOuter : Array.isArray(rawOuter?.data) ? rawOuter.data : [];
    pathaoZonesCache.set(cacheKey, { at: now, data: zones });
    res.json({ zones });
  });

  app.get('/api/courier/pathao/areas/:zoneId', async (req: Request, res: Response) => {
    const admin = await requireVerifiedAdmin(req, res);
    if (!admin) return;
    const zoneId = Number(req.params.zoneId);
    if (!Number.isInteger(zoneId) || zoneId <= 0) {
      res.status(400).json({ areas: [], error: 'Invalid Pathao zoneId.' });
      return;
    }

    const cfg = getServerPathaoConfig();
    const cacheKey = `${cfg.mode}:${zoneId}`;
    const now = Date.now();
    const cached = pathaoAreasCache.get(cacheKey);
    if (cached && now - cached.at < 60 * 60_000) {
      res.json({ areas: cached.data });
      return;
    }

    const r = await pathaoApiRequest<{ data?: { data?: PathaoArea[] } | PathaoArea[] }>(
      cfg,
      `/aladdin/api/v1/zones/${zoneId}/area-list`,
    );
    if (!r.ok) {
      res.status(r.status >= 400 ? r.status : 502).json({ areas: [], error: r.error });
      return;
    }
    const rawOuter = (r.data as { data?: { data?: PathaoArea[] } | PathaoArea[] }).data;
    const areas = Array.isArray(rawOuter) ? rawOuter : Array.isArray(rawOuter?.data) ? rawOuter.data : [];
    pathaoAreasCache.set(cacheKey, { at: now, data: areas });
    res.json({ areas });
  });

  app.post('/api/courier/pathao/book', async (req: Request, res: Response) => {
    const admin = await requireVerifiedAdmin(req, res);
    if (!admin) return;

    if (isRateLimited(`admin-pathao-book:${admin.token.uid}`, 40, 15 * 60 * 1000)) {
      res.status(429).json({ booked: false, error: 'Rate limit reached. Try again in a few minutes.' });
      return;
    }

    const cfg = getServerPathaoConfig();
    const body = (req.body || {}) as Record<string, unknown>;
    const effectiveStoreId = Number(body.storeId) || cfg.defaultStoreId || 0;

    const validated = buildPathaoOrderPayload({
      storeId: effectiveStoreId,
      merchantOrderId: String(body.merchantOrderId || ''),
      recipientName: String(body.recipientName || ''),
      recipientPhone: String(body.recipientPhone || ''),
      recipientAddress: String(body.recipientAddress || ''),
      recipientCity: body.recipientCity ? Number(body.recipientCity) : undefined,
      recipientZone: body.recipientZone ? Number(body.recipientZone) : undefined,
      recipientArea: body.recipientArea ? Number(body.recipientArea) : undefined,
      deliveryType: Number(body.deliveryType) === 12 ? 12 : 48,
      itemType: Number(body.itemType) === 1 ? 1 : 2,
      itemQuantity: Number(body.itemQuantity || 1),
      itemWeight: Number(body.itemWeight || 0.5),
      itemDescription: typeof body.itemDescription === 'string' ? body.itemDescription : undefined,
      specialInstruction: typeof body.specialInstruction === 'string' ? body.specialInstruction : undefined,
      amountToCollect: Number(body.amountToCollect || 0),
    });

    if (!validated.ok) {
      res.status(400).json({ booked: false, error: validated.error });
      return;
    }

    const r = await pathaoApiRequest<{
      data?: {
        consignment_id?: string;
        merchant_order_id?: string;
        order_status?: string;
        delivery_fee?: number;
      };
      consignment_id?: string;
      merchant_order_id?: string;
      order_status?: string;
      delivery_fee?: number;
    }>(cfg, '/aladdin/api/v1/orders', {
      method: 'POST',
      body: validated.payload,
    });

    if (!r.ok) {
      console.warn('[pathao/book]', {
        orderId: validated.payload.merchant_order_id,
        status: r.status,
        error: r.error,
      });
      res.status(r.status >= 400 ? r.status : 502).json({ booked: false, error: r.error });
      return;
    }

    const orderData = r.data.data || r.data;
    const consignmentId = orderData?.consignment_id || '';
    if (!consignmentId) {
      res.status(502).json({
        booked: false,
        error: 'Pathao accepted the request but did not return a consignment ID.',
      });
      return;
    }

    res.json({
      booked: true,
      consignmentId,
      merchantOrderId: orderData?.merchant_order_id || validated.payload.merchant_order_id,
      orderStatus: orderData?.order_status || 'Pending',
      deliveryFee: typeof orderData?.delivery_fee === 'number' ? orderData.delivery_fee : null,
    });
  });

  app.get('/api/courier/pathao/info/:consignmentId', async (req: Request, res: Response) => {
    const admin = await requireVerifiedAdmin(req, res);
    if (!admin) return;

    const consignmentId = String(req.params.consignmentId || '').trim();
    if (!isValidPathaoConsignmentId(consignmentId)) {
      res.status(400).json({ ok: false, error: 'Invalid Pathao consignment ID format.' });
      return;
    }

    const cfg = getServerPathaoConfig();
    const r = await pathaoApiRequest<{
      data?: {
        consignment_id?: string;
        order_status?: string;
        order_status_slug?: string;
        updated_at?: string;
      };
    }>(cfg, `/aladdin/api/v1/orders/${encodeURIComponent(consignmentId)}/info`);

    if (!r.ok) {
      res.status(r.status >= 400 ? r.status : 502).json({ ok: false, error: r.error });
      return;
    }

    const info = (r.data.data || r.data) as Record<string, unknown>;
    const orderStatus = typeof info.order_status === 'string' ? info.order_status : undefined;
    const orderStatusSlug = typeof info.order_status_slug === 'string' ? info.order_status_slug : undefined;
    const updatedAt = typeof info.updated_at === 'string' ? info.updated_at : undefined;
    const mapped = mapPathaoStatusToPipeline(orderStatusSlug, orderStatus);

    res.json({
      ok: true,
      consignmentId: String(info.consignment_id || consignmentId),
      orderStatus,
      orderStatusSlug,
      updatedAt,
      mapped,
      raw: info,
    });
  });

  // Public rate-limited live Pathao tracking lookup (zero PII: exposes only courier delivery stage & timestamp)
  app.get('/api/courier/pathao/public/track/:consignmentId', async (req: Request, res: Response) => {
    const ip = req.ip || 'unknown';
    if (isRateLimited(`pathao-pub-track:${ip}`, 80, 15 * 60 * 1000)) {
      res.status(429).json({ ok: false, error: 'Too many tracking requests. Please wait a moment.' });
      return;
    }

    const consignmentId = String(req.params.consignmentId || '').trim();
    if (!isValidPathaoConsignmentId(consignmentId)) {
      res.status(400).json({ ok: false, error: 'Invalid Pathao consignment ID.' });
      return;
    }

    const cfg = getServerPathaoConfig();
    if (!cfg.configured) {
      res.json({ ok: false, configured: false });
      return;
    }

    const forceRefresh = req.query.refresh === 'true';
    const cacheKey = `${cfg.mode}:${consignmentId}`;
    const now = Date.now();
    const cached = pathaoTrackCache.get(cacheKey);
    const cacheMaxAge = forceRefresh ? 12_000 : 45_000;
    if (cached && now - cached.at < cacheMaxAge) {
      res.json({
        ok: true,
        consignmentId: cached.payload.consignmentId,
        orderStatus: cached.payload.orderStatus,
        orderStatusSlug: cached.payload.orderStatusSlug,
        updatedAt: cached.payload.updatedAt,
        ...cached.payload.mapped,
      });
      return;
    }

    const r = await pathaoApiRequest<{
      data?: {
        consignment_id?: string;
        order_status?: string;
        order_status_slug?: string;
        updated_at?: string;
      };
    }>(cfg, `/aladdin/api/v1/orders/${encodeURIComponent(consignmentId)}/info`);

    if (!r.ok) {
      res.status(r.status >= 400 ? r.status : 502).json({ ok: false, error: r.error });
      return;
    }

    const info = (r.data.data || r.data) as Record<string, unknown>;
    const orderStatus = typeof info.order_status === 'string' ? info.order_status : undefined;
    const orderStatusSlug = typeof info.order_status_slug === 'string' ? info.order_status_slug : undefined;
    const updatedAt = typeof info.updated_at === 'string' ? info.updated_at : undefined;
    const mapped = mapPathaoStatusToPipeline(orderStatusSlug, orderStatus);

    const clean = {
      consignmentId: String(info.consignment_id || consignmentId),
      orderStatus,
      orderStatusSlug,
      updatedAt,
      mapped,
    };
    pathaoTrackCache.set(cacheKey, { at: now, payload: clean });

    res.json({
      ok: true,
      consignmentId: clean.consignmentId,
      orderStatus: clean.orderStatus,
      orderStatusSlug: clean.orderStatusSlug,
      updatedAt: clean.updatedAt,
      ...mapped,
    });
  });

  // Public Checkout read-only Pathao location endpoints (Cities -> Zones -> Areas, zero merchant/secret exposure)
  app.get('/api/courier/pathao/public/cities', async (req: Request, res: Response) => {
    const ip = req.ip || 'unknown';
    if (isRateLimited(`pathao-pub-cities:${ip}`, 120, 15 * 60 * 1000)) {
      res.status(429).json({ available: false, cities: [] });
      return;
    }
    const cfg = getServerPathaoConfig();
    if (!cfg.configured) {
      res.json({ available: false, cities: [] });
      return;
    }
    const now = Date.now();
    if (pathaoCitiesCache && pathaoCitiesCache.mode === cfg.mode && now - pathaoCitiesCache.at < 60 * 60_000) {
      res.json({ available: true, cities: pathaoCitiesCache.data });
      return;
    }
    const r = await pathaoApiRequest<{ data?: { data?: PathaoCity[] } | PathaoCity[] }>(
      cfg,
      '/aladdin/api/v1/city-list',
    );
    if (!r.ok) {
      res.json({ available: false, cities: [] });
      return;
    }
    const rawOuter = (r.data as { data?: { data?: PathaoCity[] } | PathaoCity[] }).data;
    const cities = Array.isArray(rawOuter) ? rawOuter : Array.isArray(rawOuter?.data) ? rawOuter.data : [];
    pathaoCitiesCache = { at: now, mode: cfg.mode, data: cities };
    res.json({ available: cities.length > 0, cities });
  });

  app.get('/api/courier/pathao/public/zones/:cityId', async (req: Request, res: Response) => {
    const ip = req.ip || 'unknown';
    if (isRateLimited(`pathao-pub-zones:${ip}`, 200, 15 * 60 * 1000)) {
      res.status(429).json({ zones: [] });
      return;
    }
    const cityId = Number(req.params.cityId);
    if (!Number.isInteger(cityId) || cityId <= 0) {
      res.status(400).json({ zones: [] });
      return;
    }
    const cfg = getServerPathaoConfig();
    if (!cfg.configured) {
      res.json({ zones: [] });
      return;
    }
    const cacheKey = `${cfg.mode}:${cityId}`;
    const now = Date.now();
    const cached = pathaoZonesCache.get(cacheKey);
    if (cached && now - cached.at < 60 * 60_000) {
      res.json({ zones: cached.data });
      return;
    }
    const r = await pathaoApiRequest<{ data?: { data?: PathaoZone[] } | PathaoZone[] }>(
      cfg,
      `/aladdin/api/v1/cities/${cityId}/zone-list`,
    );
    if (!r.ok) {
      res.json({ zones: [] });
      return;
    }
    const rawOuter = (r.data as { data?: { data?: PathaoZone[] } | PathaoZone[] }).data;
    const zones = Array.isArray(rawOuter) ? rawOuter : Array.isArray(rawOuter?.data) ? rawOuter.data : [];
    pathaoZonesCache.set(cacheKey, { at: now, data: zones });
    res.json({ zones });
  });

  app.get('/api/courier/pathao/public/areas/:zoneId', async (req: Request, res: Response) => {
    const ip = req.ip || 'unknown';
    if (isRateLimited(`pathao-pub-areas:${ip}`, 240, 15 * 60 * 1000)) {
      res.status(429).json({ areas: [] });
      return;
    }
    const zoneId = Number(req.params.zoneId);
    if (!Number.isInteger(zoneId) || zoneId <= 0) {
      res.status(400).json({ areas: [] });
      return;
    }
    const cfg = getServerPathaoConfig();
    if (!cfg.configured) {
      res.json({ areas: [] });
      return;
    }
    const cacheKey = `${cfg.mode}:${zoneId}`;
    const now = Date.now();
    const cached = pathaoAreasCache.get(cacheKey);
    if (cached && now - cached.at < 60 * 60_000) {
      res.json({ areas: cached.data });
      return;
    }
    const r = await pathaoApiRequest<{ data?: { data?: PathaoArea[] } | PathaoArea[] }>(
      cfg,
      `/aladdin/api/v1/zones/${zoneId}/area-list`,
    );
    if (!r.ok) {
      res.json({ areas: [] });
      return;
    }
    const rawOuter = (r.data as { data?: { data?: PathaoArea[] } | PathaoArea[] }).data;
    const areas = Array.isArray(rawOuter) ? rawOuter : Array.isArray(rawOuter?.data) ? rawOuter.data : [];
    pathaoAreasCache.set(cacheKey, { at: now, data: areas });
    res.json({ areas });
  });

  // Create a New Pathao Pickup Store (Admin-only)
  app.post('/api/courier/pathao/stores', async (req: Request, res: Response) => {
    const admin = await requireVerifiedAdmin(req, res);
    if (!admin) return;
    if (isRateLimited(`admin-pathao-store:${admin.token.uid}`, 10, 15 * 60 * 1000)) {
      res.status(429).json({ created: false, error: 'Too many store creation requests.' });
      return;
    }

    const cfg = getServerPathaoConfig();
    const body = (req.body || {}) as Record<string, unknown>;
    const validated = buildPathaoStorePayload({
      name: String(body.name || ''),
      contactName: String(body.contactName || ''),
      contactNumber: String(body.contactNumber || ''),
      secondaryContact: typeof body.secondaryContact === 'string' ? body.secondaryContact : undefined,
      address: String(body.address || ''),
      cityId: Number(body.cityId || 0),
      zoneId: Number(body.zoneId || 0),
      areaId: Number(body.areaId || 0),
    });

    if (!validated.ok) {
      res.status(400).json({ created: false, error: validated.error });
      return;
    }

    const r = await pathaoApiRequest<{ message?: string }>(cfg, '/aladdin/api/v1/stores', {
      method: 'POST',
      body: validated.payload,
    });
    if (!r.ok) {
      res.status(r.status >= 400 ? r.status : 502).json({ created: false, error: r.error });
      return;
    }
    pathaoStoresCache = null;
    res.json({
      created: true,
      message: sanitizePublicMessage(
        (r.data as { message?: string }).message || 'Pickup store submitted to Pathao for activation.',
      ),
    });
  });

  // Pathao Delivery Price Calculation API (Admin-only)
  app.post('/api/courier/pathao/price', async (req: Request, res: Response) => {
    const admin = await requireVerifiedAdmin(req, res);
    if (!admin) return;

    const cfg = getServerPathaoConfig();
    const body = (req.body || {}) as Record<string, unknown>;
    const validated = buildPathaoPricePayload({
      storeId: Number(body.storeId) || cfg.defaultStoreId || 0,
      itemType: Number(body.itemType) === 1 ? 1 : 2,
      deliveryType: Number(body.deliveryType) === 12 ? 12 : 48,
      itemWeight: Number(body.itemWeight || 0.5),
      recipientCity: Number(body.recipientCity || 0),
      recipientZone: Number(body.recipientZone || 0),
    });

    if (!validated.ok) {
      res.status(400).json({ ok: false, error: validated.error });
      return;
    }

    const r = await pathaoApiRequest<{
      data?: {
        price?: number;
        discount?: number;
        promo_discount?: number;
        cod_enabled?: number;
        cod_percentage?: number;
        final_price?: number;
      };
    }>(cfg, '/aladdin/api/v1/merchant/price-plan', {
      method: 'POST',
      body: validated.payload,
    });
    if (!r.ok) {
      res.status(r.status >= 400 ? r.status : 502).json({ ok: false, error: r.error });
      return;
    }
    const p = (r.data.data || r.data) as Record<string, unknown>;
    res.json({
      ok: true,
      price: typeof p.price === 'number' ? p.price : undefined,
      discount: typeof p.discount === 'number' ? p.discount : 0,
      promoDiscount: typeof p.promo_discount === 'number' ? p.promo_discount : 0,
      codEnabled: Boolean(p.cod_enabled),
      codPercentage: typeof p.cod_percentage === 'number' ? p.cod_percentage : 0,
      finalPrice: typeof p.final_price === 'number' ? p.final_price : typeof p.price === 'number' ? p.price : undefined,
    });
  });

  // Pathao Bulk Order Booking (Admin-only, Manual Batch After Review)
  app.post('/api/courier/pathao/book-bulk', async (req: Request, res: Response) => {
    const admin = await requireVerifiedAdmin(req, res);
    if (!admin) return;
    if (isRateLimited(`admin-pathao-bulk:${admin.token.uid}`, 15, 15 * 60 * 1000)) {
      res.status(429).json({ accepted: false, error: 'Rate limit reached. Please wait a few minutes.' });
      return;
    }

    const cfg = getServerPathaoConfig();
    const rawOrders = Array.isArray(req.body?.orders) ? (req.body.orders as Record<string, unknown>[]) : [];
    if (rawOrders.length === 0 || rawOrders.length > 50) {
      res.status(400).json({ accepted: false, error: 'Provide between 1 and 50 orders for Pathao bulk booking.' });
      return;
    }

    const validPayloads = [];
    for (const item of rawOrders) {
      const effectiveStoreId = Number(item.storeId) || cfg.defaultStoreId || 0;
      const v = buildPathaoOrderPayload({
        storeId: effectiveStoreId,
        merchantOrderId: String(item.merchantOrderId || ''),
        recipientName: String(item.recipientName || ''),
        recipientPhone: String(item.recipientPhone || ''),
        recipientAddress: String(item.recipientAddress || ''),
        recipientCity: item.recipientCity ? Number(item.recipientCity) : undefined,
        recipientZone: item.recipientZone ? Number(item.recipientZone) : undefined,
        recipientArea: item.recipientArea ? Number(item.recipientArea) : undefined,
        deliveryType: Number(item.deliveryType) === 12 ? 12 : 48,
        itemType: Number(item.itemType) === 1 ? 1 : 2,
        itemQuantity: Number(item.itemQuantity || 1),
        itemWeight: Number(item.itemWeight || 0.5),
        itemDescription: typeof item.itemDescription === 'string' ? item.itemDescription : undefined,
        specialInstruction: typeof item.specialInstruction === 'string' ? item.specialInstruction : undefined,
        amountToCollect: Number(item.amountToCollect || 0),
      });
      if (!v.ok) {
        res.status(400).json({
          accepted: false,
          error: `Order ${String(item.merchantOrderId || '#')}: ${v.error}`,
        });
        return;
      }
      validPayloads.push(v.payload);
    }

    const r = await pathaoApiRequest<{ message?: string }>(cfg, '/aladdin/api/v1/orders/bulk', {
      method: 'POST',
      body: { orders: validPayloads },
    });
    if (!r.ok) {
      res.status(r.status >= 400 ? r.status : 502).json({ accepted: false, error: r.error });
      return;
    }
    res.json({
      accepted: true,
      count: validPayloads.length,
      message: sanitizePublicMessage(
        (r.data as { message?: string }).message || `${validPayloads.length} orders queued with Pathao Courier.`,
      ),
    });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : 'Internal server error';
    if (!res.headersSent) {
      res.status(500).json({ ok: false, apiReachable: false, error: message });
    }
  });

  return app;
}
