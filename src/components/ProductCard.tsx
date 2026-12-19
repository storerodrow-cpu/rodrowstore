import { Link } from 'react-router-dom';
import { Heart, Plus, Star } from 'lucide-react';
import type { Product } from '../types/store';
import { getDiscountPercent, getEffectivePrice } from '../lib/pricing';
import { formatBDT, formatNumberLocale } from '../lib/format';
import { useCartStore } from '../store/cartStore';
import { useUiStore } from '../store/uiStore';
import { useToastStore } from '../store/toastStore';
import { FallbackImage } from './FallbackImage';

interface ProductCardProps {
  product: Product;
  flashPrice?: number;
  flashSoldPercent?: number;
  dark?: boolean;
}

export function ProductCard({ product, flashPrice, flashSoldPercent, dark = false }: ProductCardProps) {
  const addItem = useCartStore((s) => s.addItem);
  const { language, bnNumbers, wishlistIds, toggleWishlist } = useUiStore();
  const pushToast = useToastStore((s) => s.push);

  const displayProduct = flashPrice ? { ...product, salePrice: flashPrice } : product;
  const effectivePrice = getEffectivePrice(displayProduct);
  const discountPct = getDiscountPercent(displayProduct);
  const isOutOfStock = product.stock <= 0;
  const wishlisted = wishlistIds.includes(product.id);
  const title = language === 'bn' && product.nameBn ? product.nameBn : product.name;
  const hasRealRatings = typeof product.ratingCount === 'number' && product.ratingCount > 0;

  const handleQuickAdd = () => {
    if (isOutOfStock) return;
    addItem(displayProduct, 1);
    pushToast(`Added "${product.name}" to bag`, 'success');
  };

  const handleWishlist = () => {
    const added = toggleWishlist(product.id);
    pushToast(added ? 'Saved to wishlist' : 'Removed from wishlist', 'info');
  };

  return (
    <article className="group flex flex-col">
      {/* Clean neutral rounded product image frame */}
      <div
        className={`relative aspect-square sm:aspect-[4/5] rounded-xl overflow-hidden border ${
          dark ? 'bg-[#151B27] border-white/10' : 'bg-[#F6F5F1] border-[#ECE9E2]'
        }`}
      >
        <Link to={`/product/${product.slug}`} className="block w-full h-full">
          <FallbackImage
            src={product.images[0]}
            alt={product.name}
            className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
          />
        </Link>

        {/* Single minimalist status tag */}
        {isOutOfStock ? (
          <span className="absolute top-2.5 left-2.5 rounded-md bg-[#0B0F17] text-white text-[10px] font-bold uppercase tracking-[0.06em] px-2 py-0.5">
            Sold Out
          </span>
        ) : discountPct > 0 ? (
          <span className="absolute top-2.5 left-2.5 rounded-md bg-[#FF4500] text-white text-[10px] font-bold px-2 py-0.5 tabular-nums">
            -{formatNumberLocale(discountPct, bnNumbers)}%
          </span>
        ) : null}

        {/* Subtle wishlist action */}
        <button
          type="button"
          onClick={handleWishlist}
          aria-label={wishlisted ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
          className={`absolute top-2.5 right-2.5 w-8 h-8 rounded-full flex items-center justify-center shadow-xs transition-all cursor-pointer ${
            wishlisted
              ? 'bg-white text-[#FF4500]'
              : 'bg-white/90 text-[#0B0F17]/70 opacity-95 sm:opacity-0 sm:group-hover:opacity-100 hover:text-[#FF4500]'
          }`}
        >
          <Heart className={`w-3.5 h-3.5 ${wishlisted ? 'fill-[#FF4500]' : ''}`} />
        </button>

        {/* Slide-up Quick Add bar on desktop + tactile rounded button on mobile */}
        <button
          type="button"
          disabled={isOutOfStock}
          onClick={handleQuickAdd}
          aria-label={`Add ${product.name} to bag`}
          className="hidden sm:flex items-center justify-center gap-1.5 absolute inset-x-2.5 bottom-2.5 h-10 rounded-lg bg-[#0B0F17]/95 text-white text-xs font-semibold translate-y-14 group-hover:translate-y-0 transition-transform duration-200 ease-out hover:bg-[#FF4500] disabled:bg-slate-600 disabled:cursor-not-allowed cursor-pointer shadow-sm"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{isOutOfStock ? 'Unavailable' : 'Add to Bag'}</span>
        </button>

        <button
          type="button"
          disabled={isOutOfStock}
          onClick={handleQuickAdd}
          aria-label={`Add ${product.name} to bag`}
          className="sm:hidden absolute bottom-2 right-2 w-9 h-9 rounded-lg bg-[#0B0F17] text-white flex items-center justify-center active:bg-[#FF4500] disabled:opacity-40 cursor-pointer shadow-sm"
        >
          <Plus className="w-4 h-4 stroke-[2.2]" />
        </button>
      </div>

      {/* Clean unboxed metadata */}
      <div className="pt-2.5 sm:pt-3 flex-1 flex flex-col justify-between gap-1.5">
        <div className="space-y-0.5">
          <div className="flex items-center justify-between gap-2">
            <p
              className={`text-[11px] font-medium truncate ${
                dark ? 'text-white/55' : 'text-[#0B0F17]/50'
              }`}
            >
              {product.categoryName || 'RODROW'}
            </p>
            {hasRealRatings && (
              <span
                className={`inline-flex items-center gap-0.5 text-[11px] font-medium tabular-nums shrink-0 ${
                  dark ? 'text-white/75' : 'text-[#0B0F17]/70'
                }`}
              >
                <Star className="w-3 h-3 fill-[#FF4500] text-[#FF4500]" />
                {(product.ratingAvg ?? 0).toFixed(1)}
              </span>
            )}
          </div>

          <Link
            to={`/product/${product.slug}`}
            className={`block font-display text-[13.5px] sm:text-[15px] font-semibold leading-snug line-clamp-2 transition-colors ${
              dark
                ? 'text-white hover:text-[#FF7A00]'
                : 'text-[#0B0F17] hover:text-[#FF4500]'
            }`}
          >
            {title}
          </Link>
        </div>

        <div className="space-y-1.5 pt-0.5">
          <div className="flex items-baseline gap-2">
            <span
              className={`font-display text-[14.5px] sm:text-[16px] font-bold tabular-nums tracking-tight ${
                dark ? 'text-white' : 'text-[#0B0F17]'
              }`}
            >
              {formatBDT(effectivePrice, bnNumbers)}
            </span>
            {discountPct > 0 && (
              <span
                className={`text-[11.5px] tabular-nums line-through ${
                  dark ? 'text-white/40' : 'text-[#0B0F17]/40'
                }`}
              >
                {formatBDT(product.price, bnNumbers)}
              </span>
            )}
          </div>

          {typeof flashSoldPercent === 'number' && (
            <div className="space-y-1">
              <div className={`h-1 w-full rounded-full overflow-hidden ${dark ? 'bg-white/15' : 'bg-[#EAE7E1]'}`}>
                <div
                  className="h-full rounded-full bg-[#FF4500]"
                  style={{ width: `${Math.min(100, Math.max(10, flashSoldPercent))}%` }}
                />
              </div>
              <p className={`text-[10.5px] font-medium tabular-nums ${dark ? 'text-white/60' : 'text-[#0B0F17]/55'}`}>
                {formatNumberLocale(flashSoldPercent, bnNumbers)}% claimed
              </p>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
