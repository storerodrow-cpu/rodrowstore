import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  Flame,
  Image as ImageIcon,
  Monitor,
  Palette,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Smartphone,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { deleteDoc, doc, setDoc } from 'firebase/firestore';
import { useQueryClient } from '@tanstack/react-query';
import {
  BANNER_TEMPLATE_PRESETS,
  HeroBannerCanvas,
} from '../components/HeroBannerCanvas';
import { useProducts } from '../hooks/useCatalog';
import { useStoreSettings } from '../hooks/useSettings';
import { useBanners, useFlashSales } from '../hooks/useStoreExtras';
import { db } from '../lib/firebase';
import { formatBDT } from '../lib/format';
import { deleteImageFromR2Worker, uploadImageToR2Worker } from '../lib/media';
import { useToastStore } from '../store/toastStore';
import type { BannerSlide, BannerTemplateId } from '../types/store';

const DEFAULT_SAMPLE_BANNER_IMAGE =
  '/src/assets/images/hero_editorial_campaign_1797678643476.jpg';

function createBlankDraft(sortOrder: number): BannerSlide {
  return {
    id: '',
    title: 'Everyday Speed & Clean Utility',
    subtitle:
      'Discover curated smart tech, audio gear, and daily essentials shipped nationwide across 64 districts.',
    badge: 'SEASON DROP · DHAKA',
    image: DEFAULT_SAMPLE_BANNER_IMAGE,
    imageKey: '',
    link: '/shop',
    placement: 'hero',
    active: true,
    sortOrder,
    template: 'editorial_left',
    badgeColor: '#FF7A00',
    titleColor: '#FFFFFF',
    subtitleColor: '#E2E8F0',
    textAlign: 'left',
    verticalAlign: 'center',
    overlayColor: '#0B0F17',
    overlayOpacity: 82,
    imagePosition: 'right',
    showPrimaryButton: true,
    ctaText: 'Explore Collection',
    ctaBgColor: '#FF4500',
    ctaTextColor: '#FFFFFF',
    showSecondaryButton: true,
    secondaryCtaText: 'Track Order',
    secondaryCtaLink: '/track',
    secondaryCtaColor: '#FFFFFF',
    heightStyle: 'standard',
  };
}

function hydrateDraftFromBanner(b: BannerSlide): BannerSlide {
  const base = createBlankDraft(b.sortOrder || 1);
  return {
    ...base,
    ...b,
    badge: b.badge ?? 'SEASON DROP',
    ctaText: b.ctaText ?? 'Explore Collection',
    showPrimaryButton: b.showPrimaryButton ?? true,
    showSecondaryButton: b.showSecondaryButton ?? false,
    secondaryCtaText: b.secondaryCtaText ?? 'Track Order',
    secondaryCtaLink: b.secondaryCtaLink ?? '/track',
    secondaryCtaColor: b.secondaryCtaColor ?? '#FFFFFF',
    overlayColor: b.overlayColor ?? '#0B0F17',
    overlayOpacity: typeof b.overlayOpacity === 'number' ? b.overlayOpacity : 82,
    badgeColor: b.badgeColor ?? '#FF7A00',
    titleColor: b.titleColor ?? '#FFFFFF',
    subtitleColor: b.subtitleColor ?? '#E2E8F0',
    ctaBgColor: b.ctaBgColor ?? '#FF4500',
    ctaTextColor: b.ctaTextColor ?? '#FFFFFF',
    template: b.template ?? 'editorial_left',
    textAlign: b.textAlign ?? 'left',
    verticalAlign: b.verticalAlign ?? 'center',
    imagePosition: b.imagePosition ?? 'right',
    heightStyle: b.heightStyle ?? 'standard',
  };
}

function ColorInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
}) {
  const pickerVal = /^#[0-9a-fA-F]{6}$/.test(value) ? value : '#081B33';
  return (
    <label className="block space-y-1">
      <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </span>
      <div className="flex items-center gap-1.5">
        <input
          type="color"
          value={pickerVal}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="w-8 h-8 rounded border border-slate-300 bg-white cursor-pointer shrink-0 p-0.5"
        />
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="#FFFFFF"
          className="w-full h-8 px-2 text-[11px] font-mono border border-slate-300 rounded-md bg-white"
        />
      </div>
    </label>
  );
}

export default function AdminMarketing() {
  const queryClient = useQueryClient();
  const { data: products = [] } = useProducts(true);
  const { data: settings } = useStoreSettings();
  const { data: flashSales = [] } = useFlashSales();
  const { data: banners = [] } = useBanners();
  const pushToast = useToastStore((s) => s.push);

  const [activeTab, setActiveTab] = useState<'banners' | 'flash'>('banners');
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');

  // Flash sale state
  const [fsProductId, setFsProductId] = useState(products[0]?.id || 'prod-smartwatch');
  const [fsPrice, setFsPrice] = useState('1990');
  const [fsLimit, setFsLimit] = useState('30');
  const [fsEndsAt, setFsEndsAt] = useState('2027-01-31T23:59');

  // Custom Banner Studio state
  const [draft, setDraft] = useState<BannerSlide>(() => createBlankDraft(1));
  const [savingBanner, setSavingBanner] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);

  const isEditing = Boolean(draft.id);

  const patchDraft = <K extends keyof BannerSlide>(key: K, value: BannerSlide[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const handleApplyTemplate = (templateId: BannerTemplateId) => {
    const preset = BANNER_TEMPLATE_PRESETS.find((t) => t.id === templateId);
    if (!preset) return;
    setDraft((prev) => ({
      ...prev,
      ...preset.defaults,
      template: templateId,
    }));
  };

  const handleStartNewBanner = () => {
    setDraft(createBlankDraft(banners.length + 1));
  };

  const handleEditBanner = (b: BannerSlide) => {
    setDraft(hydrateDraftFromBanner(b));
    setActiveTab('banners');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDuplicateBanner = async (b: BannerSlide) => {
    const id = `bn-${Date.now().toString(36)}`;
    const copy: BannerSlide = {
      ...hydrateDraftFromBanner(b),
      id,
      title: `${b.title} (Copy)`,
      sortOrder: banners.length + 1,
    };
    if (!copy.imageKey) delete copy.imageKey;
    await setDoc(doc(db, 'banners', id), copy);
    await queryClient.invalidateQueries({ queryKey: ['banners'] });
    pushToast('Banner duplicated!', 'success');
  };

  const handleToggleBannerActive = async (b: BannerSlide) => {
    await setDoc(doc(db, 'banners', b.id), { ...b, active: !b.active }, { merge: true });
    await queryClient.invalidateQueries({ queryKey: ['banners'] });
    pushToast(b.active ? 'Banner hidden from storefront' : 'Banner is now live!', 'info');
  };

  const handleMoveBanner = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= banners.length) return;
    const current = banners[index];
    const swapWith = banners[target];
    await Promise.all([
      setDoc(doc(db, 'banners', current.id), { sortOrder: target + 1 }, { merge: true }),
      setDoc(doc(db, 'banners', swapWith.id), { sortOrder: index + 1 }, { merge: true }),
    ]);
    await queryClient.invalidateQueries({ queryKey: ['banners'] });
    pushToast('Banner order updated', 'success');
  };

  const handleSaveBanner = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft.title.trim() || !draft.image.trim()) {
      pushToast('Banner title and image URL are required.', 'error');
      return;
    }
    setSavingBanner(true);
    try {
      const id = draft.id || `bn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
      const payload: Record<string, unknown> = {
        id,
        title: draft.title.trim(),
        subtitle: (draft.subtitle || '').trim(),
        image: draft.image.trim(),
        link: (draft.link || '/shop').trim() || '/shop',
        placement: draft.placement || 'hero',
        active: Boolean(draft.active),
        sortOrder: Number(draft.sortOrder) > 0 ? Number(draft.sortOrder) : banners.length + 1,
        template: draft.template || 'editorial_left',
        badge: (draft.badge || '').trim(),
        badgeColor: draft.badgeColor || '#FF7A00',
        titleColor: draft.titleColor || '#FFFFFF',
        subtitleColor: draft.subtitleColor || '#E2E8F0',
        textAlign: draft.textAlign || 'left',
        verticalAlign: draft.verticalAlign || 'center',
        overlayColor: draft.overlayColor || '#0B0F17',
        overlayOpacity:
          typeof draft.overlayOpacity === 'number'
            ? Math.max(0, Math.min(95, Math.round(draft.overlayOpacity)))
            : 82,
        imagePosition: draft.imagePosition || 'right',
        showPrimaryButton: draft.showPrimaryButton !== false,
        ctaText: (draft.ctaText || '').trim(),
        ctaBgColor: draft.ctaBgColor || '#FF4500',
        ctaTextColor: draft.ctaTextColor || '#FFFFFF',
        showSecondaryButton: Boolean(draft.showSecondaryButton),
        secondaryCtaText: (draft.secondaryCtaText || '').trim(),
        secondaryCtaLink: (draft.secondaryCtaLink || '/track').trim(),
        secondaryCtaColor: draft.secondaryCtaColor || '#FFFFFF',
        heightStyle: draft.heightStyle || 'standard',
      };
      if (draft.imageKey?.trim()) {
        payload.imageKey = draft.imageKey.trim();
      }
      await setDoc(doc(db, 'banners', id), payload);
      await queryClient.invalidateQueries({ queryKey: ['banners'] });
      pushToast(isEditing ? 'Banner changes saved!' : 'New banner published!', 'success');
      if (!isEditing) {
        setDraft(createBlankDraft(banners.length + 2));
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to save banner.', 'error');
    } finally {
      setSavingBanner(false);
    }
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
        maxWidth: 1600,
        quality: 0.86,
      });
      setDraft((prev) => ({
        ...prev,
        image: uploaded.imageUrl,
        imageKey: uploaded.imageKey || '',
      }));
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
    if (draft.imageKey) {
      const res = await deleteImageFromR2Worker(draft.imageKey, {
        workerUrl: settings?.r2UploadWorkerUrl,
      });
      if (res.deleted) {
        pushToast(`Deleted ${draft.imageKey} from R2`, 'info');
      } else if (res.error) {
        pushToast(res.error, 'error');
      }
    }
    setDraft((prev) => ({ ...prev, image: '', imageKey: '' }));
  };

  const handleDeleteBanner = async (banner: BannerSlide) => {
    await deleteDoc(doc(db, 'banners', banner.id));
    if (banner.imageKey) {
      await deleteImageFromR2Worker(banner.imageKey, {
        workerUrl: settings?.r2UploadWorkerUrl,
      });
    }
    if (draft.id === banner.id) {
      setDraft(createBlankDraft(Math.max(1, banners.length)));
    }
    await queryClient.invalidateQueries({ queryKey: ['banners'] });
    pushToast('Banner deleted', 'info');
  };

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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#081B33]">Banner Studio &amp; Flash Sales</h1>
          <p className="text-xs text-slate-500">
            Create unlimited custom hero banners with layout templates, custom colors, positions, and optional CTA buttons.
          </p>
        </div>

        <div className="inline-flex rounded-lg bg-slate-200/70 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab('banners')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md cursor-pointer transition-colors ${
              activeTab === 'banners' ? 'bg-white text-[#081B33] shadow-xs' : 'text-slate-600 hover:text-[#081B33]'
            }`}
          >
            <Palette className="w-3.5 h-3.5 text-[#FF5500]" />
            <span>Banner Studio ({banners.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('flash')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md cursor-pointer transition-colors ${
              activeTab === 'flash' ? 'bg-white text-[#081B33] shadow-xs' : 'text-slate-600 hover:text-[#081B33]'
            }`}
          >
            <Flame className="w-3.5 h-3.5 text-[#FF5500]" />
            <span>Flash Sales ({flashSales.length})</span>
          </button>
        </div>
      </div>

      {activeTab === 'banners' ? (
        <div className="space-y-6">
          {/* LIVE PREVIEW + EDITOR */}
          <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-[#FF5500]" />
                <h2 className="text-sm font-bold text-[#081B33]">
                  {isEditing ? `Editing Banner: ${draft.title || draft.id}` : 'Create New Custom Banner'}
                </h2>
              </div>

              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50">
                  <button
                    type="button"
                    onClick={() => setPreviewDevice('desktop')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                      previewDevice === 'desktop' ? 'bg-white text-[#081B33] shadow-xs' : 'text-slate-500'
                    }`}
                  >
                    <Monitor className="w-3.5 h-3.5" /> Desktop
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewDevice('mobile')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                      previewDevice === 'mobile' ? 'bg-white text-[#081B33] shadow-xs' : 'text-slate-500'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" /> Mobile
                  </button>
                </div>

                {isEditing && (
                  <button
                    type="button"
                    onClick={handleStartNewBanner}
                    className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-slate-300 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> New
                  </button>
                )}
              </div>
            </div>

            {/* Live Visual Preview */}
            <div className="rounded-xl bg-slate-100/80 border border-slate-200 p-3 sm:p-4 flex justify-center">
              <div className={previewDevice === 'mobile' ? 'w-full max-w-[380px]' : 'w-full'}>
                <HeroBannerCanvas
                  slide={draft}
                  previewMode={previewDevice}
                  interactive={false}
                  asHeading="h2"
                />
              </div>
            </div>

            {/* Template Selector */}
            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                1. Choose a Banner Template
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                {BANNER_TEMPLATE_PRESETS.map((tpl) => {
                  const selected = (draft.template || 'editorial_left') === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => handleApplyTemplate(tpl.id)}
                      className={`text-left rounded-xl border p-2.5 cursor-pointer transition-colors ${
                        selected
                          ? 'border-[#FF5500] bg-orange-50/60 ring-1 ring-[#FF5500]'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <p className="text-xs font-bold text-[#081B33]">{tpl.name}</p>
                      <p className="text-[10px] text-slate-500 leading-snug mt-0.5 line-clamp-2">
                        {tpl.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Editor Form */}
            <form onSubmit={handleSaveBanner} className="space-y-5">
              {/* Content & Image */}
              <div className="space-y-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  2. Text &amp; Background Image
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-700">Badge / Eyebrow Text</span>
                    <input
                      type="text"
                      value={draft.badge || ''}
                      onChange={(e) => patchDraft('badge', e.target.value)}
                      placeholder="e.g. WINTER DROP · LIMITED"
                      className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-700">Placement</span>
                    <select
                      value={draft.placement}
                      onChange={(e) => patchDraft('placement', e.target.value as BannerSlide['placement'])}
                      className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="hero">Hero Carousel (Homepage Top)</option>
                      <option value="category">Category Strip</option>
                      <option value="popup">Popup Promo</option>
                    </select>
                  </label>

                  <label className="block space-y-1 md:col-span-2">
                    <span className="text-[11px] font-semibold text-slate-700">Headline *</span>
                    <input
                      type="text"
                      required
                      value={draft.title}
                      onChange={(e) => patchDraft('title', e.target.value)}
                      placeholder="Main banner headline"
                      className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
                    />
                  </label>

                  <label className="block space-y-1 md:col-span-2">
                    <span className="text-[11px] font-semibold text-slate-700">Subtitle / Description</span>
                    <textarea
                      rows={2}
                      value={draft.subtitle}
                      onChange={(e) => patchDraft('subtitle', e.target.value)}
                      placeholder="Short supporting line displayed under the headline"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg resize-y"
                    />
                  </label>

                  <div className="md:col-span-2 space-y-1">
                    <span className="text-[11px] font-semibold text-slate-700">Banner Image URL / Cloudflare R2 Upload *</span>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        required
                        value={draft.image}
                        onChange={(e) => patchDraft('image', e.target.value)}
                        placeholder="https://... or upload to R2"
                        className="flex-1 h-9 px-3 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                      {draft.image && (
                        <button
                          type="button"
                          onClick={() => void handleClearBannerImage()}
                          aria-label="Clear banner image"
                          className="h-9 px-2.5 rounded-lg border border-slate-300 text-slate-500 hover:text-red-600 cursor-pointer shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <label className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 bg-slate-50 text-xs font-semibold text-[#081B33] cursor-pointer shrink-0 hover:bg-slate-100">
                        <Upload className="w-3.5 h-3.5 text-[#FF5500]" />
                        <span>{uploadingBanner ? 'Uploading...' : 'Upload R2'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={uploadingBanner}
                          onChange={(e) => void handleBannerUpload(e)}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              </div>

              {/* Layout & Colors */}
              <div className="space-y-3 pt-3 border-t border-slate-100">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  3. Position, Height &amp; Colors
                </p>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <label className="block space-y-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      Text Align
                    </span>
                    <select
                      value={draft.textAlign || 'left'}
                      onChange={(e) => patchDraft('textAlign', e.target.value as 'left' | 'center' | 'right')}
                      className="w-full h-8 px-2 text-xs border border-slate-300 rounded-md bg-white"
                    >
                      <option value="left">Left</option>
                      <option value="center">Center</option>
                      <option value="right">Right</option>
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      Vertical Position
                    </span>
                    <select
                      value={draft.verticalAlign || 'center'}
                      onChange={(e) => patchDraft('verticalAlign', e.target.value as 'top' | 'center' | 'bottom')}
                      className="w-full h-8 px-2 text-xs border border-slate-300 rounded-md bg-white"
                    >
                      <option value="top">Top</option>
                      <option value="center">Center</option>
                      <option value="bottom">Bottom</option>
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      Photo Focus
                    </span>
                    <select
                      value={draft.imagePosition || 'right'}
                      onChange={(e) => patchDraft('imagePosition', e.target.value as 'left' | 'center' | 'right')}
                      className="w-full h-8 px-2 text-xs border border-slate-300 rounded-md bg-white"
                    >
                      <option value="left">Left</option>
                      <option value="center">Center</option>
                      <option value="right">Right</option>
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      Banner Height
                    </span>
                    <select
                      value={draft.heightStyle || 'standard'}
                      onChange={(e) => patchDraft('heightStyle', e.target.value as 'compact' | 'standard' | 'tall')}
                      className="w-full h-8 px-2 text-xs border border-slate-300 rounded-md bg-white"
                    >
                      <option value="compact">Compact</option>
                      <option value="standard">Standard</option>
                      <option value="tall">Tall</option>
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  <ColorInput
                    label="Badge Color"
                    value={draft.badgeColor || '#FF7A00'}
                    onChange={(v) => patchDraft('badgeColor', v)}
                  />
                  <ColorInput
                    label="Headline Color"
                    value={draft.titleColor || '#FFFFFF'}
                    onChange={(v) => patchDraft('titleColor', v)}
                  />
                  <ColorInput
                    label="Subtitle Color"
                    value={draft.subtitleColor || '#E2E8F0'}
                    onChange={(v) => patchDraft('subtitleColor', v)}
                  />
                  <ColorInput
                    label="Overlay Tint"
                    value={draft.overlayColor || '#0B0F17'}
                    onChange={(v) => patchDraft('overlayColor', v)}
                  />
                  <ColorInput
                    label="Primary Btn Bg"
                    value={draft.ctaBgColor || '#FF4500'}
                    onChange={(v) => patchDraft('ctaBgColor', v)}
                  />
                  <ColorInput
                    label="Primary Btn Text"
                    value={draft.ctaTextColor || '#FFFFFF'}
                    onChange={(v) => patchDraft('ctaTextColor', v)}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <label className="flex-1 min-w-[220px] space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                      <span>Overlay Darkness / Opacity</span>
                      <span className="font-mono">{draft.overlayOpacity ?? 82}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={95}
                      value={draft.overlayOpacity ?? 82}
                      onChange={(e) => patchDraft('overlayOpacity', Number(e.target.value))}
                      className="w-full accent-[#FF5500]"
                    />
                  </label>

                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#081B33] cursor-pointer pt-3">
                    <input
                      type="checkbox"
                      checked={Boolean(draft.active)}
                      onChange={(e) => patchDraft('active', e.target.checked)}
                      className="accent-[#FF5500] w-4 h-4"
                    />
                    <span>Show on Storefront</span>
                  </label>
                </div>
              </div>

              {/* Buttons */}
              <div className="space-y-3 pt-3 border-t border-slate-100">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  4. Optional Buttons &amp; Links
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Primary CTA */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
                    <label className="inline-flex items-center gap-2 text-xs font-bold text-[#081B33] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.showPrimaryButton !== false}
                        onChange={(e) => patchDraft('showPrimaryButton', e.target.checked)}
                        className="accent-[#FF5500] w-4 h-4"
                      />
                      <span>Primary Button</span>
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        disabled={draft.showPrimaryButton === false}
                        value={draft.ctaText || ''}
                        onChange={(e) => patchDraft('ctaText', e.target.value)}
                        placeholder="Button label (e.g. Shop Now)"
                        className="h-8 px-2.5 text-xs border border-slate-300 rounded-md bg-white disabled:opacity-50"
                      />
                      <input
                        type="text"
                        disabled={draft.showPrimaryButton === false}
                        value={draft.link}
                        onChange={(e) => patchDraft('link', e.target.value)}
                        placeholder="/shop or https://..."
                        className="h-8 px-2.5 text-xs font-mono border border-slate-300 rounded-md bg-white disabled:opacity-50"
                      />
                    </div>
                  </div>

                  {/* Secondary CTA */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-2 text-xs font-bold text-[#081B33] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(draft.showSecondaryButton)}
                          onChange={(e) => patchDraft('showSecondaryButton', e.target.checked)}
                          className="accent-[#FF5500] w-4 h-4"
                        />
                        <span>Secondary Button (Optional)</span>
                      </label>
                      {draft.showSecondaryButton && (
                        <input
                          type="color"
                          value={/^#[0-9a-fA-F]{6}$/.test(draft.secondaryCtaColor || '') ? draft.secondaryCtaColor : '#FFFFFF'}
                          onChange={(e) => patchDraft('secondaryCtaColor', e.target.value.toUpperCase())}
                          title="Secondary button color"
                          className="w-6 h-6 rounded border border-slate-300 bg-white cursor-pointer p-0.5"
                        />
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        disabled={!draft.showSecondaryButton}
                        value={draft.secondaryCtaText || ''}
                        onChange={(e) => patchDraft('secondaryCtaText', e.target.value)}
                        placeholder="Label (e.g. Track Order)"
                        className="h-8 px-2.5 text-xs border border-slate-300 rounded-md bg-white disabled:opacity-50"
                      />
                      <input
                        type="text"
                        disabled={!draft.showSecondaryButton}
                        value={draft.secondaryCtaLink || ''}
                        onChange={(e) => patchDraft('secondaryCtaLink', e.target.value)}
                        placeholder="/track or /shop"
                        className="h-8 px-2.5 text-xs font-mono border border-slate-300 rounded-md bg-white disabled:opacity-50"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={handleStartNewBanner}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reset Draft
                </button>
                <button
                  type="submit"
                  disabled={savingBanner}
                  className="inline-flex items-center gap-1.5 h-9 px-5 rounded-lg bg-[#FF5500] text-white text-xs font-semibold hover:bg-[#e04800] cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>
                    {savingBanner
                      ? 'Saving...'
                      : isEditing
                        ? 'Save Banner Changes'
                        : 'Publish New Banner'}
                  </span>
                </button>
              </div>
            </form>
          </section>

          {/* ALL BANNERS LIST (Unlimited) */}
          <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#081B33]">
                  All Banners ({banners.length})
                </h2>
                <p className="text-[11px] text-slate-500">
                  Add as many hero slides as you like. Reorder, edit, duplicate, hide, or delete anytime.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  handleStartNewBanner();
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-[#081B33] text-white text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Another Banner
              </button>
            </div>

            {banners.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                No custom banners yet. Publish your first custom banner above!
              </p>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {banners.map((b, idx) => (
                  <div
                    key={b.id}
                    className={`border rounded-xl p-3 space-y-2.5 transition-colors ${
                      draft.id === b.id
                        ? 'border-[#FF5500] bg-orange-50/30'
                        : b.active
                          ? 'border-slate-200 bg-white'
                          : 'border-slate-200 bg-slate-50 opacity-75'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <img
                        src={b.image}
                        alt={b.title}
                        className="w-24 h-14 rounded-lg object-cover border border-slate-200 bg-slate-100 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-mono font-bold text-slate-500">
                            #{idx + 1}
                          </span>
                          <span className="text-[10px] uppercase font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                            {b.placement}
                          </span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                            {(b.template || 'editorial_left').replace('_', ' ')}
                          </span>
                          {!b.active && (
                            <span className="text-[10px] uppercase font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                              Hidden
                            </span>
                          )}
                          {b.imageKey && (
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-orange-50 text-[#FF5500]">
                              R2
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-bold text-[#081B33] mt-1 truncate">{b.title}</p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {b.ctaText || 'Explore'} → {b.link}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleMoveBanner(idx, -1)}
                          disabled={idx === 0}
                          title="Move up"
                          className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleMoveBanner(idx, 1)}
                          disabled={idx === banners.length - 1}
                          title="Move down"
                          className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleEditBanner(b)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 text-[11px] font-semibold text-[#081B33] hover:bg-slate-100 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDuplicateBanner(b)}
                          title="Duplicate banner"
                          className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleBannerActive(b)}
                          title={b.active ? 'Hide banner' : 'Show banner'}
                          className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          {b.active ? <Eye className="w-3.5 h-3.5 text-emerald-600" /> : <EyeOff className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteBanner(b)}
                          title="Delete banner"
                          className="p-1.5 rounded border border-slate-200 text-slate-500 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : (
        /* Flash Sales Tab */
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-[#FF5500]" />
            <h2 className="text-sm font-bold text-[#081B33]">Flash Sale Products</h2>
          </div>

          <form onSubmit={handleSaveFlashSale} className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end">
            <select
              value={fsProductId}
              onChange={(e) => setFsProductId(e.target.value)}
              className="sm:col-span-2 h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({formatBDT(p.price)})
                </option>
              ))}
            </select>
            <input
              type="number"
              required
              value={fsPrice}
              onChange={(e) => setFsPrice(e.target.value)}
              placeholder="Flash ৳"
              className="h-9 px-3 text-xs font-mono border border-slate-300 rounded-lg"
            />
            <input
              type="datetime-local"
              value={fsEndsAt}
              onChange={(e) => setFsEndsAt(e.target.value)}
              className="h-9 px-2 text-xs border border-slate-300 rounded-lg"
            />
            <button
              type="submit"
              className="h-9 px-3 rounded-lg bg-[#FF5500] text-white text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
            >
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
                      Flash: {formatBDT(fs.salePrice)} · Sold {fs.soldCount}/{fs.stockLimit} · Ends{' '}
                      {fs.endsAt.slice(0, 10)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteFlashSale(fs.id)}
                    className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
