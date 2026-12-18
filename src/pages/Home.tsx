import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Flame,
  ShieldCheck,
  Smartphone,
  TicketPercent,
  Truck,
  Undo2,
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

function useCountdown(targetIso: string | undefined) {
  const [remaining, setRemaining] = useState(() => {
    const ms = targetIso ? Math.max(0, Date.parse(targetIso) - Date.now()) : 3600 * 1000 * 8;
    return Number.isNaN(ms) ? 0 : ms;
  });

  useEffect(() => {
    const tick = () => {
      const ms = targetIso ? Math.max(0, Date.parse(targetIso) - Date.now()) : 0;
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

  // Auto-sliding & swipeable Hero Slider
  const slides = useMemo(() => {
    const heroBanners = banners.filter((b) => b.placement === 'hero' && b.active);
    if (heroBanners.length > 0) {
      return heroBanners.map((b) => ({
        id: b.id,
        badge: 'Official Store',
        title: b.title,
        subtitle: b.subtitle,
        ctaText: 'Shop Now',
        image: b.image,
        link: b.link,
      }));
    }
    const configured = settings?.heroSlides?.filter((s) => s.active);
    if (configured && configured.length > 0) return configured;
    return [
      {
        id: 'default',
        badge: 'Bangladesh Everyday Essentials',
        title: settings?.heroTitle || 'Built for everyday speed and clean utility.',
        subtitle:
          settings?.heroSubtitle ||
          'Curated smart wearables, audio gear, minimalist carry, and tailored essentials delivered across 64 districts.',
        ctaText: settings?.heroCtaText || 'Shop Collection',
        image: settings?.heroImage || '/src/assets/images/hero_rodrow_flagship_1797511596464.jpg',
        link: '/shop',
      },
    ];
  }, [banners, settings]);

  const [slideIndex, setSlideIndex] = useState(0);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    if (slides.length <= 1) return;
    const timer = setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % slides.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [slides.length]);

  const activeSlide = slides[slideIndex % slides.length] || slides[0];
  const countdown = useCountdown(settings?.flashSaleEndTime || flashSales[0]?.endsAt);

  // Flash sale matched products
  const flashSaleProducts = useMemo(() => {
    const items = flashSales
      .map((fs) => {
        const product = products.find((p) => p.id === fs.productId);
        if (!product) return null;
        const pct = fs.stockLimit > 0 ? Math.round((fs.soldCount / fs.stockLimit) * 100) : 70;
        return { product, flashPrice: fs.salePrice, soldPct: Math.min(98, Math.max(15, pct)) };
      })
      .filter((x): x is { product: (typeof products)[number]; flashPrice: number; soldPct: number } => Boolean(x));

    if (items.length > 0) return items;
    return products.slice(0, 4).map((p, idx) => ({
      product: p,
      flashPrice: p.salePrice || p.price,
      soldPct: 68 + idx * 7,
    }));
  }, [flashSales, products]);

  // Daily deals / trending carousel
  const trendingProducts = useMemo(() => {
    return [...products].sort((a, b) => (b.soldCount || 0) - (a.soldCount || 0)).slice(0, 8);
  }, [products]);

  // Infinite scroll Just For You grid
  const [visibleCount, setVisibleCount] = useState(6);
  const loadMoreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || visibleCount >= products.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((prev) => Math.min(products.length, prev + 4));
        }
      },
      { rootMargin: '140px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visibleCount, products.length]);

  const justForYouProducts = products.slice(0, visibleCount);

  return (
    <div className="space-y-7 sm:space-y-10 pb-10">
      <SeoHead
        title="RODROW – Everyday Tech & Apparel Store Bangladesh"
        description="Shop curated smart tech, audio gear, bags, and apparel across all 64 districts of Bangladesh with bKash, Nagad, Rocket, Upay & Cash on Delivery."
        canonicalPath="/"
      />

      {/* Section 1: Auto-Sliding & Swipeable Hero Banner Slider */}
      <section className="max-w-6xl mx-auto px-3 sm:px-6 pt-3 sm:pt-5">
        <div
          className="relative rounded-2xl overflow-hidden border border-slate-200 bg-[#081B33] text-white"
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
          <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
            <div className="order-1 lg:order-2 lg:col-span-6 aspect-[16/9] sm:aspect-[16/10] lg:aspect-auto lg:min-h-[340px] lg:h-full w-full overflow-hidden">
              <FallbackImage
                src={activeSlide.image}
                alt={activeSlide.title}
                loading="eager"
                className="w-full h-full object-cover"
              />
            </div>

            <div className="order-2 lg:order-1 lg:col-span-6 p-5 sm:p-8 lg:p-10 flex flex-col justify-center space-y-3 sm:space-y-4">
              {activeSlide.badge && (
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#FF8A00]">
                  {activeSlide.badge}
                </p>
              )}
              <h1 className="text-2xl sm:text-3xl lg:text-[34px] font-extrabold leading-[1.15] tracking-tight text-balance">
                {activeSlide.title}
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed line-clamp-2 max-w-lg">
                {activeSlide.subtitle}
              </p>
              <div className="flex items-center gap-2.5 pt-1">
                <Link
                  to={activeSlide.link || '/shop'}
                  className="inline-flex items-center gap-1.5 h-10 px-5 rounded-lg bg-[#FF5500] text-white text-xs sm:text-sm font-semibold hover:bg-[#E04800] transition-colors whitespace-nowrap shrink-0"
                >
                  <span>{activeSlide.ctaText || 'Shop Now'}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/track"
                  className="inline-flex items-center h-10 px-4 rounded-lg border border-white/25 bg-white/10 text-white text-xs sm:text-sm font-medium hover:bg-white/15 whitespace-nowrap shrink-0"
                >
                  {t.trackOrder}
                </Link>
              </div>
            </div>
          </div>

          {slides.length > 1 && (
            <>
              <div className="hidden sm:flex items-center gap-1.5 absolute bottom-3 right-3 z-10">
                <button
                  type="button"
                  onClick={() => setSlideIndex((i) => (i - 1 + slides.length) % slides.length)}
                  aria-label="Previous slide"
                  className="w-8 h-8 rounded-full bg-black/50 backdrop-blur-xs text-white flex items-center justify-center hover:bg-black/75 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setSlideIndex((i) => (i + 1) % slides.length)}
                  aria-label="Next slide"
                  className="w-8 h-8 rounded-full bg-black/50 backdrop-blur-xs text-white flex items-center justify-center hover:bg-black/75 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
              <div className="flex items-center justify-center gap-1.5 pb-2.5 lg:pb-0 lg:absolute lg:bottom-4 lg:left-10">
                {slides.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSlideIndex(idx)}
                    aria-label={`Slide ${idx + 1}`}
                    className={`h-1.5 rounded-full transition-all cursor-pointer ${
                      idx === slideIndex ? 'w-5 bg-[#FF5500]' : 'w-1.5 bg-white/40'
                    }`}
                  />
                ))}
              </div>
            </>
          )}
        </div>

        {/* Compact 4-item trust bar */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 mt-3">
          <div className="bg-white border border-slate-200/90 rounded-xl px-3.5 py-2.5 flex items-center gap-2.5">
            <Truck className="w-4 h-4 text-[#FF5500] shrink-0" />
            <span className="text-[11.5px] font-medium text-[#081B33] truncate">
              Dhaka {formatBDT(settings?.dhakaDeliveryCharge ?? 60, bnNumbers)} · Nationwide {formatBDT(settings?.outsideDhakaDeliveryCharge ?? 120, bnNumbers)}
            </span>
          </div>
          <div className="bg-white border border-slate-200/90 rounded-xl px-3.5 py-2.5 flex items-center gap-2.5">
            <Smartphone className="w-4 h-4 text-[#FF5500] shrink-0" />
            <span className="text-[11.5px] font-medium text-[#081B33] truncate">bKash, Nagad, Upay &amp; COD</span>
          </div>
          <div className="bg-white border border-slate-200/90 rounded-xl px-3.5 py-2.5 flex items-center gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#FF5500] shrink-0" />
            <span className="text-[11.5px] font-medium text-[#081B33] truncate">100% Authentic Warranty</span>
          </div>
          <div className="bg-white border border-slate-200/90 rounded-xl px-3.5 py-2.5 flex items-center gap-2.5">
            <Undo2 className="w-4 h-4 text-[#FF5500] shrink-0" />
            <span className="text-[11.5px] font-medium text-[#081B33] truncate">7-Day Easy Return</span>
          </div>
        </div>
      </section>

      {/* Section 2: Compact Horizontal Category Icon Row */}
      <section className="max-w-6xl mx-auto px-3 sm:px-6 space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm sm:text-base font-bold text-[#081B33]">{t.categories}</h2>
          <Link to="/shop" className="text-xs font-semibold text-[#FF5500] hover:underline">
            {t.browseAll}
          </Link>
        </div>

        <div className="flex items-center gap-3 overflow-x-auto no-scrollbar pb-1">
          {categories.map((cat) => (
            <Link
              key={cat.id}
              to={`/shop?category=${cat.slug}`}
              className="group shrink-0 flex flex-col items-center gap-1.5 w-[72px] sm:w-20 text-center"
            >
              <div className="w-13 h-13 sm:w-14 sm:h-14 rounded-full overflow-hidden border border-slate-200 bg-white shadow-xs group-hover:border-[#FF5500] transition-colors">
                <FallbackImage src={cat.image} alt={cat.name} className="w-full h-full object-cover" />
              </div>
              <span className="text-[11px] font-medium text-[#081B33] group-hover:text-[#FF5500] line-clamp-1">
                {language === 'bn' && cat.nameBn ? cat.nameBn : cat.name}
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* Section 3: Flash Sale with Countdown & Sold Progress Bar */}
      {(settings?.flashSaleActive !== false) && flashSaleProducts.length > 0 && (
        <section className="max-w-6xl mx-auto px-3 sm:px-6">
          <div className="bg-white border border-slate-200/90 rounded-2xl p-3.5 sm:p-5 space-y-3.5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex items-center gap-1 text-sm sm:text-base font-extrabold text-[#FF5500]">
                  <Flame className="w-4 h-4 fill-[#FF5500]" />
                  {t.flashSale}
                </span>
                <div className="flex items-center gap-1 text-xs font-mono font-bold tabular-nums">
                  <span className="px-1.5 py-0.5 rounded bg-[#081B33] text-white">
                    {formatNumberLocale(Number(countdown.hours), bnNumbers).padStart(2, bnNumbers ? '০' : '0')}
                  </span>
                  <span className="text-[#081B33]">:</span>
                  <span className="px-1.5 py-0.5 rounded bg-[#081B33] text-white">
                    {formatNumberLocale(Number(countdown.mins), bnNumbers).padStart(2, bnNumbers ? '০' : '0')}
                  </span>
                  <span className="text-[#081B33]">:</span>
                  <span className="px-1.5 py-0.5 rounded bg-[#FF5500] text-white">
                    {formatNumberLocale(Number(countdown.secs), bnNumbers).padStart(2, bnNumbers ? '০' : '0')}
                  </span>
                </div>
              </div>

              <Link to="/shop?discounted=true" className="text-xs font-semibold text-[#FF5500] hover:underline">
                Shop All Deals
              </Link>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {flashSaleProducts.slice(0, 4).map(({ product, flashPrice, soldPct }) => (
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

      {/* Section 4: Voucher / Coupon Strip */}
      {coupons.length > 0 && (
        <section className="max-w-6xl mx-auto px-3 sm:px-6 space-y-2.5">
          <div className="flex items-center gap-1.5 text-sm font-bold text-[#081B33]">
            <TicketPercent className="w-4 h-4 text-[#FF5500]" />
            <h2>Collect Vouchers</h2>
          </div>

          <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
            {coupons.map((coupon) => {
              const collected = collectedCoupons.includes(coupon.code);
              return (
                <div
                  key={coupon.code}
                  className="shrink-0 w-64 bg-white border border-dashed border-[#FF5500]/50 rounded-xl p-3 flex items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold font-mono text-[#081B33]">{coupon.code}</p>
                    <p className="text-[11px] font-semibold text-[#FF5500] truncate">
                      {coupon.type === 'percent' ? `${coupon.value}% OFF` : `${formatBDT(coupon.value, bnNumbers)} OFF`}
                    </p>
                    <p className="text-[10px] text-slate-500">Min. order {formatBDT(coupon.minOrder, bnNumbers)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      collectCoupon(coupon.code);
                      pushToast(`Voucher ${coupon.code} saved for checkout`, 'success');
                    }}
                    className={`h-8 px-3 rounded-lg text-[11px] font-semibold shrink-0 inline-flex items-center gap-1 cursor-pointer ${
                      collected
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-[#FF5500] text-white hover:bg-[#E04800]'
                    }`}
                  >
                    {collected && <Check className="w-3 h-3" />}
                    <span>{collected ? t.collected : t.collectVoucher}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Section 5: Daily Deals / Trending Horizontal Carousel */}
      <section className="max-w-6xl mx-auto px-3 sm:px-6 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm sm:text-base font-bold text-[#081B33]">{t.dailyDeals}</h2>
          <Link to="/shop?sort=popular" className="text-xs font-semibold text-[#FF5500] hover:underline">
            View All
          </Link>
        </div>

        <div className="flex gap-3 overflow-x-auto snap-x snap-mandatory no-scrollbar pb-1">
          {trendingProducts.map((product) => (
            <div key={product.id} className="shrink-0 w-[168px] sm:w-[220px] snap-start">
              <ProductCard product={product} />
            </div>
          ))}
        </div>
      </section>

      {/* Section 6: Official Brand / Mall Showcase */}
      <section className="max-w-6xl mx-auto px-3 sm:px-6 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <BadgeCheck className="w-4 h-4 text-[#FF5500]" />
            <h2 className="text-sm sm:text-base font-bold text-[#081B33]">{t.mallTitle}</h2>
          </div>
          <Link to="/shop" className="text-xs font-semibold text-[#FF5500] hover:underline">
            Official Stores
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
          {[
            { brand: 'RODROW Tech', cat: 'smart-tech', img: '/src/assets/images/product_smartwatch_pro_1797511595020.jpg', sub: 'Wearables & Kits' },
            { brand: 'RODROW Audio', cat: 'audio-gear', img: '/src/assets/images/product_earbuds_anc_1797511595438.jpg', sub: 'ANC Sound' },
            { brand: 'RODROW Carry', cat: 'carry-bags', img: '/src/assets/images/product_leather_backpack_1797511595364.jpg', sub: 'Commuter Packs' },
            { brand: 'RODROW Active', cat: 'footwear', img: '/src/assets/images/product_running_sneakers_1797511596085.jpg', sub: 'Footwear & Linen' },
          ].map((b) => (
            <Link
              key={b.brand}
              to={`/shop?category=${b.cat}`}
              className="group bg-white border border-slate-200/85 rounded-xl p-2.5 flex items-center gap-2.5 hover:border-[#FF5500]/50 transition-colors"
            >
              <div className="w-11 h-11 rounded-lg overflow-hidden bg-slate-100 shrink-0">
                <FallbackImage src={b.img} alt={b.brand} className="w-full h-full object-cover" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#081B33] group-hover:text-[#FF5500] truncate">{b.brand}</p>
                <p className="text-[11px] text-slate-500 truncate">{b.sub}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Section 7: Infinite Scroll "Just For You" Grid */}
      <section className="max-w-6xl mx-auto px-3 sm:px-6 space-y-3.5">
        <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
          <h2 className="text-sm sm:text-lg font-bold text-[#081B33]">{t.justForYou}</h2>
          <Link to="/shop" className="text-xs font-semibold text-[#081B33] hover:text-[#FF5500]">
            Full Catalog →
          </Link>
        </div>

        {productsLoading ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="aspect-square rounded-xl bg-slate-200/70 animate-pulse" />
            ))}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
              {justForYouProducts.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>

            {visibleCount < products.length && (
              <div ref={loadMoreRef} className="pt-2 flex justify-center">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => Math.min(products.length, prev + 6))}
                  className="h-10 px-6 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#081B33] hover:bg-slate-50 cursor-pointer"
                >
                  {t.loadMore}
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
