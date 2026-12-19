import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { useCartStore } from '../store/cartStore';
import { calculateSubtotal, getEffectivePrice } from '../lib/pricing';
import { formatBDT } from '../lib/format';
import { FallbackImage } from './FallbackImage';

export function CartDrawer() {
  const { items, drawerOpen, closeDrawer, updateQuantity, removeItem } = useCartStore();
  const subtotal = calculateSubtotal(items);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDrawer();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen, closeDrawer]);

  if (!drawerOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Shopping Bag">
      <div
        className="fixed inset-0 bg-[#081B33]/45 backdrop-blur-[1px]"
        onClick={closeDrawer}
        aria-hidden="true"
      />

      <aside className="relative z-10 w-full max-w-md bg-white h-full flex flex-col border-l border-slate-200 shadow-2xl">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-[#FF5500]" />
            <h2 className="text-base font-bold text-[#081B33]">Shopping Bag ({items.reduce((a, b) => a + b.quantity, 0)})</h2>
          </div>
          <button
            type="button"
            onClick={closeDrawer}
            aria-label="Close shopping bag"
            className="p-1.5 rounded-lg text-slate-500 hover:text-[#081B33] hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12 space-y-3">
              <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
                <ShoppingBag className="w-6 h-6" />
              </div>
              <p className="text-sm font-medium text-[#081B33]">Your shopping bag is empty</p>
              <p className="text-xs text-slate-500 max-w-xs">
                Explore curated tech accessories, apparel, and lifestyle essentials.
              </p>
              <Link
                to="/shop"
                onClick={closeDrawer}
                className="px-4 py-2 rounded-lg bg-[#FF5500] text-white text-xs font-semibold hover:bg-[#E04800] transition-colors"
              >
                Explore Products
              </Link>
            </div>
          ) : (
            items.map((item) => {
              const unitPrice = getEffectivePrice(item);
              return (
                <div
                  key={`${item.productId}-${item.variant || 'default'}`}
                  className="flex gap-3.5 pb-4 border-b border-slate-100 last:border-b-0"
                >
                  <Link
                    to={`/product/${item.slug}`}
                    onClick={closeDrawer}
                    className="w-20 h-20 rounded-lg overflow-hidden bg-slate-50 border border-slate-200 shrink-0"
                  >
                    <FallbackImage src={item.image} alt={item.name} className="w-full h-full object-cover" />
                  </Link>
                  <div className="flex-1 min-w-0 flex flex-col justify-between">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link
                          to={`/product/${item.slug}`}
                          onClick={closeDrawer}
                          className="text-sm font-semibold text-[#081B33] hover:text-[#FF5500] line-clamp-1"
                        >
                          {item.name}
                        </Link>
                        {item.variant && (
                          <p className="text-xs text-slate-500 mt-0.5">{item.variant}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => removeItem(item.productId, item.variant)}
                        aria-label={`Remove ${item.name}`}
                        className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between mt-2">
                      <div className="inline-flex items-center border border-slate-200 rounded-md">
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.productId, item.variant, item.quantity - 1)}
                          aria-label={`Decrease quantity of ${item.name}`}
                          className="p-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-2.5 text-xs font-mono tabular-nums font-medium text-[#081B33]">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.productId, item.variant, item.quantity + 1)}
                          aria-label={`Increase quantity of ${item.name}`}
                          className="p-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <span className="text-sm font-semibold font-mono tabular-nums text-[#081B33]">
                        {formatBDT(unitPrice * item.quantity)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {items.length > 0 && (
          <div className="p-5 border-t border-slate-200 bg-slate-50 space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-600">Subtotal</span>
              <span className="text-base font-bold font-mono tabular-nums text-[#081B33]">
                {formatBDT(subtotal)}
              </span>
            </div>
            <p className="text-xs text-slate-500">Delivery charge and coupons calculated at checkout.</p>
            <div className="grid grid-cols-2 gap-2.5">
              <Link
                to="/cart"
                onClick={closeDrawer}
                className="text-center py-2.5 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#081B33] hover:bg-slate-100 transition-colors"
              >
                View Bag
              </Link>
              <Link
                to="/checkout"
                onClick={closeDrawer}
                className="text-center py-2.5 px-3 rounded-lg bg-[#FF5500] text-white text-xs font-semibold hover:bg-[#E04800] transition-colors"
              >
                Checkout
              </Link>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
