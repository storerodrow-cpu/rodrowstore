import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Clock, Globe, Menu, Search, ShoppingBag, TrendingUp, X } from 'lucide-react';
import { useCartStore } from '../store/cartStore';
import { useUiStore } from '../store/uiStore';
import { useStoreSettings } from '../hooks/useSettings';
import { useProducts } from '../hooks/useCatalog';
import { useAuth } from '../hooks/useAuth';
import { COPY } from '../lib/i18n';
import { formatNumberLocale } from '../lib/format';
import { PWAInstallButton } from './PWAInstallButton';

const LOGO_URL = '/assets/aistudio/file_00000000bf4882088cee1e8f7fdd0062_688f9ab9.png';
const TRENDING_TERMS = ['Smartwatch', 'ANC Earbuds', 'Backpack', 'Linen Shirt', 'Sneakers'];

export function Navbar() {
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [popping, setPopping] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);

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
    const onDocClick = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const suggestions = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return [];
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.nameBn && p.nameBn.toLowerCase().includes(q)) ||
          p.categoryName.toLowerCase().includes(q) ||
          (p.brand && p.brand.toLowerCase().includes(q)),
      )
      .slice(0, 5);
  }, [products, searchText]);

  const submitSearch = (term: string) => {
    const clean = term.trim();
    setSearchFocused(false);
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

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `text-xs sm:text-[13px] font-semibold whitespace-nowrap shrink-0 transition-colors py-1 border-b-2 ${
      isActive
        ? 'text-[#FF5500] border-[#FF5500]'
        : 'text-[#081B33]/80 border-transparent hover:text-[#081B33] hover:border-slate-300'
    }`;

  return (
    <>
      {settings?.promoBannerActive && !promoDismissed && settings.promoBannerText && (
        <div className="bg-[#081B33] text-white text-[11px] py-1 px-4 safe-top">
          <div className="max-w-6xl mx-auto flex items-center justify-between gap-2">
            <p className="font-medium leading-snug line-clamp-1">{settings.promoBannerText}</p>
            <button
              type="button"
              onClick={dismissPromo}
              aria-label="Dismiss announcement"
              className="text-white/75 hover:text-white min-w-[28px] min-h-[28px] flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <header
        className={`sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200/90 ${
          !(settings?.promoBannerActive && !promoDismissed && settings.promoBannerText) ? 'safe-top' : ''
        }`}
      >
        <div className="max-w-6xl mx-auto px-3 sm:px-6 py-2 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <Link
              to="/"
              className="flex items-center shrink-0 whitespace-nowrap min-h-[40px]"
              aria-label="RODROW Home"
            >
              <img src={LOGO_URL} alt="RODROW" className="h-6 sm:h-7 w-auto object-contain" />
            </Link>

            {/* Sticky Search Bar (Desktop inline, Mobile full-width below) */}
            <div ref={searchBoxRef} className="hidden md:block relative flex-1 max-w-md mx-2">
              <form onSubmit={handleSearchForm} className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchText}
                  onFocus={() => setSearchFocused(true)}
                  onChange={(e) => {
                    setSearchText(e.target.value);
                    setSearchFocused(true);
                  }}
                  placeholder={t.searchPlaceholder}
                  aria-label="Search store products"
                  className="w-full h-9 pl-8 pr-16 text-xs rounded-lg border border-slate-300 bg-slate-50/70 focus:bg-white focus:outline-none focus:border-[#FF5500]"
                />
                <button
                  type="submit"
                  className="absolute right-1 top-1 h-7 px-2.5 rounded-md bg-[#FF5500] text-white text-[11px] font-semibold hover:bg-[#E04800] cursor-pointer"
                >
                  Search
                </button>
              </form>

              {searchFocused && (
                <div className="absolute top-10 inset-x-0 bg-white border border-slate-200 rounded-xl shadow-xl p-3 z-50 space-y-2.5">
                  {searchText.trim() ? (
                    suggestions.length > 0 ? (
                      <div className="space-y-1">
                        <p className="text-[10px] font-semibold uppercase text-slate-400">Suggestions</p>
                        {suggestions.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              setSearchFocused(false);
                              addRecentSearch(p.name);
                              navigate(`/product/${p.slug}`);
                            }}
                            className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-slate-50 flex items-center justify-between gap-2 text-xs text-[#081B33] cursor-pointer"
                          >
                            <span className="truncate font-medium">{language === 'bn' && p.nameBn ? p.nameBn : p.name}</span>
                            <span className="text-[11px] text-slate-400 shrink-0">{p.categoryName}</span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500 py-1">Press Enter to search &ldquo;{searchText}&rdquo;</p>
                    )
                  ) : (
                    <>
                      {recentSearches.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-400">
                              <Clock className="w-3 h-3" /> Recent
                            </span>
                            <button
                              type="button"
                              onClick={clearRecentSearches}
                              className="text-[10px] text-slate-400 hover:text-red-500 cursor-pointer"
                            >
                              Clear
                            </button>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {recentSearches.map((term) => (
                              <button
                                key={term}
                                type="button"
                                onClick={() => {
                                  setSearchText(term);
                                  submitSearch(term);
                                }}
                                className="px-2 py-1 rounded-md bg-slate-100 text-[11px] text-[#081B33] hover:bg-slate-200 cursor-pointer"
                              >
                                {term}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-400">
                          <TrendingUp className="w-3 h-3 text-[#FF5500]" /> Trending
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {TRENDING_TERMS.map((term) => (
                            <button
                              key={term}
                              type="button"
                              onClick={() => {
                                setSearchText(term);
                                submitSearch(term);
                              }}
                              className="px-2 py-1 rounded-md bg-orange-50 text-[11px] font-medium text-[#FF5500] hover:bg-orange-100 cursor-pointer"
                            >
                              {term}
                            </button>
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            <nav className="hidden lg:flex items-center gap-5" aria-label="Main navigation">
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

            <div className="flex items-center gap-1.5 shrink-0">
              <PWAInstallButton compact />

              <button
                type="button"
                onClick={toggleLanguage}
                aria-label="Toggle language"
                className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-[#081B33] hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
              >
                <Globe className="w-3.5 h-3.5 text-[#FF5500]" />
                <span>{language === 'en' ? 'বাং' : 'EN'}</span>
              </button>

              {language === 'bn' && (
                <button
                  type="button"
                  onClick={toggleBnNumbers}
                  aria-label="Toggle Bangla numerals"
                  title="Toggle 123 / ১২৩ numerals"
                  className="hidden sm:inline-flex h-9 px-2 rounded-lg border border-slate-200 bg-white text-[11px] font-mono font-semibold text-[#081B33] hover:bg-slate-50 items-center cursor-pointer"
                >
                  {bnNumbers ? '১২৩' : '123'}
                </button>
              )}

              <button
                type="button"
                onClick={openDrawer}
                aria-label={`Open shopping bag (${itemCount} items)`}
                className={`inline-flex items-center gap-1.5 h-9 sm:h-10 px-3 rounded-lg bg-[#081B33] text-white text-xs font-semibold hover:bg-[#102A4C] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  popping ? 'animate-cart-pop' : ''
                }`}
              >
                <ShoppingBag className="w-4 h-4 text-[#FF5500]" />
                <span className="hidden sm:inline">{t.cart}</span>
                <span className="tabular-nums font-mono text-[11px] bg-[#FF5500] text-white px-1.5 py-0.5 rounded">
                  {formatNumberLocale(itemCount, bnNumbers)}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                aria-expanded={mobileMenuOpen}
                className="md:hidden w-9 h-9 flex items-center justify-center rounded-lg border border-slate-200 text-[#081B33] hover:bg-slate-50 cursor-pointer"
              >
                {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Mobile Sticky Compact Search Bar */}
          <form onSubmit={handleSearchForm} className="md:hidden relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder={t.searchPlaceholder}
              aria-label="Search products on mobile"
              className="w-full h-9 pl-8 pr-16 text-xs rounded-lg border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:border-[#FF5500]"
            />
            <button
              type="submit"
              className="absolute right-1 top-1 h-7 px-2.5 rounded-md bg-[#FF5500] text-white text-[11px] font-semibold cursor-pointer"
            >
              Search
            </button>
          </form>
        </div>

        {mobileMenuOpen && (
          <nav
            className="md:hidden border-t border-slate-200 bg-white px-4 py-2.5 flex flex-col gap-1"
            aria-label="Mobile navigation"
          >
            <NavLink to="/" end onClick={() => setMobileMenuOpen(false)} className="h-10 flex items-center px-3 rounded-lg text-xs font-semibold text-[#081B33] hover:bg-slate-50">
              {t.home}
            </NavLink>
            <NavLink to="/shop" onClick={() => setMobileMenuOpen(false)} className="h-10 flex items-center px-3 rounded-lg text-xs font-semibold text-[#081B33] hover:bg-slate-50">
              {t.shop}
            </NavLink>
            <NavLink to="/track" onClick={() => setMobileMenuOpen(false)} className="h-10 flex items-center px-3 rounded-lg text-xs font-semibold text-[#081B33] hover:bg-slate-50">
              {t.trackOrder}
            </NavLink>
            <NavLink to="/cart" onClick={() => setMobileMenuOpen(false)} className="h-10 flex items-center px-3 rounded-lg text-xs font-semibold text-[#081B33] hover:bg-slate-50">
              {t.cart}
            </NavLink>
            <NavLink to="/account" onClick={() => setMobileMenuOpen(false)} className="h-10 flex items-center px-3 rounded-lg text-xs font-semibold text-[#081B33] hover:bg-slate-50">
              {t.account}
            </NavLink>
            {isAdmin && (
              <NavLink to="/admin" onClick={() => setMobileMenuOpen(false)} className="h-10 flex items-center px-3 rounded-lg text-xs font-semibold text-[#FF5500] hover:bg-orange-50">
                Admin Console
              </NavLink>
            )}
          </nav>
        )}
      </header>
    </>
  );
}
