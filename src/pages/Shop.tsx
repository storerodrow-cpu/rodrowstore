import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, SlidersHorizontal, Star, X } from 'lucide-react';
import { useCategories, useProducts } from '../hooks/useCatalog';
import { getDiscountPercent, getEffectivePrice } from '../lib/pricing';
import { ProductCard } from '../components/ProductCard';
import { SeoHead } from '../components/SeoHead';
import { useUiStore } from '../store/uiStore';
import { COPY } from '../lib/i18n';

const PAGE_SIZE = 12;

type PriceRange = 'all' | 'under-2000' | '2000-4000' | 'over-4000';
type SortMode = 'popular' | 'newest' | 'price-asc' | 'price-desc' | 'rating';

export default function Shop() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialCategory = searchParams.get('category') || 'all';
  const initialQuery = searchParams.get('q') || '';
  const initialSort = (searchParams.get('sort') as SortMode) || 'popular';
  const initialDiscounted = searchParams.get('discounted') === 'true';

  const { data: products = [], isLoading } = useProducts(false);
  const { data: categories = [] } = useCategories(false);
  const { language, addRecentSearch } = useUiStore();
  const t = COPY[language];

  const [queryText, setQueryText] = useState(initialQuery);
  const [selectedCategory, setSelectedCategory] = useState(initialCategory);
  const [selectedBrand, setSelectedBrand] = useState('all');
  const [priceRange, setPriceRange] = useState<PriceRange>('all');
  const [minRating, setMinRating] = useState<number>(0);
  const [discountedOnly, setDiscountedOnly] = useState(initialDiscounted);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sortMode, setSortMode] = useState<SortMode>(initialSort);
  const [page, setPage] = useState(1);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);

  useEffect(() => {
    const qParam = searchParams.get('q') || '';
    const catParam = searchParams.get('category') || 'all';
    const rawSort = searchParams.get('sort') as SortMode | null;
    const validSorts: SortMode[] = ['popular', 'newest', 'price-asc', 'price-desc', 'rating'];
    const sortParam: SortMode = rawSort && validSorts.includes(rawSort) ? rawSort : 'popular';
    const discParam = searchParams.get('discounted') === 'true';
    setQueryText(qParam);
    setSelectedCategory(catParam);
    setSortMode(sortParam);
    setDiscountedOnly(discParam);
    setPage(1);
  }, [searchParams]);

  const brands = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.brand) set.add(p.brand);
    });
    return Array.from(set);
  }, [products]);

  const activeCategoryObj = categories.find((c) => c.slug === selectedCategory);

  const handleCategoryChange = (slug: string) => {
    setSelectedCategory(slug);
    setPage(1);
    const next = new URLSearchParams(searchParams);
    if (slug === 'all') next.delete('category');
    else next.set('category', slug);
    setSearchParams(next, { replace: true });
  };

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();

    const list = products.filter((p) => {
      if (q) {
        const matchEn =
          p.name.toLowerCase().includes(q) ||
          p.categoryName.toLowerCase().includes(q) ||
          (p.brand?.toLowerCase().includes(q) ?? false);
        const matchBn = p.nameBn?.toLowerCase().includes(q) ?? false;
        if (!matchEn && !matchBn) return false;
      }
      if (selectedCategory !== 'all') {
        const matchesSlug = activeCategoryObj
          ? p.categoryId === activeCategoryObj.id || p.categoryName === activeCategoryObj.name
          : true;
        if (!matchesSlug) return false;
      }
      if (selectedBrand !== 'all' && p.brand !== selectedBrand) return false;
      if (discountedOnly && getDiscountPercent(p) <= 0) return false;
      if (inStockOnly && p.stock <= 0) return false;
      if (minRating > 0 && ((p.ratingCount ?? 0) === 0 || (p.ratingAvg ?? 0) < minRating)) return false;

      const price = getEffectivePrice(p);
      if (priceRange === 'under-2000' && price >= 2000) return false;
      if (priceRange === '2000-4000' && (price < 2000 || price > 4000)) return false;
      if (priceRange === 'over-4000' && price <= 4000) return false;
      return true;
    });

    if (sortMode === 'price-asc') return [...list].sort((a, b) => getEffectivePrice(a) - getEffectivePrice(b));
    if (sortMode === 'price-desc') return [...list].sort((a, b) => getEffectivePrice(b) - getEffectivePrice(a));
    if (sortMode === 'rating') {
      return [...list].sort((a, b) => {
        const ra = (a.ratingCount ?? 0) > 0 ? (a.ratingAvg ?? 0) : 0;
        const rb = (b.ratingCount ?? 0) > 0 ? (b.ratingAvg ?? 0) : 0;
        return rb - ra;
      });
    }
    if (sortMode === 'newest') return [...list].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return [...list].sort((a, b) => (b.soldCount ?? 0) - (a.soldCount ?? 0));
  }, [
    products,
    activeCategoryObj,
    queryText,
    selectedCategory,
    selectedBrand,
    priceRange,
    minRating,
    discountedOnly,
    inStockOnly,
    sortMode,
  ]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const activeFilterCount =
    (queryText.trim() ? 1 : 0) +
    (selectedCategory !== 'all' ? 1 : 0) +
    (selectedBrand !== 'all' ? 1 : 0) +
    (priceRange !== 'all' ? 1 : 0) +
    (minRating > 0 ? 1 : 0) +
    (discountedOnly ? 1 : 0) +
    (inStockOnly ? 1 : 0);

  const resetFilters = () => {
    setQueryText('');
    setSelectedBrand('all');
    setSelectedCategory('all');
    setPriceRange('all');
    setMinRating(0);
    setDiscountedOnly(false);
    setInStockOnly(false);
    setSortMode('popular');
    setPage(1);
    setSearchParams({}, { replace: true });
  };

  return (
    <div className="bg-white">
      <SeoHead title="Shop All Products – RODROW Bangladesh" canonicalPath="/shop" />

      {/* Warm Chalk Editorial Header Band */}
      <section className="w-full bg-[#F5F4F0] border-b border-[#E8E5DF]">
        <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-10 py-10 sm:py-14 flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#FF4500]">
              RODROW Storefront
            </p>
            <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-[-0.025em] text-[#0B0F17]">
              {activeCategoryObj
                ? language === 'bn' && activeCategoryObj.nameBn
                  ? activeCategoryObj.nameBn
                  : activeCategoryObj.name
                : 'All Products'}
            </h1>
            <p className="text-xs sm:text-sm text-[#0B0F17]/55 tabular-nums">
              Showing {filtered.length} {filtered.length === 1 ? 'item' : 'items'}
              {activeFilterCount > 0
                ? ` · ${activeFilterCount} filter${activeFilterCount === 1 ? '' : 's'} active`
                : ''}
            </p>
          </div>

          <div className="flex items-center gap-3 w-full md:w-auto">
            <div className="relative flex-1 md:w-80 border-b border-[#0B0F17]/30 focus-within:border-[#0B0F17]">
              <Search className="w-4 h-4 text-[#0B0F17]/45 absolute left-0 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={queryText}
                onChange={(e) => {
                  setQueryText(e.target.value);
                  setPage(1);
                }}
                onBlur={() => {
                  if (queryText.trim()) addRecentSearch(queryText.trim());
                }}
                placeholder={t.searchPlaceholder}
                aria-label="Filter products by keyword"
                className="w-full h-10 pl-7 pr-7 text-sm bg-transparent text-[#0B0F17] placeholder:text-[#0B0F17]/40 focus:outline-none"
              />
              {queryText && (
                <button
                  type="button"
                  onClick={() => setQueryText('')}
                  aria-label="Clear search"
                  className="absolute right-0 top-1/2 -translate-y-1/2 text-[#0B0F17]/50 hover:text-[#0B0F17] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setFilterSheetOpen(true)}
              className="lg:hidden h-10 px-4 rounded-lg bg-[#0B0F17] text-white text-xs font-semibold inline-flex items-center gap-2 shrink-0 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Filter</span>
            </button>
          </div>
        </div>
      </section>

      {/* Main Catalog Split: Left Sticky Rail + Wide Editorial Grid */}
      <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-10 py-10 sm:py-14 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
        {/* Desktop Sticky Filter Sidebar */}
        <aside className="hidden lg:block lg:col-span-3 sticky top-28 space-y-8 pr-4">
          <div className="space-y-3 border-b border-[#E8E5DF] pb-6">
            <div className="flex items-center justify-between">
              <h2 className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#0B0F17]">
                Category
              </h2>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-[11px] font-semibold text-[#FF4500] hover:underline cursor-pointer"
                >
                  Reset all
                </button>
              )}
            </div>
            <ul className="space-y-2 text-[13.5px]">
              <li>
                <button
                  type="button"
                  onClick={() => handleCategoryChange('all')}
                  className={`cursor-pointer transition-colors ${
                    selectedCategory === 'all'
                      ? 'font-bold text-[#FF4500]'
                      : 'text-[#0B0F17]/70 hover:text-[#0B0F17]'
                  }`}
                >
                  All Categories
                </button>
              </li>
              {categories.map((cat) => (
                <li key={cat.id}>
                  <button
                    type="button"
                    onClick={() => handleCategoryChange(cat.slug)}
                    className={`cursor-pointer transition-colors ${
                      selectedCategory === cat.slug
                        ? 'font-bold text-[#FF4500]'
                        : 'text-[#0B0F17]/70 hover:text-[#0B0F17]'
                    }`}
                  >
                    {language === 'bn' && cat.nameBn ? cat.nameBn : cat.name}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-3 border-b border-[#E8E5DF] pb-6">
            <h2 className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#0B0F17]">
              Price Range
            </h2>
            <div className="space-y-2 text-[13px]">
              {[
                { id: 'all', label: 'Any Price' },
                { id: 'under-2000', label: 'Under ৳2,000' },
                { id: '2000-4000', label: '৳2,000 – ৳4,000' },
                { id: 'over-4000', label: 'Over ৳4,000' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setPriceRange(opt.id as PriceRange);
                    setPage(1);
                  }}
                  className={`block cursor-pointer transition-colors ${
                    priceRange === opt.id
                      ? 'font-bold text-[#FF4500]'
                      : 'text-[#0B0F17]/70 hover:text-[#0B0F17]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {brands.length > 0 && (
            <div className="space-y-3 border-b border-[#E8E5DF] pb-6">
              <h2 className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#0B0F17]">
                Brand
              </h2>
              <select
                aria-label="Filter by brand"
                value={selectedBrand}
                onChange={(e) => {
                  setSelectedBrand(e.target.value);
                  setPage(1);
                }}
                className="w-full h-10 px-3 text-xs border border-[#E8E5DF] bg-white text-[#0B0F17] focus:outline-none focus:border-[#0B0F17]"
              >
                <option value="all">All Brands</option>
                {brands.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-3 border-b border-[#E8E5DF] pb-6">
            <h2 className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#0B0F17]">
              Rating
            </h2>
            <select
              aria-label="Filter by minimum rating"
              value={minRating}
              onChange={(e) => {
                setMinRating(Number(e.target.value));
                setPage(1);
              }}
              className="w-full h-10 px-3 text-xs border border-[#E8E5DF] bg-white text-[#0B0F17] focus:outline-none focus:border-[#0B0F17]"
            >
              <option value={0}>Any Rating</option>
              <option value={4}>4★ &amp; up</option>
              <option value={4.5}>4.5★ &amp; up</option>
            </select>
          </div>

          <div className="space-y-3 text-[13px]">
            <label className="flex items-center gap-2.5 cursor-pointer text-[#0B0F17]/80 hover:text-[#0B0F17]">
              <input
                type="checkbox"
                checked={discountedOnly}
                onChange={(e) => {
                  setDiscountedOnly(e.target.checked);
                  setPage(1);
                }}
                className="accent-[#FF4500]"
              />
              <span>On Sale Only</span>
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer text-[#0B0F17]/80 hover:text-[#0B0F17]">
              <input
                type="checkbox"
                checked={inStockOnly}
                onChange={(e) => {
                  setInStockOnly(e.target.checked);
                  setPage(1);
                }}
                className="accent-[#FF4500]"
              />
              <span>In Stock Only</span>
            </label>
          </div>
        </aside>

        {/* Right Product Grid Column */}
        <div className="lg:col-span-9 space-y-6">
          {/* Mobile horizontal category underline strip + Sort */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E8E5DF] pb-4">
            <div className="flex lg:hidden items-center gap-4 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => handleCategoryChange('all')}
                className={`text-xs font-semibold uppercase tracking-[0.08em] pb-1 border-b-2 whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedCategory === 'all' ? 'border-[#FF4500] text-[#0B0F17]' : 'border-transparent text-[#0B0F17]/50'
                }`}
              >
                All
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => handleCategoryChange(cat.slug)}
                  className={`text-xs font-semibold uppercase tracking-[0.08em] pb-1 border-b-2 whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedCategory === cat.slug ? 'border-[#FF4500] text-[#0B0F17]' : 'border-transparent text-[#0B0F17]/50'
                  }`}
                >
                  {language === 'bn' && cat.nameBn ? cat.nameBn : cat.name}
                </button>
              ))}
            </div>

            <p className="hidden lg:block text-xs text-[#0B0F17]/55 tabular-nums">
              Page {safePage} of {totalPages}
            </p>

            <div className="flex items-center gap-3 ml-auto">
              <span className="text-[11px] uppercase tracking-[0.12em] text-[#0B0F17]/45 font-semibold">
                Sort
              </span>
              <select
                aria-label="Sort products"
                value={sortMode}
                onChange={(e) => {
                  setSortMode(e.target.value as SortMode);
                  setPage(1);
                }}
                className="h-9 text-xs font-semibold bg-transparent border-b border-[#0B0F17]/25 text-[#0B0F17] focus:outline-none focus:border-[#0B0F17] cursor-pointer pr-2"
              >
                <option value="popular">Popularity</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
                <option value="rating">Top Rated</option>
                <option value="newest">Newest Arrivals</option>
              </select>
            </div>
          </div>

          {isLoading ? (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-x-3 gap-y-6 sm:gap-x-6 sm:gap-y-9">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div key={n} className="space-y-2.5">
                  <div className="aspect-square sm:aspect-[4/5] rounded-xl bg-[#F5F4F0] animate-pulse" />
                  <div className="h-3 w-1/3 rounded bg-[#F5F4F0] animate-pulse" />
                  <div className="h-4 w-3/4 rounded bg-[#F5F4F0] animate-pulse" />
                </div>
              ))}
            </div>
          ) : paginated.length === 0 ? (
            <div className="rounded-2xl bg-[#F7F6F2] p-12 text-center space-y-4">
              <p className="font-display text-xl font-bold text-[#0B0F17]">No products match your filters</p>
              <p className="text-xs text-[#0B0F17]/60">Try clearing your search or picking another category.</p>
              <button
                type="button"
                onClick={resetFilters}
                className="h-10 px-6 rounded-lg bg-[#0B0F17] text-white text-xs font-semibold cursor-pointer hover:bg-[#FF4500] transition-colors"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-x-3 gap-y-6 sm:gap-x-6 sm:gap-y-9">
              {paginated.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          )}

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-4 pt-8 border-t border-[#E8E5DF]">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="h-10 px-5 rounded-lg border border-[#0B0F17] text-xs font-semibold text-[#0B0F17] hover:bg-[#0B0F17] hover:text-white disabled:opacity-30 transition-colors cursor-pointer"
              >
                Previous
              </button>
              <span className="text-xs font-mono tabular-nums text-[#0B0F17]/65">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="h-10 px-5 rounded-lg border border-[#0B0F17] text-xs font-semibold text-[#0B0F17] hover:bg-[#0B0F17] hover:text-white disabled:opacity-30 transition-colors cursor-pointer"
              >
                Next
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Mobile Bottom Sheet Filters */}
      {filterSheetOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex items-end bg-black/55" role="dialog" aria-modal="true">
          <div className="w-full bg-white p-6 space-y-5 animate-slide-up safe-bottom">
            <div className="flex items-center justify-between border-b border-[#E8E5DF] pb-3">
              <h2 className="font-display text-base font-bold text-[#0B0F17]">Filter Products</h2>
              <button
                type="button"
                onClick={() => setFilterSheetOpen(false)}
                aria-label="Close filter sheet"
                className="p-1 text-[#0B0F17]/50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div className="space-y-1.5">
                <label className="font-bold uppercase tracking-[0.1em] text-[#0B0F17]/60">Price Range</label>
                <select
                  value={priceRange}
                  onChange={(e) => setPriceRange(e.target.value as PriceRange)}
                  className="w-full h-11 border border-[#E8E5DF] px-3 bg-white"
                >
                  <option value="all">All Prices</option>
                  <option value="under-2000">Under ৳2,000</option>
                  <option value="2000-4000">৳2,000 – ৳4,000</option>
                  <option value="over-4000">Over ৳4,000</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="font-bold uppercase tracking-[0.1em] text-[#0B0F17]/60">Brand</label>
                <select
                  value={selectedBrand}
                  onChange={(e) => setSelectedBrand(e.target.value)}
                  className="w-full h-11 border border-[#E8E5DF] px-3 bg-white"
                >
                  <option value="all">All Brands</option>
                  {brands.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="font-bold uppercase tracking-[0.1em] text-[#0B0F17]/60 flex items-center gap-1">
                  <Star className="w-3.5 h-3.5 text-[#FF4500]" /> Minimum Rating
                </label>
                <select
                  value={minRating}
                  onChange={(e) => setMinRating(Number(e.target.value))}
                  className="w-full h-11 border border-[#E8E5DF] px-3 bg-white"
                >
                  <option value={0}>Any Rating</option>
                  <option value={4}>4★ &amp; up</option>
                  <option value={4.5}>4.5★ &amp; up</option>
                </select>
              </div>

              <div className="flex items-center gap-6 pt-1">
                <label className="inline-flex items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={discountedOnly}
                    onChange={(e) => setDiscountedOnly(e.target.checked)}
                    className="accent-[#FF4500]"
                  />
                  <span>On Sale</span>
                </label>
                <label className="inline-flex items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={inStockOnly}
                    onChange={(e) => setInStockOnly(e.target.checked)}
                    className="accent-[#FF4500]"
                  />
                  <span>In Stock</span>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  resetFilters();
                  setFilterSheetOpen(false);
                }}
                className="h-11 border border-[#0B0F17] text-xs font-bold uppercase tracking-[0.1em] text-[#0B0F17]"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setFilterSheetOpen(false)}
                className="h-11 bg-[#FF4500] text-white text-xs font-bold uppercase tracking-[0.1em]"
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
