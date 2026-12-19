import { Link } from 'react-router-dom';
import { ArrowRight, Bookmark, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { useCartStore } from '../store/cartStore';
import { useStoreSettings } from '../hooks/useSettings';
import { useUiStore } from '../store/uiStore';
import { useToastStore } from '../store/toastStore';
import { calculateSubtotal, getEffectivePrice } from '../lib/pricing';
import { formatBDT } from '../lib/format';
import { FallbackImage } from '../components/FallbackImage';

export default function Cart() {
  const {
    items,
    savedForLater,
    updateQuantity,
    removeItem,
    toggleItemSelected,
    selectAllItems,
    saveItemForLater,
    moveSavedToBag,
    removeSavedItem,
  } = useCartStore();
  const { data: settings } = useStoreSettings();
  const bnNumbers = useUiStore((s) => s.bnNumbers);
  const pushToast = useToastStore((s) => s.push);

  const selectedItems = items.filter((i) => i.selected !== false);
  const allSelected = items.length > 0 && selectedItems.length === items.length;
  const subtotal = calculateSubtotal(selectedItems);
  const threshold = settings?.freeDeliveryThreshold ?? 3500;
  const remainingForFree = Math.max(0, threshold - subtotal);

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-6 py-5 sm:py-8 space-y-6">
      <div className="border-b border-slate-200 pb-3 flex items-center justify-between">
        <h1 className="text-xl sm:text-2xl font-bold text-[#081B33]">Shopping Bag</h1>
        <Link to="/shop" className="text-xs font-semibold text-[#FF5500] hover:underline">
          Continue Shopping
        </Link>
      </div>

      {items.length === 0 ? (
        <div className="border border-slate-200 rounded-2xl p-10 text-center space-y-3 bg-white">
          <ShoppingBag className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-[#081B33]">Your bag is currently empty</p>
          <p className="text-xs text-slate-500">Explore our smart tech, audio, bags, and apparel to start shopping.</p>
          <Link
            to="/shop"
            className="inline-flex items-center gap-2 h-10 px-5 rounded-lg bg-[#FF5500] text-white text-xs font-semibold hover:bg-[#E04800]"
          >
            Browse Products
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 space-y-3">
            <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 flex items-center justify-between text-xs">
              <label className="inline-flex items-center gap-2 font-semibold text-[#081B33] cursor-pointer">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={(e) => selectAllItems(e.target.checked)}
                />
                <span>Select All ({items.length} items)</span>
              </label>
              <span className="text-slate-500">{selectedItems.length} selected for checkout</span>
            </div>

            {items.map((item) => {
              const unitPrice = getEffectivePrice(item);
              const checked = item.selected !== false;
              return (
                <div
                  key={`${item.productId}-${item.variant || 'default'}`}
                  className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 flex gap-3 items-start sm:items-center"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    aria-label={`Select ${item.name}`}
                    onChange={() => toggleItemSelected(item.productId, item.variant)}
                    className="mt-2 sm:mt-0 cursor-pointer"
                  />

                  <Link
                    to={`/product/${item.slug}`}
                    className="w-20 h-20 rounded-lg overflow-hidden bg-slate-50 border border-slate-200 shrink-0"
                  >
                    <FallbackImage src={item.image} alt={item.name} className="w-full h-full object-cover" />
                  </Link>

                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <Link
                          to={`/product/${item.slug}`}
                          className="text-xs sm:text-sm font-semibold text-[#081B33] hover:text-[#FF5500] line-clamp-2"
                        >
                          {item.name}
                        </Link>
                        {item.variant && <p className="text-[11px] text-slate-500">{item.variant}</p>}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            saveItemForLater(item.productId, item.variant);
                            pushToast('Moved to Saved for Later', 'info');
                          }}
                          title="Save for later"
                          aria-label={`Save ${item.name} for later`}
                          className="p-1.5 text-slate-400 hover:text-[#081B33] cursor-pointer"
                        >
                          <Bookmark className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeItem(item.productId, item.variant)}
                          aria-label={`Remove ${item.name}`}
                          className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between">
                      <div className="inline-flex items-center border border-slate-300 rounded-lg h-8">
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.productId, item.variant, item.quantity - 1)}
                          aria-label={`Decrease quantity of ${item.name}`}
                          className="w-8 h-8 flex items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="px-2.5 text-xs font-mono tabular-nums font-semibold text-[#081B33]">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.productId, item.variant, item.quantity + 1)}
                          aria-label={`Increase quantity of ${item.name}`}
                          className="w-8 h-8 flex items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>

                      <div className="text-right">
                        <p className="text-sm font-bold font-mono tabular-nums text-[#081B33]">
                          {formatBDT(unitPrice * item.quantity, bnNumbers)}
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-slate-400">
                          {formatBDT(unitPrice, bnNumbers)} each
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4 lg:sticky lg:top-24">
            <h2 className="text-sm font-bold text-[#081B33]">Order Summary</h2>
            <div className="space-y-2 text-xs sm:text-sm border-b border-slate-200 pb-3">
              <div className="flex justify-between">
                <span className="text-slate-600">Selected Subtotal ({selectedItems.length} items)</span>
                <span className="font-mono tabular-nums font-bold text-[#081B33]">{formatBDT(subtotal, bnNumbers)}</span>
              </div>
              <div className="flex justify-between text-xs text-slate-500">
                <span>Delivery (Dhaka / Outside)</span>
                <span className="font-mono tabular-nums">
                  {formatBDT(settings?.dhakaDeliveryCharge ?? 60, bnNumbers)} / {formatBDT(settings?.outsideDhakaDeliveryCharge ?? 120, bnNumbers)}
                </span>
              </div>
            </div>

            {threshold > 0 && selectedItems.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-medium">
                  <span className={remainingForFree === 0 ? 'text-emerald-700 font-semibold' : 'text-slate-600'}>
                    {remainingForFree === 0
                      ? 'Free nationwide delivery unlocked!'
                      : `Add ${formatBDT(remainingForFree, bnNumbers)} for free delivery`}
                  </span>
                  <span className="font-mono tabular-nums text-slate-400">
                    {Math.min(100, Math.round((subtotal / threshold) * 100))}%
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${remainingForFree === 0 ? 'bg-emerald-500' : 'bg-[#FF5500]'}`}
                    style={{ width: `${Math.min(100, Math.round((subtotal / threshold) * 100))}%` }}
                  />
                </div>
              </div>
            )}

            {selectedItems.length === 0 ? (
              <button
                type="button"
                disabled
                className="w-full h-11 inline-flex items-center justify-center gap-2 px-4 rounded-lg text-xs sm:text-sm font-semibold bg-slate-200 text-slate-400 cursor-not-allowed"
              >
                <span>Select items to checkout</span>
              </button>
            ) : (
              <Link
                to="/checkout"
                className="w-full h-11 inline-flex items-center justify-center gap-2 px-4 rounded-lg text-xs sm:text-sm font-semibold transition-colors bg-[#FF5500] text-white hover:bg-[#E04800]"
              >
                <span>Proceed to Checkout</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            )}
          </aside>
        </div>
      )}

      {/* Saved For Later */}
      {savedForLater.length > 0 && (
        <section className="pt-4 border-t border-slate-200 space-y-3">
          <h2 className="text-sm font-bold text-[#081B33]">Saved For Later ({savedForLater.length})</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {savedForLater.map((item) => (
              <div key={`${item.productId}-${item.variant || 'default'}`} className="bg-white border border-slate-200 rounded-xl p-3 flex items-center gap-3">
                <div className="w-14 h-14 rounded-lg overflow-hidden bg-slate-50 shrink-0">
                  <FallbackImage src={item.image} alt={item.name} className="w-full h-full object-cover" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-[#081B33] truncate">{item.name}</p>
                  <p className="text-xs font-mono font-bold text-[#FF5500]">{formatBDT(getEffectivePrice(item), bnNumbers)}</p>
                  <div className="flex items-center gap-2 mt-1.5">
                    <button
                      type="button"
                      onClick={() => moveSavedToBag(item.productId, item.variant)}
                      className="text-[11px] font-semibold text-[#081B33] hover:text-[#FF5500] cursor-pointer"
                    >
                      Move to Bag
                    </button>
                    <button
                      type="button"
                      onClick={() => removeSavedItem(item.productId, item.variant)}
                      className="text-[11px] text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
