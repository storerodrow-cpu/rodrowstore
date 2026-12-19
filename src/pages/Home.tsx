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

    if (items.length > 0) return items.slice(0, 4);
    return products.slice(0, 4).map((p, idx) => ({
      product: p,
      flashPrice: p.salePrice || p.price,
      soldPct: 68 + idx * 7,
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

      {/* 1. COMPACT 16:9 MOBILE / WIDE DESKTOP CAMPAIGN BANNER */}
      <section className="w-full max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-10 pt-3 sm:pt-5">
        <div
          className="relative w-full aspect-[16/9] sm:aspect-[21/9] lg:max-h-[460px] rounded-2xl bg-[#0B0F17] text-white overflow-hidden flex items-center"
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
          <FallbackImage
            src={activeSlide.image}
            alt={activeSlide.title}
            loading="eager"
            className="absolute inset-0 w-full h-full object-cover object-right"
          />

          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#0B0F17]/92 via-[#0B0F17]/68 to-[#0B0F17]/15"
          />

          <div className="relative z-10 w-full px-4 sm:px-8 lg:px-12 py-4 sm:py-8">
            <div className="max-w-[78%] sm:max-w-xl space-y-1.5 sm:space-y-4">
              {activeSlide.badge && (
                <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-[0.14em] text-[#FF7A00]">
                  {activeSlide.badge}
                </p>
              )}
              <h1 className="font-display font-bold text-lg sm:text-4xl lg:text-5xl leading-[1.08] tracking-[-0.02em] text-white line-clamp-2">
                {activeSlide.title}
              </h1>
              <p className="hidden sm:block text-sm lg:text-base text-white/80 leading-relaxed max-w-md line-clamp-2">
                {activeSlide.subtitle}
              </p>

              <div className="flex flex-wrap items-center gap-2.5 pt-1 sm:pt-2">
                <Link
                  to={activeSlide.link || '/shop'}
                  className="inline-flex items-center gap-1.5 h-8 sm:h-11 px-3.5 sm:px-6 rounded-lg bg-[#FF4500] text-white text-[11px] sm:text-xs font-semibold hover:bg-[#DC3B00] transition-colors whitespace-nowrap shrink-0"
                >
                  <span>{activeSlide.ctaText || 'Shop Now'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <Link
                  to="/track"
                  className="hidden sm:inline-flex items-center h-11 px-5 rounded-lg border border-white/30 text-white text-xs font-semibold hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
                >
                  {t.trackOrder}
                </Link>
              </div>
            </div>
          </div>

          {slides.length > 1 && (
            <div className="absolute bottom-3 right-3 sm:bottom-5 sm:right-5 z-10 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSlideIndex((i) => (i - 1 + slides.length) % slides.length)}
                aria-label="Previous slide"
                className="w-7 h-7 sm:w-9 sm:h-9 rounded-full bg-black/45 border border-white/20 text-white flex items-center justify-center hover:bg-black/70 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-[10px] sm:text-[11px] font-mono tabular-nums text-white/85 px-1.5">
                {slideIndex + 1}/{slides.length}
              </span>
              <button
                type="button"
                onClick={() => setSlideIndex((i) => (i + 1) % slides.length)}
                aria-label="Next slide"
                className="w-7 h-7 sm:w-9 sm:h-9 rounded-full bg-black/45 border border-white/20 text-white flex items-center justify-center hover:bg-black/70 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {/* Compact Single-Strip Store Assurances */}
        <div className="mt-2.5 sm:mt-3 rounded-xl bg-[#F7F6F2] border border-[#EAE7E1] px-3.5 sm:px-5 py-2.5 grid grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-1.5 text-[11px] sm:text-xs text-[#0B0F17]/75">
          <div className="flex items-center gap-2 min-w-0">
            <Truck className="w-3.5 h-3.5 text-[#FF4500] shrink-0" />
            <span className="truncate">
              Dhaka {formatBDT(settings?.dhakaDeliveryCharge ?? 60, bnNumbers)} · BD {formatBDT(settings?.outsideDhakaDeliveryCharge ?? 120, bnNumbers)}
            </span>
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <Smartphone className="w-3.5 h-3.5 text-[#FF4500] shrink-0" />
            <span className="truncate">bKash, Nagad, Upay &amp; COD</span>
          </div>
          <div className="hidden lg:flex items-center gap-2 min-w-0">
            <ShieldCheck className="w-3.5 h-3.5 text-[#FF4500] shrink-0" />
            <span className="truncate">Quality Checked Before Dispatch</span>
          </div>
          <div className="hidden lg:flex items-center gap-2 min-w-0">
            <RotateCcw className="w-3.5 h-3.5 text-[#FF4500] shrink-0" />
            <span className="truncate">7-Day Simple Exchange</span>
          </div>
        </div>
      </section>

      {/* 2. FLASH DEALS — PROMINENTLY PLACED RIGHT BELOW HERO */}
      {settings?.flashSaleActive !== false && dropProducts.length > 0 && (
        <section className="w-full max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-10 pt-6 sm:pt-10 pb-4">
          <div className="rounded-2xl bg-[#F7F6F2] border border-[#EAE7E1] p-4 sm:p-6 lg:p-8 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                <div>
                  <h2 className="font-display text-xl sm:text-3xl font-bold tracking-[-0.02em] text-[#0B0F17]">
                    {t.flashSale}
                  </h2>
                </div>

                {/* Compact clean tabular countdown */}
                <div className="inline-flex items-center gap-1 font-mono text-xs sm:text-sm font-bold tabular-nums">
                  <span className="px-2 py-1 rounded-md bg-[#0B0F17] text-white">
                    {formatNumberLocale(Number(countdown.hours), bnNumbers).padStart(2, bnNumbers ? '০' : '0')}
                  </span>
                  <span className="text-[#FF4500]">:</span>
                  <span className="px-2 py-1 rounded-md bg-[#0B0F17] text-white">
                    {formatNumberLocale(Number(countdown.mins), bnNumbers).padStart(2, bnNumbers ? '০' : '0')}
                  </span>
                  <span className="text-[#FF4500]">:</span>
                  <span className="px-2 py-1 rounded-md bg-[#FF4500] text-white">
                    {formatNumberLocale(Number(countdown.secs), bnNumbers).padStart(2, bnNumbers ? '০' : '0')}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                {spotlightCoupon && (
                  <button
                    type="button"
                    onClick={() => {
                      collectCoupon(spotlightCoupon.code);
                      pushToast(`Voucher ${spotlightCoupon.code} saved for checkout`, 'success');
                    }}
                    className="h-8 sm:h-9 px-3 rounded-lg bg-white border border-[#DCD8CF] text-[11px] font-semibold text-[#0B0F17] hover:border-[#FF4500] hover:text-[#FF4500] transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    {collectedCoupons.includes(spotlightCoupon.code) && (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    )}
                    <span className="font-mono">{spotlightCoupon.code}</span>
                    <span className="text-[#FF4500]">
                      {collectedCoupons.includes(spotlightCoupon.code) ? 'Saved' : 'Claim'}
                    </span>
                  </button>
                )}

                <Link
                  to="/shop?discounted=true"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B0F17] hover:text-[#FF4500] transition-colors whitespace-nowrap shrink-0"
                >
                  <span>See All</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
              {dropProducts.map(({ product, flashPrice, soldPct }) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  flashPrice={flashPrice}
                  flashSoldPercent={soldPct}
                />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 3. SELECTED ESSENTIALS — CLEAN FILTERABLE CATALOG */}
      <section className="w-full max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-10 py-8 sm:py-14 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#EAE7E1] pb-4">
          <div className="space-y-1">
            <h2 className="font-display text-xl sm:text-3xl font-bold tracking-[-0.02em] text-[#0B0F17]">
              Selected Essentials
            </h2>
            <p className="text-xs sm:text-sm text-[#0B0F17]/55">
              Curated everyday tech, carry, and apparel ready to ship across Bangladesh.
            </p>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            <button
              type="button"
              onClick={() => setActiveCategorySlug('all')}
              className={`h-8 px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                activeCategorySlug === 'all'
                  ? 'bg-[#0B0F17] text-white'
                  : 'bg-[#F5F4F0] text-[#0B0F17]/70 hover:text-[#0B0F17]'
              }`}
            >
              All
            </button>
            {categories.slice(0, 5).map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategorySlug(cat.slug)}
                className={`h-8 px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  activeCategorySlug === cat.slug
                    ? 'bg-[#0B0F17] text-white'
                    : 'bg-[#F5F4F0] text-[#0B0F17]/70 hover:text-[#0B0F17]'
                }`}
              >
                {language === 'bn' && cat.nameBn ? cat.nameBn : cat.name}
              </button>
            ))}
          </div>
        </div>

        {productsLoading ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="space-y-2.5">
                <div className="aspect-square sm:aspect-[4/5] rounded-xl bg-[#F5F4F0] animate-pulse" />
                <div className="h-3 w-1/3 rounded bg-[#F5F4F0] animate-pulse" />
                <div className="h-4 w-3/4 rounded bg-[#F5F4F0] animate-pulse" />
              </div>
            ))}
          </div>
        ) : featuredProducts.length === 0 ? (
          <div className="py-10 text-center space-y-3 rounded-xl bg-[#F7F6F2]">
            <p className="text-sm text-[#0B0F17]/60">No items listed in this category yet.</p>
            <button
              type="button"
              onClick={() => setActiveCategorySlug('all')}
              className="text-xs font-semibold text-[#FF4500] underline cursor-pointer"
            >
              Show All Products
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-3 gap-y-6 sm:gap-x-6 sm:gap-y-9">
            {featuredProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}

        <div className="pt-2 flex justify-center sm:justify-end">
          <Link
            to={activeCategorySlug === 'all' ? '/shop' : `/shop?category=${activeCategorySlug}`}
            className="inline-flex items-center gap-2 h-10 sm:h-11 px-6 rounded-lg border border-[#0B0F17] text-[#0B0F17] text-xs font-semibold hover:bg-[#0B0F17] hover:text-white transition-colors"
          >
            <span>Browse Full Catalog ({products.length})</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </section>

      {/* 4. CURATED CATEGORIES & LOOKBOOK */}
      <section className="w-full max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-10 pb-12 sm:pb-16">
        <div className="rounded-2xl bg-[#F7F6F2] border border-[#EAE7E1] overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-6 aspect-[16/9] lg:aspect-auto lg:min-h-[420px] overflow-hidden bg-[#E8E5DF]">
            <FallbackImage
              src={LOOKBOOK_IMG}
              alt="RODROW curated daily carry, linen apparel, and knit footwear"
              className="w-full h-full object-cover"
            />
          </div>

          <div className="lg:col-span-6 px-5 sm:px-8 lg:px-12 py-8 lg:py-12 flex flex-col justify-between gap-6">
            <div className="space-y-2.5">
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#FF4500]">
                The RODROW Edit
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.02em] leading-tight text-[#0B0F17]">
                Clean gear for commutes, focus, and daily wear.
              </h2>
              <p className="text-xs sm:text-sm text-[#0B0F17]/65 leading-relaxed max-w-md">
                Every product is checked at our Dhaka desk before dispatch—straightforward 7-day exchanges and fast nationwide delivery.
              </p>
            </div>

            <div className="divide-y divide-[#DFDCD4] border-t border-b border-[#DFDCD4]">
              {categoryIndexRows.map((cat, idx) => (
                <Link
                  key={cat.id}
                  to={`/shop?category=${cat.slug}`}
                  className="group flex items-center justify-between py-3.5 text-[#0B0F17] hover:text-[#FF4500] transition-colors"
                >
                  <div className="flex items-baseline gap-3.5">
                    <span className="font-mono text-xs text-[#0B0F17]/40 tabular-nums">
                      0{idx + 1}
                    </span>
                    <span className="font-display text-base sm:text-lg font-semibold tracking-tight">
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
