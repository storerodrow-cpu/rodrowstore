import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Clock, Globe, Megaphone, Menu, Search, ShoppingBag, TrendingUp, X } from 'lucide-react';
import { useCartStore } from '../store/cartStore';
import { useUiStore } from '../store/uiStore';
import { useStoreSettings } from '../hooks/useSettings';
import { useProducts } from '../hooks/useCatalog';
import { useAuth } from '../hooks/useAuth';
import { COPY } from '../lib/i18n';
import { formatBDT, formatNumberLocale } from '../lib/format';
import { getEffectivePrice } from '../lib/pricing';
import { parsePromoBanner } from '../lib/promoBanner';
import { FallbackImage } from './FallbackImage';
import { PWAInstallButton } from './PWAInstallButton';

const LOGO_URL = '/assets/aistudio/file_00000000bf4882088cee1e8f7fdd0062_688f9ab9.png';
const TRENDING_TERMS = ['Smartwatch', 'ANC Earbuds', 'Backpack', 'Linen Shirt', 'Sneakers'];

export function Navbar() {
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [popping, setPopping] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const items = useCartStore((s) => s.items);
  const lastAddedAt = useCartStore((s) => s.lastAddedAt);
  const openDrawer = useCartStore((s) => s.openDrawer);
  const {
    language,
    bnNumbers,
    promoDismissed,
    recentSearches,
    toggleLanguage,
    toggleBnNumbers,
    dismissPromo,
    addRecentSearch,
    clearRecentSearches,
  } = useUiStore();
  const { data: settings } = useStoreSettings();
  const { data: products = [] } = useProducts(false);
  const { isAdmin } = useAuth();

  const itemCount = items.reduce((acc, item) => acc + item.quantity, 0);
  const t = COPY[language];

  useEffect(() => {
    if (!lastAddedAt) return;
    setPopping(true);
    const id = setTimeout(() => setPopping(false), 380);
    return () => clearTimeout(id);
  }, [lastAddedAt]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (searchOpen) {
      const id = setTimeout(() => searchInputRef.current?.focus(), 60);
      return () => clearTimeout(id);
    }
  }, [searchOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setMobileMenuOpen(false);
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const suggestions = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return products.slice(0, 4);
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.nameBn && p.nameBn.toLowerCase().includes(q)) ||
          p.categoryName.toLowerCase().includes(q) ||
          (p.brand && p.brand.toLowerCase().includes(q)),
      )
      .slice(0, 6);
  }, [products, searchText]);

  const submitSearch = (term: string) => {
    const clean = term.trim();
    setSearchOpen(false);
    setMobileMenuOpen(false);
    if (clean) {
      addRecentSearch(clean);
      navigate(`/shop?q=${encodeURIComponent(clean)}`);
    } else {
      navigate('/shop');
    }
  };

  const handleSearchForm = (e: FormEvent) => {
    e.preventDefault();
    submitSearch(searchText);
  };

  const parsedPromo = parsePromoBanner(settings?.promoBannerText);
  const hasPromo = Boolean(settings?.promoBannerActive && !promoDismissed && parsedPromo.text);
  const isPromoAlert = parsedPromo.mode === 'alert';

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `relative text-[12px] font-semibold uppercase tracking-[0.12em] whitespace-nowrap shrink-0 transition-colors py-1 after:content-[''] after:absolute after:left-0 after:bottom-0 after:h-[2px] after:transition-all after:duration-200 ${
      isActive
        ? 'text-[#0B0F17] after:w-full after:bg-[#FF4500]'
        : 'text-[#0B0F17]/65 hover:text-[#0B0F17] after:w-0 hover:after:w-full after:bg-[#0B0F17]'
    }`;

  return (
    <>
      {hasPromo && (
        <div
          role={isPromoAlert ? 'alert' : 'region'}
          aria-label="Store announcement"
          className={`${
            isPromoAlert ? 'bg-[#FF4500] text-white' : 'bg-[#0B0F17] text-white/90'
          } text-[11px] h-8 px-4 flex items-center safe-top transition-colors`}
        >
          <div className="w-full max-w-[1440px] mx-auto flex items-center justify-between gap-3">
            <p className="font-medium tracking-[0.02em] line-clamp-1 flex items-center gap-1.5">
              {isPromoAlert && <Megaphone className="w-3.5 h-3.5 shrink-0" />}
              <span className="truncate">{parsedPromo.text}</span>
            </p>
            <button
              type="button"
              onClick={dismissPromo}
              aria-label="Dismiss announcement"
              className={`${
                isPromoAlert ? 'text-white/85 hover:text-white' : 'text-white/60 hover:text-white'
              } w-6 h-6 flex items-center justify-center shrink-0 cursor-pointer transition-colors`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <header
        className={`sticky top-0 z-40 transition-colors duration-200 ${
          scrolled
            ? 'bg-white/95 backdrop-blur-md border-b border-[#EAE7E1]'
            : 'bg-white border-b border-[#EAE7E1]'
        } ${!hasPromo ? 'safe-top' : ''}`}
      >
        <div className="w-full max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-10">
          <div className="h-14 sm:h-16 grid grid-cols-12 items-center gap-2 sm:gap-3">
            {/* Left: Brand Mark */}
            <div className="col-span-5 lg:col-span-3 flex items-center">
              <Link
                to="/"
                className="inline-flex items-center shrink-0 focus:outline-none"
                aria-label="RODROW Home"
              >
                <img src={LOGO_URL} alt="RODROW" className="h-5 sm:h-6 w-auto object-contain" />
              </Link>
            </div>

            {/* Center: Spacious Editorial Navigation */}
            <nav className="hidden lg:flex lg:col-span-6 items-center justify-center gap-8" aria-label="Main navigation">
              <NavLink to="/" end className={navLinkClass}>
                {t.home}
              </NavLink>
              <NavLink to="/shop" className={navLinkClass}>
                {t.shop}
              </NavLink>
              <NavLink to="/track" className={navLinkClass}>
                {t.trackOrder}
              </NavLink>
              <NavLink to="/account" className={navLinkClass}>
                {t.account}
              </NavLink>
              {isAdmin && (
                <NavLink to="/admin" className={navLinkClass}>
                  Admin
                </NavLink>
              )}
            </nav>

            {/* Right: Streamlined Utilities & Bag */}
            <div className="col-span-7 lg:col-span-3 flex items-center justify-end gap-1 sm:gap-2">
              <div className="hidden sm:flex">
                <PWAInstallButton compact />
              </div>

              <button
                type="button"
                onClick={() => setSearchOpen((v) => !v)}
                aria-label="Search store"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#0B0F17] hover:bg-[#F5F4F0] hover:text-[#FF4500] transition-colors cursor-pointer"
              >
                {searchOpen ? <X className="w-[18px] h-[18px]" /> : <Search className="w-[18px] h-[18px]" />}
              </button>

              <button
                type="button"
                onClick={toggleLanguage}
                aria-label="Toggle language"
                className="h-9 px-2 rounded-lg text-[11px] font-semibold uppercase text-[#0B0F17]/75 hover:bg-[#F5F4F0] hover:text-[#0B0F17] inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                <Globe className="w-3.5 h-3.5 text-[#FF4500]" />
                <span>{language === 'en' ? 'বাং' : 'EN'}</span>
              </button>

              {language === 'bn' && (
                <button
                  type="button"
                  onClick={toggleBnNumbers}
                  aria-label="Toggle Bangla numerals"
                  className="hidden sm:inline-flex h-9 px-2 rounded-lg text-[11px] font-mono font-semibold text-[#0B0F17]/75 hover:bg-[#F5F4F0] hover:text-[#0B0F17] items-center cursor-pointer"
                >
                  {bnNumbers ? '১২৩' : '123'}
                </button>
              )}

              <button
                type="button"
                onClick={openDrawer}
                aria-label={`Open shopping bag (${itemCount} items)`}
                className={`inline-flex items-center gap-1.5 h-9 px-3 sm:px-3.5 rounded-lg bg-[#0B0F17] text-white text-[11px] font-semibold hover:bg-[#FF4500] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  popping ? 'animate-cart-pop' : ''
                }`}
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t.cart}</span>
                <span className="tabular-nums font-mono text-[11px]">
                  ({formatNumberLocale(itemCount, bnNumbers)})
                </span>
              </button>

              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                aria-expanded={mobileMenuOpen}
                className="lg:hidden w-9 h-9 rounded-lg flex items-center justify-center text-[#0B0F17] hover:bg-[#F5F4F0] hover:text-[#FF4500] cursor-pointer"
              >
                {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
            </div>
          </div>
        </div>

        {/* Slide-down Editorial Search Panel */}
        {searchOpen && (
          <div className="border-t border-[#E8E5DF] bg-[#FFFFFF] shadow-xl">
            <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-10 py-6 space-y-5">
              <form onSubmit={handleSearchForm} className="flex items-center gap-3 border-b-2 border-[#0B0F17] pb-2.5">
                <Search className="w-5 h-5 text-[#0B0F17]/50 shrink-0" />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Search watches, earbuds, packs, shirts..."
                  aria-label="Search store products"
                  className="flex-1 text-base sm:text-xl font-display font-medium text-[#0B0F17] placeholder:text-[#0B0F17]/35 bg-transparent focus:outline-none"
                />
                {searchText && (
                  <button
                    type="button"
                    onClick={() => setSearchText('')}
                    className="text-xs font-medium text-[#0B0F17]/50 hover:text-[#0B0F17] cursor-pointer"
                  >
                    Clear
                  </button>
                )}
                <button
                  type="submit"
                  className="h-9 px-5 rounded-lg bg-[#0B0F17] text-white text-xs font-semibold hover:bg-[#FF4500] transition-colors cursor-pointer shrink-0"
                >
                  Search
                </button>
              </form>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-4 space-y-4">
                  <div className="space-y-2">
                    <p className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#0B0F17]/45">
                      <TrendingUp className="w-3.5 h-3.5 text-[#FF4500]" /> Trending Now
                    </p>
                    <div className="flex flex-wrap gap-x-4 gap-y-2">
                      {TRENDING_TERMS.map((term) => (
                        <button
                          key={term}
                          type="button"
                          onClick={() => {
                            setSearchText(term);
                            submitSearch(term);
                          }}
                          className="text-[13px] font-medium text-[#0B0F17] hover:text-[#FF4500] underline-offset-4 hover:underline cursor-pointer transition-colors"
                        >
                          {term}
                        </button>
                      ))}
                    </div>
                  </div>

                  {recentSearches.length > 0 && (
                    <div className="space-y-2 pt-3 border-t border-[#E8E5DF]">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#0B0F17]/45">
                          <Clock className="w-3.5 h-3.5" /> Recent
                        </span>
                        <button
                          type="button"
                          onClick={clearRecentSearches}
                          className="text-[11px] text-[#0B0F17]/50 hover:text-[#FF4500] cursor-pointer"
                        >
                          Clear
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                        {recentSearches.map((term) => (
                          <button
                            key={term}
                            type="button"
                            onClick={() => {
                              setSearchText(term);
                              submitSearch(term);
                            }}
                            className="text-xs font-medium text-[#0B0F17]/75 hover:text-[#FF4500] cursor-pointer"
                          >
                            {term}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="lg:col-span-8 space-y-2.5">
                  <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#0B0F17]/45">
                    {searchText.trim() ? `Matches for "${searchText.trim()}"` : 'Popular Picks'}
                  </p>
                  {suggestions.length === 0 ? (
                    <p className="text-sm text-[#0B0F17]/55 py-4">
                      No direct matches found. Press Enter to browse the full catalog.
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                      {suggestions.slice(0, 4).map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setSearchOpen(false);
                            addRecentSearch(p.name);
                            navigate(`/product/${p.slug}`);
                          }}
                          className="group text-left space-y-2 cursor-pointer"
                        >
                          <div className="aspect-[4/5] rounded-xl bg-[#F5F4F0] overflow-hidden border border-[#ECE9E2]">
                            <FallbackImage
                              src={p.images[0]}
                              alt={p.name}
                              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                          </div>
                          <div>
                            <p className="text-xs font-semibold text-[#0B0F17] group-hover:text-[#FF4500] line-clamp-1">
                              {language === 'bn' && p.nameBn ? p.nameBn : p.name}
                            </p>
                            <p className="text-xs font-mono tabular-nums text-[#0B0F17]/65 mt-0.5">
                              {formatBDT(getEffectivePrice(p), bnNumbers)}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Mobile Drawer Menu */}
        {mobileMenuOpen && (
          <nav
            className="lg:hidden border-t border-[#E8E5DF] bg-white px-5 py-4 flex flex-col divide-y divide-[#F0EEE9]"
            aria-label="Mobile navigation"
          >
            <NavLink to="/" end onClick={() => setMobileMenuOpen(false)} className="h-12 flex items-center text-sm font-display font-semibold tracking-wide text-[#0B0F17]">
              {t.home}
            </NavLink>
            <NavLink to="/shop" onClick={() => setMobileMenuOpen(false)} className="h-12 flex items-center text-sm font-display font-semibold tracking-wide text-[#0B0F17]">
              {t.shop}
            </NavLink>
            <NavLink to="/track" onClick={() => setMobileMenuOpen(false)} className="h-12 flex items-center text-sm font-display font-semibold tracking-wide text-[#0B0F17]">
              {t.trackOrder}
            </NavLink>
            <NavLink to="/cart" onClick={() => setMobileMenuOpen(false)} className="h-12 flex items-center text-sm font-display font-semibold tracking-wide text-[#0B0F17]">
              {t.cart}
            </NavLink>
            <NavLink to="/account" onClick={() => setMobileMenuOpen(false)} className="h-12 flex items-center text-sm font-display font-semibold tracking-wide text-[#0B0F17]">
              {t.account}
            </NavLink>
            {isAdmin && (
              <NavLink to="/admin" onClick={() => setMobileMenuOpen(false)} className="h-12 flex items-center text-sm font-display font-semibold tracking-wide text-[#FF4500]">
                Admin Console
              </NavLink>
            )}
          </nav>
        )}
      </header>
    </>
  );
}
