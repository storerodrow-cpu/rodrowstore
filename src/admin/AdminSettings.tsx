import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Mail, RefreshCw, Send } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { useAuth } from '../hooks/useAuth';
import { useStoreSettings } from '../hooks/useSettings';
import {
  getCloudflareCdnBase,
  getImgbbApiKey,
  getR2UploadWorkerUrl,
  normalizeBrevoSenderEmail,
} from '../lib/env';
import { buildTestEmailPayload, isDeliverableCustomerEmail } from '../lib/email';
import {
  fetchServerEmailStatus,
  sendAdminEmailViaServer,
  verifyServerEmailConnection,
  type BrevoVerifyResult,
  type ServerEmailStatus,
} from '../lib/emailClient';
import { db } from '../lib/firebase';
import { DEFAULT_SETTINGS } from '../lib/seedData';
import { BD_DISTRICTS } from '../lib/format';
import type { StoreSettings } from '../types/store';

export default function AdminSettings() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { data: settings } = useStoreSettings();
  const [form, setForm] = useState<StoreSettings>(DEFAULT_SETTINGS);
  const [overrideDistrict, setOverrideDistrict] = useState('Chattogram');
  const [overrideCharge, setOverrideCharge] = useState('110');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [testEmailTo, setTestEmailTo] = useState('');
  const [sendingTest, setSendingTest] = useState(false);
  const [testFeedback, setTestFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const [serverEmailStatus, setServerEmailStatus] = useState<ServerEmailStatus | null>(null);
  const [liveCheck, setLiveCheck] = useState<BrevoVerifyResult | null>(null);
  const [checkingLive, setCheckingLive] = useState(false);

  useEffect(() => {
    if (settings) setForm(settings);
  }, [settings]);

  useEffect(() => {
    if (!testEmailTo && user?.email) {
      setTestEmailTo(user.email);
    }
  }, [user?.email, testEmailTo]);

  useEffect(() => {
    let active = true;
    void fetchServerEmailStatus().then((st) => {
      if (active) setServerEmailStatus(st);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleAddDistrictCharge = () => {
    const val = Math.max(0, Number(overrideCharge) || 0);
    setForm((prev) => ({
      ...prev,
      districtCharges: { ...(prev.districtCharges || {}), [overrideDistrict]: val },
    }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setSaveError('');
    try {
      const legacyStripped = { ...form } as StoreSettings & {
        cloudflareUploadEndpoint?: string;
        imgbbUploadEndpoint?: string;
        brevoEmailWorkerUrl?: string;
      };
      delete legacyStripped.cloudflareUploadEndpoint;
      delete legacyStripped.imgbbUploadEndpoint;
      delete legacyStripped.brevoEmailWorkerUrl;

      await setDoc(doc(db, 'settings', 'store'), {
        ...legacyStripped,
        cloudflareCdnBase: (form.cloudflareCdnBase || '').trim().replace(/\/+$/, ''),
        r2UploadWorkerUrl: (form.r2UploadWorkerUrl || '').trim().replace(/\/+$/, ''),
        brevoEnabled: form.brevoEnabled ?? true,
        brevoSenderEmail: (form.brevoSenderEmail || '').trim(),
        brevoSenderName: (form.brevoSenderName || 'RODROW').trim() || 'RODROW',
        dhakaDeliveryCharge: Number(form.dhakaDeliveryCharge) || 0,
        outsideDhakaDeliveryCharge: Number(form.outsideDhakaDeliveryCharge) || 0,
        freeDeliveryThreshold: Number(form.freeDeliveryThreshold) || 0,
        updatedAt: serverTimestamp(),
      });
      await queryClient.invalidateQueries({ queryKey: ['store-settings'] });
      setSaved(true);
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Unable to save store settings. Check your permissions and try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  const envR2Url = getCloudflareCdnBase();
  const envR2WorkerUrl = getR2UploadWorkerUrl();
  const hasImgbbEnvKey = Boolean(getImgbbApiKey());
  const brevoKeyFormat = serverEmailStatus?.keyFormat || 'missing';

  const handleCheckLiveConnection = async () => {
    setCheckingLive(true);
    try {
      const effectiveOverride = normalizeBrevoSenderEmail(form.brevoSenderEmail || '');
      const result = await verifyServerEmailConnection(effectiveOverride || undefined);
      setLiveCheck(result);
    } finally {
      setCheckingLive(false);
    }
  };

  const handleSendTestEmail = async () => {
    const target = (testEmailTo || user?.email || '').trim();
    if (!isDeliverableCustomerEmail(target)) {
      setTestFeedback({
        kind: 'error',
        message: 'Enter a valid recipient email address to send a Brevo test email.',
      });
      return;
    }

    const effectiveSenderEmail = normalizeBrevoSenderEmail(form.brevoSenderEmail || '');
    if (!serverEmailStatus?.apiReachable) {
      setTestFeedback({
        kind: 'error',
        message: 'Backend /api server is unreachable on this published site. Deploy with the Node server (npm run build && npm start).',
      });
      return;
    }
    if (!serverEmailStatus.hasApiKey) {
      setTestFeedback({
        kind: 'error',
        message: 'BREVO_API_KEY is not configured in this published server environment. Add it in your Publish / hosting environment variables and redeploy.',
      });
      return;
    }
    if (!effectiveSenderEmail && !serverEmailStatus.senderConfigured) {
      setTestFeedback({
        kind: 'error',
        message: 'Set BREVO_SENDER_EMAIL on the server or fill in Sender Email Override above before testing.',
      });
      return;
    }

    setSendingTest(true);
    setTestFeedback(null);
    try {
      const result = await sendAdminEmailViaServer(
        {
          enabled: true,
          senderEmail: effectiveSenderEmail || undefined,
          senderName: (form.brevoSenderName || serverEmailStatus?.senderName || 'RODROW').trim(),
          siteUrl: typeof window !== 'undefined' ? window.location.origin : 'https://rodrow.com',
          supportPhone: form.supportPhone,
          supportEmail: form.supportEmail,
          supportAddress: form.supportAddress,
        },
        buildTestEmailPayload({
          toEmail: target,
          toName: user?.displayName || 'RODROW Admin',
          triggeredBy: user?.email || 'Admin Settings',
        }),
      );

      if (result.sent) {
        setTestFeedback({
          kind: 'success',
          message: `Test email sent successfully to ${target} via Brevo.`,
        });
      } else {
        setTestFeedback({
          kind: 'error',
          message: result.reason || 'Brevo did not accept the test email.',
        });
      }
    } catch (err) {
      setTestFeedback({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Failed to send test email.',
      });
    } finally {
      setSendingTest(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-4xl">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#081B33]">Store Settings</h1>
          <p className="text-xs text-slate-500">Delivery charges, Send Money / COD gateways, Cloudflare R2 CDN, chat support, and analytics.</p>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 rounded-lg bg-[#FF5500] text-white text-xs sm:text-sm font-semibold hover:bg-[#E04800] cursor-pointer"
        >
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </div>

      {saved && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>Settings updated and published to storefront.</span>
        </div>
      )}

      {saveError && (
        <div role="alert" className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{saveError}</span>
        </div>
      )}

      {/* Delivery Charges */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <h2 className="text-sm font-bold text-[#081B33]">Delivery &amp; District Overrides (BDT)</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">Inside Dhaka (৳)</label>
            <input type="number" min={0} value={form.dhakaDeliveryCharge} onChange={(e) => setForm({ ...form, dhakaDeliveryCharge: Number(e.target.value) })} className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg" />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">Outside Dhaka (৳)</label>
            <input type="number" min={0} value={form.outsideDhakaDeliveryCharge} onChange={(e) => setForm({ ...form, outsideDhakaDeliveryCharge: Number(e.target.value) })} className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg" />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">Free Delivery Threshold (৳)</label>
            <input type="number" min={0} value={form.freeDeliveryThreshold} onChange={(e) => setForm({ ...form, freeDeliveryThreshold: Number(e.target.value) })} className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg" />
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 space-y-2">
          <p className="text-xs font-semibold text-slate-600">District-Specific Charge Override</p>
          <div className="flex flex-wrap gap-2">
            <select value={overrideDistrict} onChange={(e) => setOverrideDistrict(e.target.value)} className="h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white">
              {BD_DISTRICTS.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
            <input type="number" min={0} value={overrideCharge} onChange={(e) => setOverrideCharge(e.target.value)} className="w-28 h-9 px-3 text-xs font-mono border border-slate-300 rounded-lg" />
            <button type="button" onClick={handleAddDistrictCharge} className="h-9 px-3 rounded-lg bg-[#081B33] text-white text-xs font-semibold cursor-pointer">
              Set Override
            </button>
          </div>
          {form.districtCharges && Object.keys(form.districtCharges).length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(form.districtCharges).map(([dist, amt]) => (
                <span key={dist} className="px-2 py-1 rounded bg-slate-100 text-[11px] font-mono text-[#081B33]">
                  {dist}: ৳{amt}
                </span>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Payment Methods */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <h2 className="text-sm font-bold text-[#081B33]">Payment Methods</h2>
        <div className="space-y-3">
          {(['bkash', 'nagad', 'rocket', 'upay'] as const).map((key) => {
            const cfg = form.paymentMethods[key] || { enabled: true, number: '', accountType: 'Personal' as const };
            return (
              <div key={key} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center p-3 rounded-lg bg-slate-50 border border-slate-200">
                <label className="sm:col-span-3 inline-flex items-center gap-2 text-xs font-semibold uppercase text-[#081B33] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cfg.enabled}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        paymentMethods: { ...form.paymentMethods, [key]: { ...cfg, enabled: e.target.checked } },
                      })
                    }
                  />
                  <span>{key}</span>
                </label>
                <input
                  type="text"
                  value={cfg.number}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      paymentMethods: { ...form.paymentMethods, [key]: { ...cfg, number: e.target.value } },
                    })
                  }
                  placeholder="Account number"
                  className="sm:col-span-5 px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                />
                <select
                  value={cfg.accountType}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      paymentMethods: { ...form.paymentMethods, [key]: { ...cfg, accountType: e.target.value as 'Personal' | 'Merchant' | 'Agent' } },
                    })
                  }
                  className="sm:col-span-4 px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Merchant">Merchant</option>
                  <option value="Personal">Personal</option>
                  <option value="Agent">Agent</option>
                </select>
              </div>
            );
          })}

          <div className="flex flex-wrap items-center gap-6 pt-1 text-xs font-semibold text-[#081B33]">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.paymentMethods.cod.enabled}
                onChange={(e) =>
                  setForm({
                    ...form,
                    paymentMethods: {
                      ...form.paymentMethods,
                      cod: { ...form.paymentMethods.cod, enabled: e.target.checked },
                    },
                  })
                }
              />
              <span>Enable Cash on Delivery (COD)</span>
            </label>
            <div className="inline-flex items-center gap-2">
              <label htmlFor="cod-extra-fee" className="text-xs font-medium text-slate-700">COD Extra Fee (৳)</label>
              <input
                id="cod-extra-fee"
                type="number"
                min={0}
                value={form.paymentMethods.cod.fee ?? 5}
                onChange={(e) =>
                  setForm({
                    ...form,
                    paymentMethods: {
                      ...form.paymentMethods,
                      cod: { ...form.paymentMethods.cod, fee: Math.max(0, Number(e.target.value) || 0) },
                    },
                  })
                }
                className="w-20 px-2.5 py-1 text-xs font-mono border border-slate-300 rounded-lg bg-white"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Support, Analytics & Media */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <h2 className="text-sm font-bold text-[#081B33]">Chat Support, Analytics &amp; Media</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">WhatsApp Number (8801...)</label>
            <input type="text" value={form.whatsappNumber || ''} onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })} placeholder="8801700000000" className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg" />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">Messenger Page Username</label>
            <input type="text" value={form.messengerUsername || ''} onChange={(e) => setForm({ ...form, messengerUsername: e.target.value })} placeholder="rodrowstorebd" className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">Google Analytics 4 ID</label>
            <input type="text" value={form.gaMeasurementId || ''} onChange={(e) => setForm({ ...form, gaMeasurementId: e.target.value })} placeholder="G-XXXXXXXXXX" className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg" />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">Meta Pixel ID</label>
            <input type="text" value={form.metaPixelId || ''} onChange={(e) => setForm({ ...form, metaPixelId: e.target.value })} placeholder="123456789012345" className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg" />
          </div>
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-700">Promo Strip Text</label>
          <div className="flex items-center gap-3">
            <input type="text" value={form.promoBannerText} onChange={(e) => setForm({ ...form, promoBannerText: e.target.value })} className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg" />
            <label className="inline-flex items-center gap-1.5 text-xs shrink-0 cursor-pointer">
              <input type="checkbox" checked={form.promoBannerActive} onChange={(e) => setForm({ ...form, promoBannerActive: e.target.checked })} />
              <span>Show Strip</span>
            </label>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">
              Cloudflare R2 Public Base URL Override (Products &amp; Banners)
            </label>
            <input
              type="url"
              value={form.cloudflareCdnBase || ''}
              onChange={(e) => setForm({ ...form, cloudflareCdnBase: e.target.value })}
              placeholder={envR2Url || 'https://pub-xxxx.r2.dev'}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
            />
            <p className="text-[11px] text-slate-500">
              Resolves relative image keys/paths. Leave blank to use <code className="font-mono">VITE_CLOUDFLARE_R2_PUBLIC_URL</code>.
            </p>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">
              Cloudflare R2 Upload Worker URL Override (Products &amp; Banners)
            </label>
            <input
              type="url"
              value={form.r2UploadWorkerUrl || ''}
              onChange={(e) => setForm({ ...form, r2UploadWorkerUrl: e.target.value })}
              placeholder={envR2WorkerUrl || 'https://rodrow-r2-worker.your-subdomain.workers.dev'}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
            />
            <p className="text-[11px] text-slate-500">
              Calls <code className="font-mono">/upload</code> and <code className="font-mono">/delete</code> in Admin. Leave blank to use <code className="font-mono">VITE_R2_UPLOAD_WORKER_URL</code>.
            </p>
          </div>

          <div className="sm:col-span-2 space-y-1.5 rounded-lg bg-slate-50 border border-slate-200 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#081B33]">Customer Review Photos (ImgBB)</span>
              <span className={`text-[11px] font-semibold ${hasImgbbEnvKey ? 'text-emerald-700' : 'text-amber-700'}`}>
                {hasImgbbEnvKey ? 'VITE_IMGBB_API_KEY active' : 'Using compressed WebP fallback'}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Set <code className="font-mono">VITE_IMGBB_API_KEY</code> in your environment so verified buyer review photos upload directly to ImgBB (no Worker needed).
            </p>
          </div>

          <div className="sm:col-span-2 rounded-lg bg-slate-50 border border-slate-200 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-[#081B33]">Brevo Transactional Emails (Optional)</p>
                <p className="text-[11px] text-slate-500">
                  Order receipts, password reset notices, and email change alerts. Skipped silently if not configured.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#081B33] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.brevoEnabled ?? true}
                  onChange={(e) => setForm({ ...form, brevoEnabled: e.target.checked })}
                />
                <span>Enable Emails</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">Sender Email Override</label>
                <input
                  type="email"
                  value={form.brevoSenderEmail || ''}
                  onChange={(e) => setForm({ ...form, brevoSenderEmail: e.target.value })}
                  placeholder={serverEmailStatus?.senderEmailMasked || 'orders@yourdomain.com'}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">Sender Display Name</label>
                <input
                  type="text"
                  value={form.brevoSenderName || ''}
                  onChange={(e) => setForm({ ...form, brevoSenderName: e.target.value })}
                  placeholder={serverEmailStatus?.senderName || 'RODROW'}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-slate-500">
                  Delivery mode: <strong className="text-[#081B33]">Server-side only</strong> ·{' '}
                  <code className="font-mono">BREVO_API_KEY</code> (
                  {!serverEmailStatus ? (
                    <span className="text-slate-500">Checking...</span>
                  ) : !serverEmailStatus.apiReachable ? (
                    <span className="text-rose-700 font-semibold">
                      Backend /api unreachable (static host or server offline)
                    </span>
                  ) : brevoKeyFormat === 'v3_api' ? (
                    <span className="text-emerald-700 font-semibold">Configured · v3 API key</span>
                  ) : brevoKeyFormat === 'smtp_key' ? (
                    <span className="text-rose-700 font-semibold">
                      Invalid: SMTP key (xsmtpsib-...) detected — needs xkeysib-...
                    </span>
                  ) : brevoKeyFormat === 'masked' ? (
                    <span className="text-rose-700 font-semibold">Invalid: masked key detected</span>
                  ) : brevoKeyFormat === 'unrecognized' ? (
                    <span className="text-amber-700 font-semibold">
                      Configured (verify format — v3 keys start with xkeysib-)
                    </span>
                  ) : (
                    <span className="text-rose-700 font-semibold">Not set in this server&apos;s env vars</span>
                  )}
                  )
                </p>
                <Link
                  to="/admin/emails"
                  className="text-[11px] font-semibold text-[#FF5500] hover:underline"
                >
                  Open Email Composer &amp; All 13 Template Tester →
                </Link>
              </div>

              {(brevoKeyFormat === 'smtp_key' ||
                brevoKeyFormat === 'masked' ||
                brevoKeyFormat === 'unrecognized' ||
                (testFeedback?.kind === 'error' && /401|key not found|smtp key|ip address|authorised/i.test(testFeedback.message))) && (
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-950 space-y-1 leading-relaxed">
                  <p className="font-semibold">How to fix Brevo HTTP 401 (Key or IP rejected):</p>
                  <ol className="list-decimal pl-4 space-y-0.5">
                    <li>
                      Generate a fresh API v3 key starting with <code className="font-mono font-semibold">xkeysib-</code> under{' '}
                      <strong>Brevo → SMTP &amp; API → API Keys</strong> (never an <code className="font-mono">xsmtpsib-</code> SMTP key).
                    </li>
                    <li>
                      Set <code className="font-mono">BREVO_API_KEY</code> and <code className="font-mono">BREVO_SENDER_EMAIL</code> in your server environment (never exposed to browsers).
                    </li>
                    <li>
                      Under <strong>Brevo → Security → Authorised IPs</strong>, disable strict IP restriction or allowlist your server&apos;s outbound IP.
                    </li>
                  </ol>
                </div>
              )}

              <div className="p-2.5 rounded-lg bg-white border border-slate-200 text-[11px] text-slate-600 leading-relaxed">
                <strong className="text-[#081B33]">Firebase Auth verification &amp; reset emails:</strong>{' '}
                To send Firebase&apos;s signed verification, password-reset, and email-change links through Brevo, configure Custom SMTP in{' '}
                <strong>Firebase Console → Authentication → Templates → SMTP Settings</strong> with host{' '}
                <code className="font-mono text-[#081B33]">smtp-relay.brevo.com</code>, port{' '}
                <code className="font-mono text-[#081B33]">587</code>, and your Brevo SMTP login &amp; key.
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <div className="relative flex-1 min-w-[200px]">
                  <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={testEmailTo}
                    onChange={(e) => setTestEmailTo(e.target.value)}
                    placeholder={user?.email || 'admin@rodrow.com'}
                    aria-label="Test email recipient"
                    className="w-full h-9 pl-8 pr-3 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <button
                  type="button"
                  disabled={checkingLive}
                  onClick={() => void handleCheckLiveConnection()}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 bg-white text-[#081B33] text-xs font-semibold hover:bg-slate-100 disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingLive ? 'animate-spin' : ''}`} />
                  <span>{checkingLive ? 'Checking...' : 'Check Live Status'}</span>
                </button>
                <button
                  type="button"
                  disabled={sendingTest}
                  onClick={() => void handleSendTestEmail()}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-[#081B33] text-white text-xs font-semibold hover:bg-[#0f2c52] disabled:opacity-60 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{sendingTest ? 'Sending...' : 'Send Test Email'}</span>
                </button>
              </div>

              {liveCheck && (
                <div
                  role="status"
                  className={`p-3 rounded-lg text-[11px] border space-y-1.5 ${
                    liveCheck.ok
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-amber-50 border-amber-200 text-amber-950'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                    <span>
                      {liveCheck.ok ? 'Brevo Live Connection OK' : `Brevo Diagnostic Issue (${liveCheck.code})`}
                      {liveCheck.httpStatus ? ` · HTTP ${liveCheck.httpStatus}` : ''}
                    </span>
                    {typeof liveCheck.creditsRemaining === 'number' && (
                      <span className="font-mono">Credits left: {liveCheck.creditsRemaining}</span>
                    )}
                  </div>
                  <p>{liveCheck.message}</p>
                  <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-[10.5px] opacity-90 font-mono">
                    {liveCheck.outboundIp && <span>Server IPv4: {liveCheck.outboundIp}</span>}
                    {liveCheck.activeSenderMasked && (
                      <span>
                        Sender: {liveCheck.activeSenderMasked} ({liveCheck.activeSenderSource === 'settings_override' ? 'Settings Override' : 'Env'})
                      </span>
                    )}
                    {liveCheck.senderVerified !== null && (
                      <span>
                        Sender verified: {liveCheck.senderVerified && liveCheck.senderActive ? 'Yes' : 'No'}
                      </span>
                    )}
                  </div>
                  {liveCheck.verifiedSenders && liveCheck.verifiedSenders.length > 0 && liveCheck.senderVerified === false && (
                    <p className="text-[10.5px]">
                      Active senders in Brevo:{' '}
                      <span className="font-mono font-semibold">
                        {liveCheck.verifiedSenders.filter((s) => s.active).map((s) => s.email).join(', ') || 'None active'}
                      </span>
                    </p>
                  )}
                </div>
              )}

              {testFeedback && (
                <div
                  role="status"
                  className={`p-2.5 rounded-lg text-xs border ${
                    testFeedback.kind === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  {testFeedback.message}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </form>
  );
}
