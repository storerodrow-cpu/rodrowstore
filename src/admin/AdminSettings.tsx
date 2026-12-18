import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { useStoreSettings } from '../hooks/useSettings';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { DEFAULT_SETTINGS } from '../lib/seedData';
import { BD_DISTRICTS } from '../lib/format';
import type { StoreSettings } from '../types/store';

export default function AdminSettings() {
  const queryClient = useQueryClient();
  const { data: settings } = useStoreSettings();
  const [form, setForm] = useState<StoreSettings>(DEFAULT_SETTINGS);
  const [overrideDistrict, setOverrideDistrict] = useState('Chattogram');
  const [overrideCharge, setOverrideCharge] = useState('110');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (settings) setForm(settings);
  }, [settings]);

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
    try {
      await setDoc(doc(db, 'settings', 'store'), {
        ...form,
        dhakaDeliveryCharge: Number(form.dhakaDeliveryCharge) || 0,
        outsideDhakaDeliveryCharge: Number(form.outsideDhakaDeliveryCharge) || 0,
        freeDeliveryThreshold: Number(form.freeDeliveryThreshold) || 0,
        updatedAt: serverTimestamp(),
      });
      await queryClient.invalidateQueries({ queryKey: ['store-settings'] });
      setSaved(true);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/store');
    } finally {
      setSaving(false);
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
          <CheckCircle2 className="w-4 h-4" />
          <span>Settings updated and published to storefront.</span>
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
            <label className="block text-xs font-medium text-slate-700">Cloudflare R2 Public CDN Base URL (Optional)</label>
            <input type="url" value={form.cloudflareCdnBase || ''} onChange={(e) => setForm({ ...form, cloudflareCdnBase: e.target.value })} placeholder="https://cdn.yourdomain.com" className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg" />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">Cloudflare R2 Upload Worker URL (Optional)</label>
            <input type="url" value={form.cloudflareUploadEndpoint || ''} onChange={(e) => setForm({ ...form, cloudflareUploadEndpoint: e.target.value })} placeholder="https://upload.rodrow.workers.dev/upload" className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg" />
          </div>
          <div className="sm:col-span-2 space-y-1">
            <label className="block text-xs font-medium text-slate-700">Brevo Transactional Email Worker URL (Optional — <code className="font-mono">/send-email</code>)</label>
            <input
              type="url"
              value={form.brevoEmailWorkerUrl || ''}
              onChange={(e) => setForm({ ...form, brevoEmailWorkerUrl: e.target.value })}
              placeholder="https://rodrow-email-worker.your-subdomain.workers.dev/send-email"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
            />
            <p className="text-[11px] text-slate-500">
              Used for non-blocking order confirmation, password reset notice, and email change security alerts via Brevo. Leave blank to skip without affecting checkout.
            </p>
          </div>
        </div>
      </section>
    </form>
  );
}
