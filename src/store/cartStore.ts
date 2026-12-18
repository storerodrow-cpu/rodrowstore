import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { CartItem, Product } from '../types/store';

interface CartState {
  items: CartItem[];
  savedForLater: CartItem[];
  drawerOpen: boolean;
  lastAddedAt: number;
  openDrawer: () => void;
  closeDrawer: () => void;
  addItem: (
    product: Product,
    quantity?: number,
    variant?: string,
    overridePrice?: { price: number; salePrice?: number | null; stock?: number; image?: string },
  ) => void;
  updateQuantity: (productId: string, variant: string | undefined, quantity: number) => void;
  toggleItemSelected: (productId: string, variant?: string) => void;
  selectAllItems: (selected: boolean) => void;
  saveItemForLater: (productId: string, variant?: string) => void;
  moveSavedToBag: (productId: string, variant?: string) => void;
  removeSavedItem: (productId: string, variant?: string) => void;
  removeItem: (productId: string, variant?: string) => void;
  clearSelectedItems: () => void;
  clearCart: () => void;
}

function matchItem(item: CartItem, productId: string, variant?: string): boolean {
  return item.productId === productId && (item.variant || '') === (variant || '');
}

export const useCartStore = create<CartState>()(
  persist(
    (set) => ({
      items: [],
      savedForLater: [],
      drawerOpen: false,
      lastAddedAt: 0,
      openDrawer: () => set({ drawerOpen: true }),
      closeDrawer: () => set({ drawerOpen: false }),
      addItem: (product, quantity = 1, variant, overridePrice) =>
        set((state) => {
          const chosenVariant = variant || product.variants?.[0] || undefined;
          const unitPrice = overridePrice?.price ?? product.price;
          const unitSale = overridePrice?.salePrice !== undefined ? overridePrice.salePrice : (product.salePrice ?? null);
          const itemStock = overridePrice?.stock ?? product.stock;
          const itemImg = overridePrice?.image || product.images[0] || '';
          const existing = state.items.find((i) => matchItem(i, product.id, chosenVariant));
          const maxStock = Math.max(1, itemStock);

          if (existing) {
            const nextQty = Math.min(maxStock, existing.quantity + quantity);
            return {
              drawerOpen: true,
              lastAddedAt: Date.now(),
              items: state.items.map((i) =>
                matchItem(i, product.id, chosenVariant)
                  ? { ...i, quantity: nextQty, stock: itemStock, price: unitPrice, salePrice: unitSale, selected: true }
                  : i,
              ),
            };
          }

          return {
            drawerOpen: true,
            lastAddedAt: Date.now(),
            items: [
              ...state.items,
              {
                productId: product.id,
                name: product.name,
                slug: product.slug,
                image: itemImg,
                price: unitPrice,
                salePrice: unitSale,
                variant: chosenVariant,
                quantity: Math.min(maxStock, Math.max(1, quantity)),
                stock: itemStock,
                selected: true,
              },
            ],
          };
        }),
      updateQuantity: (productId, variant, quantity) =>
        set((state) => {
          if (quantity <= 0) {
            return { items: state.items.filter((i) => !matchItem(i, productId, variant)) };
          }
          return {
            items: state.items.map((i) =>
              matchItem(i, productId, variant)
                ? { ...i, quantity: Math.min(Math.max(1, i.stock || 99), quantity) }
                : i,
            ),
          };
        }),
      toggleItemSelected: (productId, variant) =>
        set((state) => ({
          items: state.items.map((i) =>
            matchItem(i, productId, variant) ? { ...i, selected: i.selected === false } : i,
          ),
        })),
      selectAllItems: (selected) =>
        set((state) => ({
          items: state.items.map((i) => ({ ...i, selected })),
        })),
      saveItemForLater: (productId, variant) =>
        set((state) => {
          const target = state.items.find((i) => matchItem(i, productId, variant));
          if (!target) return state;
          const remaining = state.items.filter((i) => !matchItem(i, productId, variant));
          const alreadySaved = state.savedForLater.some((i) => matchItem(i, productId, variant));
          return {
            items: remaining,
            savedForLater: alreadySaved ? state.savedForLater : [target, ...state.savedForLater],
          };
        }),
      moveSavedToBag: (productId, variant) =>
        set((state) => {
          const target = state.savedForLater.find((i) => matchItem(i, productId, variant));
          if (!target) return state;
          const remainingSaved = state.savedForLater.filter((i) => !matchItem(i, productId, variant));
          const alreadyInBag = state.items.some((i) => matchItem(i, productId, variant));
          return {
            savedForLater: remainingSaved,
            lastAddedAt: Date.now(),
            items: alreadyInBag ? state.items : [{ ...target, selected: true }, ...state.items],
          };
        }),
      removeSavedItem: (productId, variant) =>
        set((state) => ({
          savedForLater: state.savedForLater.filter((i) => !matchItem(i, productId, variant)),
        })),
      removeItem: (productId, variant) =>
        set((state) => ({
          items: state.items.filter((i) => !matchItem(i, productId, variant)),
        })),
      clearSelectedItems: () =>
        set((state) => ({
          items: state.items.filter((i) => i.selected === false),
        })),
      clearCart: () => set({ items: [] }),
    }),
    {
      name: 'rodrow-cart-v1',
      partialize: (state) => ({ items: state.items, savedForLater: state.savedForLater }),
    },
  ),
);
