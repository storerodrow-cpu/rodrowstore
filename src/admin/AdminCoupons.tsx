import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Edit2,
  Megaphone,
  Plus,
  Power,
  Sparkles,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../hooks/useAuth';
import { useStoreSettings } from '../hooks/useSettings';
import { formatBDT } from '../lib/format';
import {
  buildCleanSettingsWritePayload,
  composeOfferBannerText,
  encodePromoBanner,
  parsePromoBanner,
  type PromoBannerMode,
} from '../lib/promoBanner';
import { INITIAL_COUPONS } from '../lib/seedData';
import { useToastStore } from '../store/toastStore';
import type { Coupon } from '../types/store';

export default function AdminCoupons() {
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const { data: settings } = useStoreSettings();
  const pushToast = useToastStore((s) => s.push);

  const { data: coupons = [], isLoading } = useQuery<Coupon[]>({
    queryKey: ['admin-coupons', isAdmin],
    enabled: isAdmin,
    queryFn: async () => {
      try {
        const snap = await getDocs(query(collection(db, 'coupons'), limit(50)));
        return snap.docs.map((d) => d.data() as Coupon);
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'coupons');
      }
    },
  });

  // Top Offer Alert & Free Delivery Threshold State
  const [bannerText, setBannerText] = useState('');
  const [bannerActive, setBannerActive] = useState(true);
  const [bannerMode, setBannerMode] = useState<PromoBannerMode>('banner');
  const [freeThreshold, setFreeThreshold] = useState('3500');
  const [savingBanner, setSavingBanner] = useState(false);

  useEffect(() => {
    if (!settings) return;
    const parsed = parsePromoBanner(settings.promoBannerText);
    setBannerText(parsed.text);
    setBannerMode(parsed.mode);
    setBannerActive(Boolean(settings.promoBannerActive));
    setFreeThreshold(String(settings.freeDeliveryThreshold ?? 3500));
  }, [settings]);

  // Coupon Create / Edit Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCoupon, setEditingCoupon] = useState<Coupon | null>(null);
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [type, setType] = useState<'percent' | 'fixed'>('percent');
  const [value, setValue] = useState('10');
  const [minOrder, setMinOrder] = useState('1000');
  const [maxUses, setMaxUses] = useState('500');
  const [expiresAt, setExpiresAt] = useState('2027-12-31');
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const openCreateModal = () => {
    setEditingCoupon(null);
    setCode('');
    setTitle('');
    setType('percent');
    setValue('10');
    setMinOrder('1000');
    setMaxUses('500');
    setExpiresAt('2027-12-31');
    setActive(true);
    setModalOpen(true);
  };

  const openEditModal = (coupon: Coupon) => {
    setEditingCoupon(coupon);
    setCode(coupon.code);
    setTitle(coupon.title || '');
    setType(coupon.type);
    setValue(String(coupon.value));
    setMinOrder(String(coupon.minOrder));
    setMaxUses(String(coupon.maxUses));
    setExpiresAt((coupon.expiresAt || '2027-12-31').slice(0, 10));
    setActive(coupon.active);
    setModalOpen(true);
  };

  const savePromoSettings = async (overrides?: {
    text?: string;
    active?: boolean;
    mode?: PromoBannerMode;
    threshold?: number;
  }) => {
    const nextText = overrides?.text !== undefined ? overrides.text : bannerText;
    const nextActive = overrides?.active !== undefined ? overrides.active : bannerActive;
    const nextMode = overrides?.mode !== undefined ? overrides.mode : bannerMode;
    const nextThreshold =
      overrides?.threshold !== undefined
        ? overrides.threshold
        : Math.max(0, Math.round(Number(freeThreshold) || 0));

    setSavingBanner(true);
    try {
      const encoded = encodePromoBanner(nextText, nextMode);
      const cleanPayload = buildCleanSettingsWritePayload(settings, {
        promoBannerText: encoded,
        promoBannerActive: nextActive,
        freeDeliveryThreshold: nextThreshold,
      });
      await setDoc(doc(db, 'settings', 'store'), {
        ...cleanPayload,
        updatedAt: serverTimestamp(),
      });
      await queryClient.invalidateQueries({ queryKey: ['store-settings'] });
      pushToast(
        nextActive
          ? nextMode === 'alert'
            ? 'Store Alert & offer updated!'
            : 'Top offer banner updated!'
          : 'Top offer banner turned off.',
        'success',
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/store');
    } finally {
      setSavingBanner(false);
    }
  };

  const handleApplyCouponToAlert = (coupon: Coupon) => {
    const thresholdNum = Math.max(0, Math.round(Number(freeThreshold) || 0));
    const composed = composeOfferBannerText({
      freeDeliveryThreshold: thresholdNum,
      coupon,
    });
    setBannerText(composed);
    setBannerActive(true);
    pushToast(`Loaded ${coupon.code} into the offer alert editor. Click Save Offer & Alert to publish.`, 'info');
  };

  const handleAutoComposeOffer = () => {
    const thresholdNum = Math.max(0, Math.round(Number(freeThreshold) || 0));
    const activeCoupon = coupons.find((c) => c.active) || null;
    const composed = composeOfferBannerText({
      freeDeliveryThreshold: thresholdNum,
      coupon: activeCoupon,
    });
    setBannerText(composed || 'Special offer active across RODROW store');
  };

  const handleLoadStarterCoupons = async () => {
    setSaving(true);
    try {
      const batch = writeBatch(db);
      for (const coupon of INITIAL_COUPONS) {
        batch.set(doc(db, 'coupons', coupon.code), {
          ...coupon,
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-coupons'] }),
        queryClient.invalidateQueries({ queryKey: ['public-coupons'] }),
      ]);
      pushToast('Loaded RODROW10 & DHAKA200 into Coupons.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'coupons');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCoupon = async (e: FormEvent) => {
    e.preventDefault();
    const cleanCode = (editingCoupon ? editingCoupon.code : code)
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '');
    if (cleanCode.length < 2) return;

    const cleanTitle = title.trim().slice(0, 120);
    const parsedVal = Math.max(1, Number(value) || 10);
    const parsedMin = Math.max(0, Number(minOrder) || 0);
    const parsedMaxUses = Math.max(1, Number(maxUses) || 100);
    const parsedExpires = new Date(`${expiresAt}T23:59:59.000Z`).toISOString();

    setSaving(true);
    try {
      if (editingCoupon) {
        await updateDoc(doc(db, 'coupons', cleanCode), {
          ...(cleanTitle ? { title: cleanTitle } : {}),
          type,
          value: parsedVal,
          minOrder: parsedMin,
          maxUses: parsedMaxUses,
          expiresAt: parsedExpires,
          active,
        });
        pushToast(`Updated coupon ${cleanCode}.`, 'success');
      } else {
        await setDoc(doc(db, 'coupons', cleanCode), {
          code: cleanCode,
          ...(cleanTitle ? { title: cleanTitle } : {}),
          type,
          value: parsedVal,
          minOrder: parsedMin,
          maxUses: parsedMaxUses,
          usedCount: 0,
          expiresAt: parsedExpires,
          active,
          createdAt: serverTimestamp(),
        });
        pushToast(`Created coupon ${cleanCode}.`, 'success');
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-coupons'] }),
        queryClient.invalidateQueries({ queryKey: ['public-coupons'] }),
      ]);
      setModalOpen(false);
      setEditingCoupon(null);
      setCode('');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `coupons/${cleanCode}`);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleCouponActive = async (coupon: Coupon) => {
    const nextActive = !coupon.active;
    try {
      await updateDoc(doc(db, 'coupons', coupon.code), { active: nextActive });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-coupons'] }),
        queryClient.invalidateQueries({ queryKey: ['public-coupons'] }),
      ]);
      pushToast(`Coupon ${coupon.code} is now ${nextActive ? 'Active' : 'Off'}.`, 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `coupons/${coupon.code}`);
    }
  };

  const handleDelete = async (couponCode: string) => {
    try {
      await deleteDoc(doc(db, 'coupons', couponCode));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-coupons'] }),
        queryClient.invalidateQueries({ queryKey: ['public-coupons'] }),
      ]);
      pushToast(`Deleted coupon ${couponCode}.`, 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `coupons/${couponCode}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#081B33]">Coupons, Offers &amp; Store Alert</h1>
          <p className="text-xs text-slate-500">
            Manage discount codes, free delivery offer threshold, and the top announcement/alert bar from one place.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#FF5500] text-white text-xs sm:text-sm font-semibold hover:bg-[#E04800] cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Create Coupon</span>
        </button>
      </div>

      {/* Section 1: Free Delivery Offer + Top Store Alert Controller */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-[#FF5500]" />
            <div>
              <h2 className="text-sm font-bold text-[#081B33]">Top Offer Banner &amp; Free Delivery Rule</h2>
              <p className="text-[11px] text-slate-500">
                Edit the announcement bar, turn it ON/OFF, or highlight it as an urgent Store Alert.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={savingBanner}
            onClick={() => {
              const next = !bannerActive;
              setBannerActive(next);
              void savePromoSettings({ active: next });
            }}
            className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
              bannerActive
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                : 'bg-slate-100 border-slate-200 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            <span>{bannerActive ? 'Banner ON' : 'Banner OFF'}</span>
          </button>
        </div>

        {/* Live Storefront Bar Preview */}
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Live Top Bar Preview</p>
          {bannerActive && bannerText.trim() ? (
            <div
              className={`${
                bannerMode === 'alert' ? 'bg-[#FF4500] text-white' : 'bg-[#0B0F17] text-white/95'
              } rounded-lg h-9 px-3.5 flex items-center justify-between gap-3 text-xs transition-colors`}
            >
              <span className="flex items-center gap-2 truncate font-medium">
                {bannerMode === 'alert' && <Megaphone className="w-3.5 h-3.5 shrink-0" />}
                <span className="truncate">{bannerText}</span>
              </span>
              <span className="text-[10px] opacity-75 shrink-0">
                {bannerMode === 'alert' ? 'Alert Mode' : 'Standard Bar'}
              </span>
            </div>
          ) : (
            <div className="rounded-lg h-9 px-3.5 flex items-center bg-slate-100 border border-dashed border-slate-300 text-xs text-slate-500">
              Top announcement bar is currently turned OFF (hidden from visitors).
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
          <div className="lg:col-span-3 space-y-1">
            <label className="block text-xs font-medium text-slate-700">
              <span className="inline-flex items-center gap-1">
                <Truck className="w-3.5 h-3.5 text-[#FF5500]" />
                <span>Free Delivery Min Order (৳)</span>
              </span>
            </label>
            <input
              type="number"
              min={0}
              value={freeThreshold}
              onChange={(e) => setFreeThreshold(e.target.value)}
              placeholder="3500 (0 = Off)"
              className="w-full h-9 px-3 text-xs font-mono border border-slate-300 rounded-lg bg-white"
            />
          </div>

          <div className="lg:col-span-3 space-y-1">
            <label className="block text-xs font-medium text-slate-700">Display Style</label>
            <div className="grid grid-cols-2 p-0.5 bg-slate-100 rounded-lg border border-slate-200 h-9">
              <button
                type="button"
                onClick={() => setBannerMode('banner')}
                className={`text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                  bannerMode === 'banner' ? 'bg-white text-[#081B33] shadow-xs' : 'text-slate-600'
                }`}
              >
                Promo Bar
              </button>
              <button
                type="button"
                onClick={() => setBannerMode('alert')}
                className={`text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                  bannerMode === 'alert' ? 'bg-[#FF4500] text-white shadow-xs' : 'text-slate-600'
                }`}
              >
                Store Alert
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-medium text-slate-700">Announcement / Alert Message</label>
              <button
                type="button"
                onClick={handleAutoComposeOffer}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#FF5500] hover:underline cursor-pointer"
              >
                <Sparkles className="w-3 h-3" />
                <span>Sync from Active Offer</span>
              </button>
            </div>
            <input
              type="text"
              maxLength={150}
              value={bannerText}
              onChange={(e) => setBannerText(e.target.value)}
              placeholder="Free delivery across Bangladesh on orders ৳3,500+ · Code RODROW10 for 10% off"
              className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-[11px] text-slate-500">
            Setting Free Delivery Min Order to <span className="font-mono font-semibold text-[#081B33]">0</span> disables automatic free delivery at checkout.
          </p>
          <button
            type="button"
            disabled={savingBanner}
            onClick={() => void savePromoSettings()}
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-[#081B33] text-white text-xs font-semibold hover:bg-[#102A4C] disabled:opacity-60 cursor-pointer"
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-[#FF5500]" />
            <span>{savingBanner ? 'Saving...' : 'Save Offer & Alert'}</span>
          </button>
        </div>
      </section>

      {/* Section 2: Coupons Table */}
      {!isLoading && coupons.length === 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="space-y-0.5">
            <p className="font-bold text-amber-900">Starter coupons (RODROW10 &amp; DHAKA200) are not saved in database yet</p>
            <p className="text-amber-800">
              Load them now so you can edit their percentages, minimum order, expiry, or turn them ON/OFF anytime.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleLoadStarterCoupons()}
            className="h-9 px-4 rounded-lg bg-[#081B33] text-white font-semibold hover:bg-[#102A4C] cursor-pointer shrink-0"
          >
            Load RODROW10 &amp; DHAKA200
          </button>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase">
                <th className="py-3 px-4">Code &amp; Title</th>
                <th className="py-3 px-4">Discount</th>
                <th className="py-3 px-4">Min Order</th>
                <th className="py-3 px-4">Usage</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Expires</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">Loading coupons...</td>
                </tr>
              ) : coupons.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">No coupons created yet. Click &ldquo;Load RODROW10 &amp; DHAKA200&rdquo; or &ldquo;Create Coupon&rdquo;.</td>
                </tr>
              ) : (
                coupons.map((c) => (
                  <tr key={c.code} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <p className="font-mono font-bold text-[#081B33]">{c.code}</p>
                      {c.title && <p className="text-[11px] text-slate-500">{c.title}</p>}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums font-semibold">
                      {c.type === 'percent' ? `${c.value}%` : formatBDT(c.value)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums">{formatBDT(c.minOrder)}</td>
                    <td className="py-3 px-4 font-mono tabular-nums">{c.usedCount} / {c.maxUses}</td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => void handleToggleCouponActive(c)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold border cursor-pointer transition-colors ${
                          c.active
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                            : 'bg-slate-100 border-slate-200 text-slate-500 hover:bg-slate-200'
                        }`}
                      >
                        <Power className="w-3 h-3" />
                        <span>{c.active ? 'Active' : 'Off'}</span>
                      </button>
                    </td>
                    <td className="py-3 px-4 text-xs font-mono text-slate-500">{c.expiresAt.slice(0, 10)}</td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleApplyCouponToAlert(c)}
                          title="Use this coupon in Top Alert Bar"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 text-[11px] font-semibold text-[#081B33] hover:border-[#FF5500] hover:text-[#FF5500] cursor-pointer"
                        >
                          <Megaphone className="w-3 h-3" />
                          <span className="hidden sm:inline">Alert</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(c)}
                          aria-label={`Edit ${c.code}`}
                          className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100 hover:text-[#081B33] cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(c.code)}
                          aria-label={`Delete ${c.code}`}
                          className="p-1.5 rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Coupon Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" role="dialog" aria-modal="true">
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-[#081B33]">
                {editingCoupon ? `Edit Coupon — ${editingCoupon.code}` : 'New Coupon'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} aria-label="Close modal" className="p-1 text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveCoupon} className="space-y-3">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">Coupon Code *</label>
                <input
                  type="text"
                  required
                  disabled={Boolean(editingCoupon)}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="EID2026"
                  className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg disabled:bg-slate-100 disabled:text-slate-500"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">Offer Label / Title</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="10% Off Sitewide"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Type</label>
                  <select value={type} onChange={(e) => setType(e.target.value as 'percent' | 'fixed')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                    <option value="percent">Percent (%)</option>
                    <option value="fixed">Fixed (৳)</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Value *</label>
                  <input type="number" min={1} required value={value} onChange={(e) => setValue(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Min Order (৳)</label>
                  <input type="number" min={0} value={minOrder} onChange={(e) => setMinOrder(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Max Uses</label>
                  <input type="number" min={1} value={maxUses} onChange={(e) => setMaxUses(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 items-center">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Expiry Date</label>
                  <input type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                </div>
                <label className="inline-flex items-center gap-2 text-xs pt-5 cursor-pointer">
                  <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
                  <span>Active (Usable at checkout)</span>
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs cursor-pointer">Cancel</button>
                <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-[#FF5500] text-white text-xs font-semibold cursor-pointer">
                  {saving ? 'Saving...' : editingCoupon ? 'Update Coupon' : 'Save Coupon'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
