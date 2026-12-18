import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Flame, Image as ImageIcon, Plus, Trash2, Upload, X } from 'lucide-react';
import { deleteDoc, doc, setDoc } from 'firebase/firestore';
import { useQueryClient } from '@tanstack/react-query';
import { useProducts } from '../hooks/useCatalog';
import { useStoreSettings } from '../hooks/useSettings';
import { useBanners, useFlashSales } from '../hooks/useStoreExtras';
import { db } from '../lib/firebase';
import { formatBDT } from '../lib/format';
import { deleteImageFromR2Worker, uploadImageToR2Worker } from '../lib/media';
import { useToastStore } from '../store/toastStore';
import type { BannerSlide } from '../types/store';

export default function AdminMarketing() {
  const queryClient = useQueryClient();
  const { data: products = [] } = useProducts(true);
  const { data: settings } = useStoreSettings();
  const { data: flashSales = [] } = useFlashSales();
  const { data: banners = [] } = useBanners();
  const pushToast = useToastStore((s) => s.push);

  // Flash sale state
  const [fsProductId, setFsProductId] = useState(products[0]?.id || 'prod-smartwatch');
  const [fsPrice, setFsPrice] = useState('1990');
  const [fsLimit, setFsLimit] = useState('30');
  const [fsEndsAt, setFsEndsAt] = useState('2027-01-31T23:59');

  // Banner state
  const [bTitle, setBTitle] = useState('');
  const [bSub, setBSub] = useState('');
  const [bImage, setBImage] = useState('');
  const [bImageKey, setBImageKey] = useState('');
  const [bLink, setBLink] = useState('/shop');
  const [bPlacement, setBPlacement] = useState<BannerSlide['placement']>('hero');
  const [uploadingBanner, setUploadingBanner] = useState(false);

  const handleSaveFlashSale = async (e: FormEvent) => {
    e.preventDefault();
    const id = `fs-${Date.now().toString(36)}`;
    await setDoc(doc(db, 'flashSales', id), {
      id,
      productId: fsProductId,
      salePrice: Math.max(1, Number(fsPrice) || 999),
      stockLimit: Math.max(1, Number(fsLimit) || 20),
      soldCount: 0,
      startsAt: new Date().toISOString(),
      endsAt: new Date(fsEndsAt).toISOString(),
      active: true,
    });
    await queryClient.invalidateQueries({ queryKey: ['flash-sales'] });
    pushToast('Flash sale campaign added!', 'success');
  };

  const handleDeleteFlashSale = async (id: string) => {
    await deleteDoc(doc(db, 'flashSales', id));
    await queryClient.invalidateQueries({ queryKey: ['flash-sales'] });
    pushToast('Flash sale removed', 'info');
  };

  const handleSaveBanner = async (e: FormEvent) => {
    e.preventDefault();
    if (!bTitle.trim() || !bImage.trim()) return;
    const id = `bn-${Date.now().toString(36)}`;
    await setDoc(doc(db, 'banners', id), {
      id,
      title: bTitle.trim(),
      subtitle: bSub.trim(),
      image: bImage.trim(),
      ...(bImageKey.trim() ? { imageKey: bImageKey.trim() } : {}),
      link: bLink.trim() || '/shop',
      placement: bPlacement,
      active: true,
      sortOrder: banners.length + 1,
    });
    setBTitle('');
    setBSub('');
    setBImage('');
    setBImageKey('');
    await queryClient.invalidateQueries({ queryKey: ['banners'] });
    pushToast('Banner published!', 'success');
  };

  const handleBannerUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingBanner(true);
    try {
      const uploaded = await uploadImageToR2Worker(file, {
        workerUrl: settings?.r2UploadWorkerUrl,
        cdnBase: settings?.cloudflareCdnBase,
        folder: 'banners',
        maxWidth: 1400,
        quality: 0.85,
      });
      setBImage(uploaded.imageUrl);
      setBImageKey(uploaded.imageKey || '');
      pushToast(
        uploaded.source === 'r2'
          ? `Banner uploaded to R2 (${uploaded.imageKey})`
          : 'Banner compressed locally. Set R2 Upload Worker URL for direct R2 hosting.',
        'success',
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Banner upload failed.', 'error');
    } finally {
      setUploadingBanner(false);
    }
  };

  const handleClearBannerImage = async () => {
    if (bImageKey) {
      const res = await deleteImageFromR2Worker(bImageKey, {
        workerUrl: settings?.r2UploadWorkerUrl,
      });
      if (res.deleted) {
        pushToast(`Deleted ${bImageKey} from R2`, 'info');
      } else if (res.error) {
        pushToast(res.error, 'error');
      }
    }
    setBImage('');
    setBImageKey('');
  };

  const handleDeleteBanner = async (banner: BannerSlide) => {
    await deleteDoc(doc(db, 'banners', banner.id));
    if (banner.imageKey) {
      await deleteImageFromR2Worker(banner.imageKey, {
        workerUrl: settings?.r2UploadWorkerUrl,
      });
    }
    await queryClient.invalidateQueries({ queryKey: ['banners'] });
    pushToast('Banner deleted', 'info');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[#081B33]">Flash Sales &amp; Banners</h1>
        <p className="text-xs text-slate-500">Schedule flash deal timers and manage Hero/Popup/Category banners.</p>
      </div>

      {/* Flash Sales */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Flame className="w-4 h-4 text-[#FF5500]" />
          <h2 className="text-sm font-bold text-[#081B33]">Flash Sale Products</h2>
        </div>

        <form onSubmit={handleSaveFlashSale} className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end">
          <select value={fsProductId} onChange={(e) => setFsProductId(e.target.value)} className="sm:col-span-2 h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white">
            {products.map((p) => (
              <option key={p.id} value={p.id}>{p.name} ({formatBDT(p.price)})</option>
            ))}
          </select>
          <input type="number" required value={fsPrice} onChange={(e) => setFsPrice(e.target.value)} placeholder="Flash ৳" className="h-9 px-3 text-xs font-mono border border-slate-300 rounded-lg" />
          <input type="datetime-local" value={fsEndsAt} onChange={(e) => setFsEndsAt(e.target.value)} className="h-9 px-2 text-xs border border-slate-300 rounded-lg" />
          <button type="submit" className="h-9 px-3 rounded-lg bg-[#FF5500] text-white text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer">
            <Plus className="w-3.5 h-3.5" /> Add Deal
          </button>
        </form>

        <div className="divide-y divide-slate-100 text-xs">
          {flashSales.map((fs) => {
            const prod = products.find((p) => p.id === fs.productId);
            return (
              <div key={fs.id} className="py-2.5 flex items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-[#081B33]">{prod?.name || fs.productId}</p>
                  <p className="text-[11px] text-slate-500 font-mono">
                    Flash: {formatBDT(fs.salePrice)} · Sold {fs.soldCount}/{fs.stockLimit} · Ends {fs.endsAt.slice(0, 10)}
                  </p>
                </div>
                <button type="button" onClick={() => void handleDeleteFlashSale(fs.id)} className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Banners */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <ImageIcon className="w-4 h-4 text-[#081B33]" />
          <h2 className="text-sm font-bold text-[#081B33]">Storefront Banners</h2>
        </div>

        <form onSubmit={handleSaveBanner} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <input type="text" required value={bTitle} onChange={(e) => setBTitle(e.target.value)} placeholder="Banner title *" className="h-9 px-3 text-xs border border-slate-300 rounded-lg" />
          <input type="text" value={bSub} onChange={(e) => setBSub(e.target.value)} placeholder="Subtitle" className="h-9 px-3 text-xs border border-slate-300 rounded-lg" />
          <div className="flex gap-1.5">
            <input type="text" required value={bImage} onChange={(e) => setBImage(e.target.value)} placeholder="Cloudflare R2 Public URL or direct URL *" className="flex-1 h-9 px-3 text-xs font-mono border border-slate-300 rounded-lg" />
            {bImage && (
              <button
                type="button"
                onClick={() => void handleClearBannerImage()}
                aria-label="Clear banner image"
                className="h-9 px-2 rounded-lg border border-slate-300 text-slate-500 hover:text-red-600 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            <label className="inline-flex items-center gap-1 h-9 px-2.5 rounded-lg border border-slate-300 bg-slate-50 text-[11px] font-semibold text-[#081B33] cursor-pointer shrink-0">
              <Upload className="w-3.5 h-3.5 text-[#FF5500]" />
              <span>{uploadingBanner ? '...' : 'R2'}</span>
              <input type="file" accept="image/*" disabled={uploadingBanner} onChange={(e) => void handleBannerUpload(e)} className="hidden" />
            </label>
          </div>
          <div className="flex gap-2">
            <input type="text" value={bLink} onChange={(e) => setBLink(e.target.value)} placeholder="/shop" className="flex-1 h-9 px-3 text-xs border border-slate-300 rounded-lg" />
            <select value={bPlacement} onChange={(e) => setBPlacement(e.target.value as BannerSlide['placement'])} className="h-9 px-2 text-xs border border-slate-300 rounded-lg bg-white">
              <option value="hero">Hero</option>
              <option value="category">Category</option>
              <option value="popup">Popup</option>
            </select>
            <button type="submit" className="h-9 px-3 rounded-lg bg-[#081B33] text-white text-xs font-semibold cursor-pointer">Add</button>
          </div>
        </form>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {banners.map((b) => (
            <div key={b.id} className="border border-slate-200 rounded-xl p-3 flex items-center justify-between gap-3 text-xs">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] uppercase font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{b.placement}</span>
                  {b.imageKey && (
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-orange-50 text-[#FF5500]">R2</span>
                  )}
                </div>
                <p className="font-semibold text-[#081B33] mt-1 truncate">{b.title}</p>
                <p className="text-[11px] text-slate-500 truncate">{b.link}</p>
              </div>
              <button type="button" onClick={() => void handleDeleteBanner(b)} className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer shrink-0">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
