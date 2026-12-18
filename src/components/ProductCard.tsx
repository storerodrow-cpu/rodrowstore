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
}

export function ProductCard({ product, flashPrice, flashSoldPercent }: ProductCardProps) {
  const addItem = useCartStore((s) => s.addItem);
  const { language, bnNumbers, wishlistIds, toggleWishlist } = useUiStore();
  const pushToast = useToastStore((s) => s.push);

  const displayProduct = flashPrice ? { ...product, salePrice: flashPrice } : product;
  const effectivePrice = getEffectivePrice(displayProduct);
  const discountPct = getDiscountPercent(displayProduct);
  const isOutOfStock = product.stock <= 0;
  const wishlisted = wishlistIds.includes(product.id);
  const title = language === 'bn' && product.nameBn ? product.nameBn : product.name;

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
    <article className="group bg-white border border-slate-200/90 rounded-xl overflow-hidden flex flex-col hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md transition-all duration-200">
      <div className="relative aspect-square bg-[#F4F6F9] overflow-hidden">
        <Link to={`/product/${product.slug}`} className="block w-full h-full">
          <FallbackImage
            src={product.images[0]}
            alt={product.name}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        </Link>

        {discountPct > 0 && !isOutOfStock && (
          <span className="absolute top-2 left-2 bg-[#FF5500] text-white text-[10px] font-bold px-1.5 py-0.5 rounded tabular-nums">
            -{formatNumberLocale(discountPct, bnNumbers)}%
          </span>
        )}

        {isOutOfStock && (
          <span className="absolute top-2 left-2 bg-slate-900/80 text-white text-[10px] font-semibold px-1.5 py-0.5 rounded">
            Sold out
          </span>
        )}

        <button
          type="button"
          onClick={handleWishlist}
          aria-label={wishlisted ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
          className="absolute top-2 right-2 w-8 h-8 rounded-lg bg-white/90 backdrop-blur-xs border border-slate-200/80 flex items-center justify-center text-slate-600 hover:text-[#FF5500] cursor-pointer"
        >
          <Heart className={`w-3.5 h-3.5 ${wishlisted ? 'fill-[#FF5500] text-[#FF5500]' : ''}`} />
        </button>

        <button
          type="button"
          disabled={isOutOfStock}
          onClick={handleQuickAdd}
          aria-label={`Add ${product.name} to bag`}
          className="absolute bottom-2 right-2 w-9 h-9 rounded-lg bg-[#081B33] text-white shadow-sm flex items-center justify-center hover:bg-[#FF5500] active:scale-95 disabled:opacity-40 disabled:pointer-events-none transition-all cursor-pointer"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
        </button>
      </div>

      <div className="p-3 sm:p-3.5 flex-1 flex flex-col justify-between gap-2">
        <div className="space-y-1">
          {product.categoryName && (
            <p className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400 truncate">
              {product.categoryName}
            </p>
          )}
          <Link
            to={`/product/${product.slug}`}
            className="block text-[13px] sm:text-[14px] font-semibold text-[#081B33] hover:text-[#FF5500] transition-colors line-clamp-2 leading-snug min-h-[2.4em]"
          >
            {title}
          </Link>

          <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-0.5 text-[#081B33] font-semibold tabular-nums">
              <Star className="w-3 h-3 fill-[#FF5500] text-[#FF5500]" />
              {product.ratingAvg ? product.ratingAvg.toFixed(1) : '4.8'}
            </span>
            <span className="tabular-nums text-slate-400">
              ({formatNumberLocale(product.ratingCount || 18, bnNumbers)})
            </span>
            {typeof product.soldCount === 'number' && product.soldCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums truncate">{formatNumberLocale(product.soldCount, bnNumbers)} sold</span>
              </>
            )}
          </div>
        </div>

        <div className="space-y-1.5 pt-0.5">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[13.5px] sm:text-[15px] font-bold font-mono tabular-nums text-[#FF5500]">
              {formatBDT(effectivePrice, bnNumbers)}
            </span>
            {discountPct > 0 && (
              <span className="text-[11px] font-mono tabular-nums text-slate-400 line-through">
                {formatBDT(product.price, bnNumbers)}
              </span>
            )}
          </div>

          {typeof flashSoldPercent === 'number' && (
            <div className="space-y-0.5">
              <div className="h-1.5 w-full rounded-full bg-orange-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#FF5500]"
                  style={{ width: `${Math.min(100, Math.max(10, flashSoldPercent))}%` }}
                />
              </div>
              <p className="text-[10px] font-semibold text-[#FF5500] tabular-nums">
                {formatNumberLocale(flashSoldPercent, bnNumbers)}% sold
              </p>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
