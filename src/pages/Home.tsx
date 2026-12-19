import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Truck,
} from 'lucide-react';
import { useCategories, useProducts } from '../hooks/useCatalog';
import { useStoreSettings } from '../hooks/useSettings';
import { useBanners, useFlashSales, usePublicCoupons } from '../hooks/useStoreExtras';
import { useUiStore } from '../store/uiStore';
import { useToastStore } from '../store/toastStore';
import { COPY } from '../lib/i18n';
import { ProductCard } from '../components/ProductCard';
import { FallbackImage } from '../components/FallbackImage';
import { SeoHead } from '../components/SeoHead';
import { formatBDT, formatNumberLocale } from '../lib/format';

const EDITORIAL_HERO_IMG = '/src/assets/images/hero_editorial_campaign_1797678643476.jpg';
const LOOKBOOK_IMG = '/src/assets/images/lookbook_daily_carry_1797678644795.jpg';

function useCountdown(targetIso: string | undefined) {
  const [remaining, setRemaining] = useState(() => {
    const ms = targetIso ? Math.max(0, Date.parse(targetIso) - Date.now()) : 3600 * 1000 * 8;
    return Number.isNaN(ms) ? 0 : ms;
  });

  useEffect(() => {
    const tick = () => {
      const ms = targetIso ? Math.max(0, Date.parse(targetIso) - Date.now()) : 3600 * 1000 * 8;
      setRemaining(Number.isNaN(ms) ? 0 : ms);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [targetIso]);

  const totalSec = Math.floor(remaining / 1000);
  const hours = String(Math.floor(totalSec / 3600)).padStart(2, '0');
  const mins = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
  const secs = String(totalSec % 60).padStart(2, '0');
  return { hours, mins, secs };
}

export default function Home() {
  const { data: products = [], isLoading: productsLoading } = useProducts(false);
  const { data: categories = [] } = useCategories(false);
  const { data: settings } = useStoreSettings();
  const { data: flashSales = [] } = useFlashSales();
  const { data: banners = [] } = useBanners();
  const { data: coupons = [] } = usePublicCoupons();

  const { language, bnNumbers, collectedCoupons, collectCoupon } = useUiStore();
  const pushToast = useToastStore((s) => s.push);
  const t = COPY[language];

  const slides = useMemo(() => {
    const heroBanners = banners.filter((b) => b.placement === 'hero' && b.active);
    if (heroBanners.length > 0) {
      return heroBanners.map((b) => ({
        id: b.id,
        badge: 'Season Drop · Dhaka',
        title: b.title,
        subtitle: b.subtitle,
        ctaText: 'Explore Collection',
        image: b.image,
        link: b.link,
      }));
    }
    const configured = settings?.heroSlides?.filter((s) => s.active);
    if (configured && configured.length > 0) {
      return configured.map((s) => ({
        ...s,
        image:
          s.image && s.image.includes('hero_rodrow_flagship')
            ? EDITORIAL_HERO_IMG
            : s.image || EDITORIAL_HERO_IMG,
      }));
    }
    return [
      {
        id: 'default',
        badge: 'Everyday Utility · Bangladesh',
        title: settings?.heroTitle || 'Engineered for everyday motion.',
        subtitle:
          settings?.heroSubtitle ||
          'Curated smart wearables, active noise-cancelling audio, commuter packs, and breathable linen—shipped nationwide.',
        ctaText: settings?.heroCtaText || 'Shop Collection',
        image: EDITORIAL_HERO_IMG,
        link: '/shop',
      },
    ];
  }, [banners, settings]);

  const [slideIndex, setSlideIndex] = useState(0);
  const [activeCategorySlug, setActiveCategorySlug] = useState<string>('all');
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    if (slides.length <= 1) return;
    const timer = setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % slides.length);
    }, 6500);
    return () => clearInterval(timer);
  }, [slides.length]);

  const activeSlide = slides[slideIndex % slides.length] || slides[0];
  const countdown = useCountdown(settings?.flashSaleEndTime || flashSales[0]?.endsAt);

  const featuredProducts = useMemo(() => {
    if (activeCategorySlug === 'all') return products.slice(0, 8);
    const cat = categories.find((c) => c.slug === activeCategorySlug);
    if (!cat) return products.slice(0, 8);
    return products
      .filter((p) => p.categoryId === cat.id || p.categoryName === cat.name)
      .slice(0, 8);
  }, [products, categories, activeCategorySlug]);

  const dropProducts = useMemo(() => {
    const items = flashSales
      .map((fs) => {
        const product = products.find((p) => p.id === fs.productId);
        if (!product) return null;
        const pct = fs.stockLimit > 0 ? Math.round((fs.soldCount / fs.stockLimit) * 100) : 72;
        return { product, flashPrice: fs.salePrice, soldPct: Math.min(98, Math.max(18, pct)) };
      })
      .filter((x): x is { product: (typeof products)[number]; flashPrice: number; soldPct: number } => Boolean(x));

    if (items.length > 0) return items.slice(0, 3);
    return products.slice(0, 3).map((p, idx) => ({
      product: p,
      flashPrice: p.salePrice || p.price,
      soldPct: 68 + idx * 9,
    }));
  }, [flashSales, products]);

  const spotlightCoupon = coupons[0];

  const categoryIndexRows = useMemo(() => {
    if (categories.length > 0) return categories.slice(0, 4);
    return [
      { id: 'smart-tech', slug: 'smart-tech', name: 'Smart Tech', nameBn: 'স্মার্ট টেক', image: '' },
      { id: 'audio-gear', slug: 'audio-gear', name: 'Audio Gear', nameBn: 'অডিও গিয়ার', image: '' },
      { id: 'carry-bags', slug: 'carry-bags', name: 'Carry & Bags', nameBn: 'ব্যাগ ও ক্যারি', image: '' },
      { id: 'apparel', slug: 'apparel', name: 'Apparel & Footwear', nameBn: 'পোশাক ও জুতা', image: '' },
    ];
  }, [categories]);

  return (
    <div className="bg-white">
      <SeoHead
        title="RODROW – Everyday Tech & Apparel Store Bangladesh"
        description="Shop curated smart tech, audio gear, bags, and apparel across all 64 districts of Bangladesh with bKash, Nagad, Rocket, Upay & Cash on Delivery."
        canonicalPath="/"
      />

      {/* 1. FULL-BLEED EDITORIAL CAMPAIGN HERO */}
      <section
        className="relative w-full min-h-[540px] sm:min-h-[620px] lg:min-h-[72vh] max-h-[820px] bg-[#0B0F17] text-white overflow-hidden flex flex-col justify-between"
        onTouchStart={(e) => {
          touchStartX.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          if (touchStartX.current === null) return;
          const diff = e.changedTouches[0]?.clientX - touchStartX.current;
          if (diff > 40) setSlideIndex((i) => (i - 1 + slides.length) % slides.length);
          if (diff < -40) setSlideIndex((i) => (i + 1) % slides.length);
          touchStartX.current = null;
        }}
      >
        {/* Background campaign photograph */}
        <FallbackImage
          src={activeSlide.image}
          alt={activeSlide.title}
          loading="eager"
          className="absolute inset-0 w-full h-full object-cover object-right"
        />

        {/* Architectural directional scrim */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#0B0F17]/95 via-[#0B0F17]/72 to-[#0B0F17]/15"
        />
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-[#0B0F17]/80 to-transparent"
        />

        {/* Main Hero Copy */}
        <div className="relative z-10 w-full max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-10 pt-16 sm:pt-24 lg:pt-28 pb-12 my-auto">
          <div className="max-w-2xl space-y-5 sm:space-y-6">
            {activeSlide.badge && (
              <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-[0.22em] text-[#FF7A00]">
                {activeSlide.badge}
              </p>
            )}
            <h1 className="font-display font-extrabold text-[clamp(2.5rem,5.4vw,4.75rem)] leading-[0.98] tracking-[-0.03em] text-white">
              {activeSlide.title}
            </h1>
            <p className="text-sm sm:text-base text-white/75 leading-relaxed max-w-lg">
              {activeSlide.subtitle}
            </p>

            <div className="flex flex-wrap items-center gap-3.5 pt-2">
              <Link
                to={activeSlide.link || '/shop'}
                className="inline-flex items-center gap-2.5 h-12 px-7 bg-[#FF4500] text-white text-xs font-bold uppercase tracking-[0.14em] hover:bg-[#DC3B00] transition-colors whitespace-nowrap shrink-0"
              >
                <span>{activeSlide.ctaText || 'Shop Collection'}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/track"
                className="inline-flex items-center h-12 px-6 border border-white/30 text-white text-xs font-semibold uppercase tracking-[0.12em] hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
              >
                {t.trackOrder}
              </Link>
            </div>
          </div>
        </div>

        {/* Bottom Hairline Promise Bar + Slide Controls */}
        <div className="relative z-10 border-t border-white/15 bg-[#0B0F17]/55 backdrop-blur-sm">
          <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-10 py-3.5 flex items-center justify-between gap-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-2 flex-1 text-[11.5px] text-white/80">
              <div className="flex items-center gap-2">
                <Truck className="w-3.5 h-3.5 text-[#FF7A00] shrink-0" />
                <span className="truncate">
                  Dhaka {formatBDT(settings?.dhakaDeliveryCharge ?? 60, bnNumbers)} · Nationwide {formatBDT(settings?.outsideDhakaDeliveryCharge ?? 120, bnNumbers)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Smartphone className="w-3.5 h-3.5 text-[#FF7A00] shrink-0" />
                <span className="truncate">bKash, Nagad, Upay &amp; COD</span>
              </div>
              <div className="hidden lg:flex items-center gap-2">
                <ShieldCheck className="w-3.5 h-3.5 text-[#FF7A00] shrink-0" />
                <span className="truncate">Quality Checked Before Dispatch</span>
              </div>
              <div className="hidden lg:flex items-center gap-2">
                <RotateCcw className="w-3.5 h-3.5 text-[#FF7A00] shrink-0" />
                <span className="truncate">7-Day Simple Exchange</span>
              </div>
            </div>

            {slides.length > 1 && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setSlideIndex((i) => (i - 1 + slides.length) % slides.length)}
                  aria-label="Previous slide"
                  className="w-8 h-8 border border-white/25 text-white flex items-center justify-center hover:bg-white/15 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-[11px] font-mono tabular-nums text-white/75 px-1">
                  {slideIndex + 1}/{slides.length}
                </span>
                <button
                  type="button"
                  onClick={() => setSlideIndex((i) => (i + 1) % slides.length)}
                  aria-label="Next slide"
                  className="w-8 h-8 border border-white/25 text-white flex items-center justify-center hover:bg-white/15 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 2. SELECTED ESSENTIALS — WIDE GALLERY GRID */}
      <section className="w-full max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-10 py-16 sm:py-24 space-y-10">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-[#E8E5DF] pb-6">
          <div className="space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#FF4500]">
              Curated Catalog
            </p>
            <h2 className="font-display text-3xl sm:text-5xl font-bold tracking-[-0.025em] text-[#0B0F17]">
              Selected Essentials
            </h2>
          </div>

          <div className="flex items-center gap-5 overflow-x-auto no-scrollbar pb-0.5">
            <button
              type="button"
              onClick={() => setActiveCategorySlug('all')}
              className={`text-[12px] font-semibold uppercase tracking-[0.1em] pb-1.5 border-b-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                activeCategorySlug === 'all'
                  ? 'border-[#FF4500] text-[#0B0F17]'
                  : 'border-transparent text-[#0B0F17]/50 hover:text-[#0B0F17]'
              }`}
            >
              All
            </button>
            {categories.slice(0, 5).map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategorySlug(cat.slug)}
                className={`text-[12px] font-semibold uppercase tracking-[0.1em] pb-1.5 border-b-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  activeCategorySlug === cat.slug
                    ? 'border-[#FF4500] text-[#0B0F17]'
                    : 'border-transparent text-[#0B0F17]/50 hover:text-[#0B0F17]'
                }`}
              >
                {language === 'bn' && cat.nameBn ? cat.nameBn : cat.name}
              </button>
            ))}
          </div>
        </div>

        {productsLoading ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5 sm:gap-8">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="space-y-3">
                <div className="aspect-[4/5] bg-[#F5F4F0] animate-pulse" />
                <div className="h-3 w-1/3 bg-[#F5F4F0] animate-pulse" />
                <div className="h-4 w-3/4 bg-[#F5F4F0] animate-pulse" />
              </div>
            ))}
          </div>
        ) : featuredProducts.length === 0 ? (
          <div className="py-12 text-center space-y-3">
            <p className="text-sm text-[#0B0F17]/60">No items listed in this category yet.</p>
            <button
              type="button"
              onClick={() => setActiveCategorySlug('all')}
              className="text-xs font-bold uppercase tracking-[0.12em] text-[#FF4500] underline cursor-pointer"
            >
              Show All Products
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-10 sm:gap-x-6 lg:gap-x-8">
            {featuredProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}

        <div className="pt-2 flex justify-center sm:justify-end">
          <Link
            to={activeCategorySlug === 'all' ? '/shop' : `/shop?category=${activeCategorySlug}`}
            className="inline-flex items-center gap-2.5 h-12 px-7 border border-[#0B0F17] text-[#0B0F17] text-xs font-bold uppercase tracking-[0.14em] hover:bg-[#0B0F17] hover:text-white transition-colors"
          >
            <span>View Full Catalog ({products.length})</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </section>

      {/* 3. HIGH-CONTRAST OBSIDIAN DROP BAND */}
      {settings?.flashSaleActive !== false && dropProducts.length > 0 && (
        <section className="w-full bg-[#0B0F17] text-white py-16 sm:py-24">
          <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-10 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
            <div className="lg:col-span-4 space-y-6 lg:sticky lg:top-28">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#FF7A00]">
                Limited Drop
              </p>
              <h2 className="font-display text-3xl sm:text-5xl font-bold tracking-[-0.025em] leading-[1.02]">
                {t.flashSale}
              </h2>
              <p className="text-sm text-white/65 leading-relaxed max-w-sm">
                Short-run pricing on our highest-demand essentials. Once stock hits zero, prices return to retail.
              </p>

              {/* Giant architectural countdown */}
              <div className="flex items-baseline gap-3 pt-2 font-display tabular-nums">
                <div>
                  <span className="text-4xl sm:text-5xl font-bold tracking-tight">
                    {formatNumberLocale(Number(countdown.hours), bnNumbers).padStart(2, bnNumbers ? '০' : '0')}
                  </span>
                  <span className="block text-[10px] uppercase tracking-[0.16em] text-white/45 mt-1">Hours</span>
                </div>
                <span className="text-3xl text-[#FF4500] font-bold">:</span>
                <div>
                  <span className="text-4xl sm:text-5xl font-bold tracking-tight">
                    {formatNumberLocale(Number(countdown.mins), bnNumbers).padStart(2, bnNumbers ? '০' : '0')}
                  </span>
                  <span className="block text-[10px] uppercase tracking-[0.16em] text-white/45 mt-1">Mins</span>
                </div>
                <span className="text-3xl text-[#FF4500] font-bold">:</span>
                <div>
                  <span className="text-4xl sm:text-5xl font-bold tracking-tight text-[#FF7A00]">
                    {formatNumberLocale(Number(countdown.secs), bnNumbers).padStart(2, bnNumbers ? '০' : '0')}
                  </span>
                  <span className="block text-[10px] uppercase tracking-[0.16em] text-white/45 mt-1">Secs</span>
                </div>
              </div>

              {spotlightCoupon && (
                <div className="pt-5 border-t border-white/15 flex items-center justify-between gap-4 max-w-sm">
                  <div>
                    <p className="text-[10.5px] uppercase tracking-[0.14em] text-white/50">Extra Voucher</p>
                    <p className="font-mono text-sm font-bold text-white mt-0.5">
                      {spotlightCoupon.code}{' '}
                      <span className="text-[#FF7A00] font-sans font-semibold text-xs">
                        ·{' '}
                        {spotlightCoupon.type === 'percent'
                          ? `${spotlightCoupon.value}% off`
                          : `${formatBDT(spotlightCoupon.value, bnNumbers)} off`}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      collectCoupon(spotlightCoupon.code);
                      pushToast(`Voucher ${spotlightCoupon.code} saved for checkout`, 'success');
                    }}
                    className="h-9 px-4 text-[11px] font-bold uppercase tracking-[0.1em] border border-white/30 hover:bg-[#FF4500] hover:border-[#FF4500] transition-colors inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    {collectedCoupons.includes(spotlightCoupon.code) && <Check className="w-3 h-3" />}
                    <span>{collectedCoupons.includes(spotlightCoupon.code) ? 'Saved' : 'Claim'}</span>
                  </button>
                </div>
              )}

              <Link
                to="/shop?discounted=true"
                className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-white hover:text-[#FF7A00] pt-2 transition-colors"
              >
                <span>Shop All Markdowns</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-6">
              {dropProducts.map(({ product, flashPrice, soldPct }) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  flashPrice={flashPrice}
                  flashSoldPercent={soldPct}
                  dark
                />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 4. SUNLIT ARCHITECTURAL LOOKBOOK & LINE INDEX */}
      <section className="w-full bg-[#F5F4F0] border-t border-[#E8E5DF]">
        <div className="w-full max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 aspect-[16/10] lg:aspect-auto lg:min-h-[540px] overflow-hidden bg-[#E8E5DF]">
            <FallbackImage
              src={LOOKBOOK_IMG}
              alt="RODROW curated daily carry, linen apparel, and knit footwear"
              className="w-full h-full object-cover"
            />
          </div>

          <div className="lg:col-span-5 px-6 sm:px-10 lg:px-14 py-14 lg:py-20 flex flex-col justify-between gap-10">
            <div className="space-y-4">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#FF4500]">
                The RODROW Edit
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-[-0.025em] leading-[1.08] text-[#0B0F17]">
                Clean gear for commutes, focus, and daily wear.
              </h2>
              <p className="text-sm text-[#0B0F17]/65 leading-relaxed max-w-md">
                Every product is hand-checked at our Dhaka desk before dispatch—no clutter, no counterfeit listings, straightforward 7-day exchanges.
              </p>
            </div>

            <div className="divide-y divide-[#D9D5CD] border-t border-b border-[#D9D5CD]">
              {categoryIndexRows.map((cat, idx) => (
                <Link
                  key={cat.id}
                  to={`/shop?category=${cat.slug}`}
                  className="group flex items-center justify-between py-4 text-[#0B0F17] hover:text-[#FF4500] transition-colors"
                >
                  <div className="flex items-baseline gap-4">
                    <span className="font-mono text-xs text-[#0B0F17]/40 tabular-nums">
                      0{idx + 1}
                    </span>
                    <span className="font-display text-lg font-semibold tracking-tight">
                      {language === 'bn' && cat.nameBn ? cat.nameBn : cat.name}
                    </span>
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-[#0B0F17]/40 group-hover:text-[#FF4500] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
