import { useState, type FormEvent } from 'react';
import { Flame, Image as ImageIcon, Plus, Trash2 } from 'lucide-react';
import { deleteDoc, doc, setDoc } from 'firebase/firestore';
import { useQueryClient } from '@tanstack/react-query';
import { useProducts } from '../hooks/useCatalog';
import { useBanners, useFlashSales } from '../hooks/useStoreExtras';
import { db } from '../lib/firebase';
import { formatBDT } from '../lib/format';
import { useToastStore } from '../store/toastStore';
import type { BannerSlide } from '../types/store';

export default function AdminMarketing() {
  const queryClient = useQueryClient();
  const { data: products = [] } = useProducts(true);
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
  const [bLink, setBLink] = useState('/shop');
  const [bPlacement, setBPlacement] = useState<BannerSlide['placement']>('hero');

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
      link: bLink.trim() || '/shop',
      placement: bPlacement,
      active: true,
      sortOrder: banners.length + 1,
    });
    setBTitle('');
    setBSub('');
    setBImage('');
    await queryClient.invalidateQueries({ queryKey: ['banners'] });
    pushToast('Banner published!', 'success');
  };

  const handleDeleteBanner = async (id: string) => {
    await deleteDoc(doc(db, 'banners', id));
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
          <input type="text" required value={bImage} onChange={(e) => setBImage(e.target.value)} placeholder="Image URL *" className="h-9 px-3 text-xs font-mono border border-slate-300 rounded-lg" />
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
                <span className="text-[10px] uppercase font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{b.placement}</span>
                <p className="font-semibold text-[#081B33] mt-1 truncate">{b.title}</p>
                <p className="text-[11px] text-slate-500 truncate">{b.link}</p>
              </div>
              <button type="button" onClick={() => void handleDeleteBanner(b.id)} className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer shrink-0">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
