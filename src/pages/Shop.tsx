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
    const activeCat = categories.find((c) => c.slug === selectedCategory);

    const list = products.filter((p) => {
      if (q) {
        const matchEn = p.name.toLowerCase().includes(q) || p.categoryName.toLowerCase().includes(q) || (p.brand?.toLowerCase().includes(q) ?? false);
        const matchBn = p.nameBn?.toLowerCase().includes(q) ?? false;
        if (!matchEn && !matchBn) return false;
      }
      if (selectedCategory !== 'all') {
        const matchesSlug = activeCat ? p.categoryId === activeCat.id || p.categoryName === activeCat.name : true;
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
  }, [products, categories, queryText, selectedCategory, selectedBrand, priceRange, minRating, discountedOnly, inStockOnly, sortMode]);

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
    <div className="max-w-6xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-4">
      <SeoHead title="Shop All Products – RODROW Bangladesh" canonicalPath="/shop" />

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex items-baseline justify-between sm:block">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#081B33]">Shop Catalog</h1>
          <p className="text-xs text-slate-500 tabular-nums mt-0.5">
            {filtered.length} {filtered.length === 1 ? 'item' : 'items'}
            {activeFilterCount > 0 ? ` · ${activeFilterCount} filter${activeFilterCount === 1 ? '' : 's'} active` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-72">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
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
              className="w-full h-9 pl-8 pr-8 text-xs border border-slate-300 rounded-lg bg-white text-[#081B33] focus:outline-none focus:border-[#FF5500]"
            />
            {queryText && (
              <button
                type="button"
                onClick={() => setQueryText('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#081B33] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setFilterSheetOpen(true)}
            className="sm:hidden h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#081B33] inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#FF5500]" />
            <span>Filters</span>
          </button>
        </div>
      </div>

      {/* Category chips + Desktop Filters */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          <button
            type="button"
            onClick={() => handleCategoryChange('all')}
            className={`h-8 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              selectedCategory === 'all' ? 'bg-[#081B33] text-white' : 'bg-white border border-slate-200 text-slate-700'
            }`}
          >
            All Categories
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => handleCategoryChange(cat.slug)}
              className={`h-8 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                selectedCategory === cat.slug ? 'bg-[#081B33] text-white' : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              {language === 'bn' && cat.nameBn ? cat.nameBn : cat.name}
            </button>
          ))}
        </div>

        {/* Desktop filter toolbar */}
        <div className="hidden sm:flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl p-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by price range"
              value={priceRange}
              onChange={(e) => {
                setPriceRange(e.target.value as PriceRange);
                setPage(1);
              }}
              className="h-8 text-xs font-medium border border-slate-300 rounded-lg px-2.5 bg-white"
            >
              <option value="all">All Prices</option>
              <option value="under-2000">Under ৳2,000</option>
              <option value="2000-4000">৳2,000 – ৳4,000</option>
              <option value="over-4000">Over ৳4,000</option>
            </select>

            <select
              aria-label="Filter by brand"
              value={selectedBrand}
              onChange={(e) => {
                setSelectedBrand(e.target.value);
                setPage(1);
              }}
              className="h-8 text-xs font-medium border border-slate-300 rounded-lg px-2.5 bg-white"
            >
              <option value="all">All Brands</option>
              {brands.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>

            <select
              aria-label="Filter by minimum rating"
              value={minRating}
              onChange={(e) => {
                setMinRating(Number(e.target.value));
                setPage(1);
              }}
              className="h-8 text-xs font-medium border border-slate-300 rounded-lg px-2.5 bg-white"
            >
              <option value={0}>Any Rating</option>
              <option value={4}>4★ &amp; up</option>
              <option value={4.5}>4.5★ &amp; up</option>
            </select>

            <label className="inline-flex items-center gap-1.5 px-2.5 h-8 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={discountedOnly}
                onChange={(e) => {
                  setDiscountedOnly(e.target.checked);
                  setPage(1);
                }}
              />
              <span>On Sale</span>
            </label>

            <label className="inline-flex items-center gap-1.5 px-2.5 h-8 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={inStockOnly}
                onChange={(e) => {
                  setInStockOnly(e.target.checked);
                  setPage(1);
                }}
              />
              <span>In Stock</span>
            </label>
          </div>

          <div className="flex items-center gap-2">
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={resetFilters}
                className="h-8 px-2.5 text-xs font-semibold text-[#FF5500] hover:underline cursor-pointer"
              >
                Clear all
              </button>
            )}
            <select
              aria-label="Sort products"
              value={sortMode}
              onChange={(e) => {
                setSortMode(e.target.value as SortMode);
                setPage(1);
              }}
              className="h-8 text-xs font-semibold border border-slate-300 rounded-lg px-2.5 bg-white text-[#081B33]"
            >
              <option value="popular">Sort: Popularity</option>
              <option value="price-asc">Price: Low to High</option>
              <option value="price-desc">Price: High to Low</option>
              <option value="rating">Top Rated</option>
              <option value="newest">Newest Arrivals</option>
            </select>
          </div>
        </div>

        {/* Mobile Sort bar */}
        <div className="sm:hidden grid grid-cols-2 gap-2">
          <select
            aria-label="Filter by price range"
            value={priceRange}
            onChange={(e) => {
              setPriceRange(e.target.value as PriceRange);
              setPage(1);
            }}
            className="h-9 text-xs font-medium border border-slate-300 rounded-lg px-2.5 bg-white"
          >
            <option value="all">All Prices</option>
            <option value="under-2000">Under ৳2,000</option>
            <option value="2000-4000">৳2,000 – ৳4,000</option>
            <option value="over-4000">Over ৳4,000</option>
          </select>
          <select
            aria-label="Sort products"
            value={sortMode}
            onChange={(e) => {
              setSortMode(e.target.value as SortMode);
              setPage(1);
            }}
            className="h-9 text-xs font-semibold border border-slate-300 rounded-lg px-2.5 bg-white"
          >
            <option value="popular">Popular</option>
            <option value="price-asc">Price: Low-High</option>
            <option value="price-desc">Price: High-Low</option>
            <option value="rating">Top Rated</option>
            <option value="newest">Newest</option>
          </select>
        </div>
      </div>

      {/* Product Grid */}
      {isLoading ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
            <div key={n} className="border border-slate-200 rounded-xl bg-white overflow-hidden">
              <div className="aspect-square bg-slate-100 animate-pulse" />
              <div className="p-3 space-y-2">
                <div className="h-3 w-3/4 bg-slate-100 rounded animate-pulse" />
                <div className="h-4 w-1/3 bg-slate-100 rounded animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      ) : paginated.length === 0 ? (
        <div className="border border-slate-200 rounded-xl p-10 text-center space-y-3 bg-white">
          <p className="text-sm font-bold text-[#081B33]">No products match your filters</p>
          <p className="text-xs text-slate-500">Try clearing your search or selecting another category.</p>
          <button
            type="button"
            onClick={resetFilters}
            className="h-9 px-4 rounded-lg bg-[#081B33] text-white text-xs font-semibold cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
          {paginated.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 pt-3">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="h-9 px-4 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#081B33] disabled:opacity-40 cursor-pointer"
          >
            Previous
          </button>
          <span className="text-xs font-mono tabular-nums text-slate-600 px-2">
            Page {safePage} of {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="h-9 px-4 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#081B33] disabled:opacity-40 cursor-pointer"
          >
            Next
          </button>
        </div>
      )}

      {/* Mobile Bottom Sheet Filters */}
      {filterSheetOpen && (
        <div className="sm:hidden fixed inset-0 z-50 flex items-end bg-black/50" role="dialog" aria-modal="true">
          <div className="w-full bg-white rounded-t-2xl p-5 space-y-4 animate-slide-up safe-bottom">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h2 className="text-sm font-bold text-[#081B33]">Filter Products</h2>
              <button
                type="button"
                onClick={() => setFilterSheetOpen(false)}
                aria-label="Close filter sheet"
                className="p-1 text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Brand</label>
                <select
                  value={selectedBrand}
                  onChange={(e) => setSelectedBrand(e.target.value)}
                  className="w-full h-10 border border-slate-300 rounded-lg px-3 bg-white"
                >
                  <option value="all">All Brands</option>
                  {brands.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700 flex items-center gap-1">
                  <Star className="w-3.5 h-3.5 text-[#FF5500]" /> Minimum Rating
                </label>
                <select
                  value={minRating}
                  onChange={(e) => setMinRating(Number(e.target.value))}
                  className="w-full h-10 border border-slate-300 rounded-lg px-3 bg-white"
                >
                  <option value={0}>Any Rating</option>
                  <option value={4}>4★ &amp; up</option>
                  <option value={4.5}>4.5★ &amp; up</option>
                </select>
              </div>

              <div className="flex items-center gap-5 pt-1">
                <label className="inline-flex items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={discountedOnly}
                    onChange={(e) => setDiscountedOnly(e.target.checked)}
                  />
                  <span>Discounted Only</span>
                </label>
                <label className="inline-flex items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={inStockOnly}
                    onChange={(e) => setInStockOnly(e.target.checked)}
                  />
                  <span>In Stock Only</span>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  resetFilters();
                  setFilterSheetOpen(false);
                }}
                className="h-10 rounded-xl border border-slate-300 text-xs font-semibold text-[#081B33]"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setFilterSheetOpen(false)}
                className="h-10 rounded-xl bg-[#FF5500] text-white text-xs font-semibold"
              >
                Apply Filters
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
