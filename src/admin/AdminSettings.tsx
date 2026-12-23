import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Mail, RefreshCw, Send, ShieldCheck, Truck } from 'lucide-react';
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
import {
  createPathaoStore,
  fetchPathaoAreas,
  fetchPathaoCities,
  fetchPathaoStatus,
  fetchPathaoZones,
  type PathaoServerStatus,
} from '../lib/pathaoClient';
import type { PathaoArea, PathaoCity, PathaoZone } from '../lib/pathao';
import { db } from '../lib/firebase';
import { DEFAULT_SETTINGS } from '../lib/seedData';
import { BD_DISTRICTS } from '../lib/format';
import { encodePromoBanner, parsePromoBanner } from '../lib/promoBanner';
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
  const [pathaoStatus, setPathaoStatus] = useState<PathaoServerStatus | null>(null);
  const [checkingPathao, setCheckingPathao] = useState(false);

  // Create New Pathao Pickup Store UI state (never holds API keys/secrets)
  const [showCreatePathaoStore, setShowCreatePathaoStore] = useState(false);
  const [storeCities, setStoreCities] = useState<PathaoCity[]>([]);
  const [storeZones, setStoreZones] = useState<PathaoZone[]>([]);
  const [storeAreas, setStoreAreas] = useState<PathaoArea[]>([]);
  const [newStoreName, setNewStoreName] = useState('RODROW Main Hub');
  const [newStoreContactName, setNewStoreContactName] = useState('');
  const [newStoreContactNumber, setNewStoreContactNumber] = useState('');
  const [newStoreSecondaryContact, setNewStoreSecondaryContact] = useState('');
  const [newStoreAddress, setNewStoreAddress] = useState('');
  const [newStoreCityId, setNewStoreCityId] = useState(0);
  const [newStoreZoneId, setNewStoreZoneId] = useState(0);
  const [newStoreAreaId, setNewStoreAreaId] = useState(0);
  const [creatingPathaoStore, setCreatingPathaoStore] = useState(false);
  const [createStoreFeedback, setCreateStoreFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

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

  useEffect(() => {
    if (!user?.uid) return;
    let active = true;
    void fetchPathaoStatus(false).then((st) => {
      if (active) setPathaoStatus(st);
    });
    return () => {
      active = false;
    };
  }, [user?.uid]);

  // Load Pathao Cities when Admin opens the Create Pickup Store panel
  useEffect(() => {
    if (!showCreatePathaoStore || !pathaoStatus?.configured) return;
    if (storeCities.length > 0) return;
    let active = true;
    void fetchPathaoCities().then((res) => {
      if (!active) return;
      if (res.cities.length > 0) {
        setStoreCities(res.cities);
        setNewStoreCityId(res.cities[0].city_id);
      }
    });
    return () => {
      active = false;
    };
  }, [showCreatePathaoStore, pathaoStatus?.configured, storeCities.length]);

  // Cascade Zones for Create Store
  useEffect(() => {
    if (!showCreatePathaoStore || !newStoreCityId) {
      setStoreZones([]);
      setNewStoreZoneId(0);
      setStoreAreas([]);
      setNewStoreAreaId(0);
      return;
    }
    let active = true;
    void fetchPathaoZones(newStoreCityId).then((res) => {
      if (!active) return;
      setStoreZones(res.zones);
      setNewStoreZoneId(res.zones[0]?.zone_id || 0);
    });
    return () => {
      active = false;
    };
  }, [showCreatePathaoStore, newStoreCityId]);

  // Cascade Areas for Create Store
  useEffect(() => {
    if (!showCreatePathaoStore || !newStoreZoneId) {
      setStoreAreas([]);
      setNewStoreAreaId(0);
      return;
    }
    let active = true;
    void fetchPathaoAreas(newStoreZoneId).then((res) => {
      if (!active) return;
      setStoreAreas(res.areas);
      setNewStoreAreaId(res.areas[0]?.area_id || 0);
    });
    return () => {
      active = false;
    };
  }, [showCreatePathaoStore, newStoreZoneId]);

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

  const handleCheckPathaoConnection = async () => {
    setCheckingPathao(true);
    try {
      const result = await fetchPathaoStatus(true);
      setPathaoStatus(result);
    } finally {
      setCheckingPathao(false);
    }
  };

  const handleCreatePathaoStore = async () => {
    setCreateStoreFeedback(null);
    if (!pathaoStatus?.configured) {
      setCreateStoreFeedback({
        kind: 'err',
        text: 'Configure Pathao server env vars first before registering a pickup store.',
      });
      return;
    }
    setCreatingPathaoStore(true);
    try {
      const res = await createPathaoStore({
        name: newStoreName,
        contactName: newStoreContactName,
        contactNumber: newStoreContactNumber,
        secondaryContact: newStoreSecondaryContact || undefined,
        address: newStoreAddress,
        cityId: newStoreCityId,
        zoneId: newStoreZoneId,
        areaId: newStoreAreaId,
      });
      if (!res.created) {
        setCreateStoreFeedback({ kind: 'err', text: res.error || 'Failed to create Pathao pickup store.' });
        return;
      }
      setCreateStoreFeedback({
        kind: 'ok',
        text: res.message || 'Pickup store submitted to Pathao! Refreshing store list...',
      });
      setNewStoreAddress('');
      const refreshed = await fetchPathaoStatus(true);
      setPathaoStatus(refreshed);
    } finally {
      setCreatingPathaoStore(false);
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
        message:
          serverEmailStatus?.httpStatus && serverEmailStatus.httpStatus >= 500
            ? `Backend /api returned HTTP ${serverEmailStatus.httpStatus}${serverEmailStatus.serverError ? `: ${serverEmailStatus.serverError}` : '. Check Vercel Function Logs and redeploy.'}`
            : 'Backend /api server is unreachable on this published site. Deploy with the Node server (npm run build && npm start).',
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
          <label className="block text-xs font-medium text-slate-700">Promo / Alert Strip Text</label>
          <div className="flex items-center gap-3">
            <input
              type="text"
              value={parsePromoBanner(form.promoBannerText).text}
              onChange={(e) => {
                const currentMode = parsePromoBanner(form.promoBannerText).mode;
                setForm({ ...form, promoBannerText: encodePromoBanner(e.target.value, currentMode) });
              }}
              className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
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
                      {serverEmailStatus.httpStatus && serverEmailStatus.httpStatus >= 500
                        ? `Server error HTTP ${serverEmailStatus.httpStatus}${serverEmailStatus.serverError ? `: ${serverEmailStatus.serverError}` : ''}`
                        : 'Backend /api unreachable (static host or server offline)'}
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

          {/* Pathao Courier API (Server-side secrets only, Manual Order Review Mode) */}
          <div className="sm:col-span-2 rounded-lg bg-slate-50 border border-slate-200 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-[#FF5500]" />
                <div>
                  <p className="text-xs font-semibold text-[#081B33]">
                    Pathao Courier Merchant API v1 ({pathaoStatus?.mode === 'sandbox' ? 'Sandbox' : 'Production'})
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Book parcels directly inside <Link to="/admin/orders" className="text-[#FF5500] underline">Admin Orders</Link> after manual verification.
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[10.5px] font-semibold text-emerald-800">
                <ShieldCheck className="w-3 h-3" />
                <span>Auto-Booking on Checkout: OFF</span>
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px] font-mono">
              {[
                ['PATHAO_CLIENT_ID', pathaoStatus?.envFlags.hasClientId],
                ['PATHAO_CLIENT_SECRET', pathaoStatus?.envFlags.hasClientSecret],
                ['PATHAO_USERNAME', pathaoStatus?.envFlags.hasUsername],
                ['PATHAO_PASSWORD', pathaoStatus?.envFlags.hasPassword],
                ['PATHAO_STORE_ID', pathaoStatus?.envFlags.hasStoreId],
              ].map(([label, ok]) => (
                <div
                  key={String(label)}
                  className={`px-2 py-1.5 rounded border ${
                    ok ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900' : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  <p className="truncate font-semibold">{label}</p>
                  <p className="text-[10px]">{ok ? 'Configured' : 'Missing'}</p>
                </div>
              ))}
            </div>

            <div className="p-2.5 rounded-lg bg-white border border-slate-200 text-[11px] text-slate-600 leading-relaxed">
              <strong className="text-[#081B33]">Server environment secrets:</strong>{' '}
              Add <code className="font-mono text-[#081B33]">PATHAO_BASE_URL</code> (
              <code className="font-mono">https://api-hermes.pathao.com</code> or{' '}
              <code className="font-mono">https://courier-api-sandbox.pathao.com</code>),{' '}
              <code className="font-mono text-[#081B33]">PATHAO_CLIENT_ID</code>,{' '}
              <code className="font-mono text-[#081B33]">PATHAO_CLIENT_SECRET</code>,{' '}
              <code className="font-mono text-[#081B33]">PATHAO_USERNAME</code>,{' '}
              <code className="font-mono text-[#081B33]">PATHAO_PASSWORD</code>, and{' '}
              <code className="font-mono text-[#081B33]">PATHAO_STORE_ID</code> to your server environment variables. Customer checkouts stay <strong className="text-[#081B33]">Pending</strong> until you inspect &amp; book manually.
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={checkingPathao}
                  onClick={() => void handleCheckPathaoConnection()}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 bg-white text-[#081B33] text-xs font-semibold hover:bg-slate-100 disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingPathao ? 'animate-spin' : ''}`} />
                  <span>{checkingPathao ? 'Checking Pathao...' : 'Check Pathao Connection'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowCreatePathaoStore((prev) => !prev);
                    setCreateStoreFeedback(null);
                  }}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-orange-200 bg-orange-50 text-[#C2410C] text-xs font-semibold hover:bg-orange-100 cursor-pointer"
                >
                  <Truck className="w-3.5 h-3.5" />
                  <span>{showCreatePathaoStore ? 'Close New Store Form' : 'Create New Pickup Store'}</span>
                </button>
              </div>
              <Link
                to="/admin/orders"
                className="text-[11px] font-semibold text-[#FF5500] hover:underline"
              >
                Review Orders &amp; Book Parcels →
              </Link>
            </div>

            {showCreatePathaoStore && (
              <div className="p-3.5 rounded-lg bg-white border border-orange-200 space-y-3">
                <div>
                  <p className="text-xs font-bold text-[#081B33]">Register New Pathao Pickup Store</p>
                  <p className="text-[11px] text-slate-500">
                    Submits a pickup hub directly to Pathao Merchant API (Store address must be 15–120 characters).
                  </p>
                </div>

                {!pathaoStatus?.configured ? (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                    Add Pathao server environment secrets first, then click <strong>Check Pathao Connection</strong> to load City/Zone/Area lists.
                  </p>
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label className="block text-[11px] font-medium text-slate-700">Store / Hub Name *</label>
                        <input
                          type="text"
                          value={newStoreName}
                          onChange={(e) => setNewStoreName(e.target.value)}
                          placeholder="RODROW Main Hub"
                          className="w-full h-8 px-2.5 text-xs border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[11px] font-medium text-slate-700">Contact Person *</label>
                        <input
                          type="text"
                          value={newStoreContactName}
                          onChange={(e) => setNewStoreContactName(e.target.value)}
                          placeholder="Warehouse Manager Name"
                          className="w-full h-8 px-2.5 text-xs border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[11px] font-medium text-slate-700">Contact Mobile (BD) *</label>
                        <input
                          type="tel"
                          value={newStoreContactNumber}
                          onChange={(e) => setNewStoreContactNumber(e.target.value)}
                          placeholder="017XXXXXXXX"
                          className="w-full h-8 px-2.5 text-xs font-mono border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[11px] font-medium text-slate-700">Secondary Mobile (Optional)</label>
                        <input
                          type="tel"
                          value={newStoreSecondaryContact}
                          onChange={(e) => setNewStoreSecondaryContact(e.target.value)}
                          placeholder="018XXXXXXXX"
                          className="w-full h-8 px-2.5 text-xs font-mono border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] font-medium text-slate-700">Full Pickup Address (15–120 chars) *</label>
                      <input
                        type="text"
                        value={newStoreAddress}
                        onChange={(e) => setNewStoreAddress(e.target.value)}
                        placeholder="House 14, Road 11, Block F, Banani, Dhaka 1213"
                        className="w-full h-8 px-2.5 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div className="space-y-1">
                        <label className="block text-[11px] font-medium text-slate-700">City *</label>
                        <select
                          value={newStoreCityId || ''}
                          onChange={(e) => setNewStoreCityId(Number(e.target.value) || 0)}
                          className="w-full h-8 px-2 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          {storeCities.map((c) => (
                            <option key={c.city_id} value={c.city_id}>{c.city_name}</option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[11px] font-medium text-slate-700">Zone *</label>
                        <select
                          value={newStoreZoneId || ''}
                          disabled={!newStoreCityId || storeZones.length === 0}
                          onChange={(e) => setNewStoreZoneId(Number(e.target.value) || 0)}
                          className="w-full h-8 px-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-50"
                        >
                          {storeZones.map((z) => (
                            <option key={z.zone_id} value={z.zone_id}>{z.zone_name}</option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[11px] font-medium text-slate-700">Area *</label>
                        <select
                          value={newStoreAreaId || ''}
                          disabled={!newStoreZoneId || storeAreas.length === 0}
                          onChange={(e) => setNewStoreAreaId(Number(e.target.value) || 0)}
                          className="w-full h-8 px-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-50"
                        >
                          {storeAreas.map((a) => (
                            <option key={a.area_id} value={a.area_id}>{a.area_name}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {createStoreFeedback && (
                      <div
                        role="status"
                        className={`p-2 rounded-lg text-[11px] border ${
                          createStoreFeedback.kind === 'ok'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : 'bg-rose-50 border-rose-200 text-rose-900'
                        }`}
                      >
                        {createStoreFeedback.text}
                      </div>
                    )}

                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={creatingPathaoStore}
                        onClick={() => void handleCreatePathaoStore()}
                        className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg bg-[#FF5500] text-white text-xs font-semibold hover:bg-[#E04800] disabled:opacity-50 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{creatingPathaoStore ? 'Submitting...' : 'Create Pathao Store'}</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {pathaoStatus?.error && !pathaoStatus?.live && (
              <div role="alert" className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-800">
                {pathaoStatus.error}
              </div>
            )}

            {pathaoStatus?.live && (
              <div
                role="status"
                className={`p-3 rounded-lg text-[11px] border space-y-1.5 ${
                  pathaoStatus.live.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                <p className="font-semibold">{pathaoStatus.live.message}</p>
                {pathaoStatus.live.stores && pathaoStatus.live.stores.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {pathaoStatus.live.stores.map((st) => (
                      <span
                        key={st.store_id}
                        className="px-2 py-0.5 rounded bg-white border border-emerald-200 font-mono text-[10.5px]"
                      >
                        #{st.store_id} · {st.store_name}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </section>
    </form>
  );
}
