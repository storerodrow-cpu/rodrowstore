import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Language } from '../lib/i18n';

interface UiState {
  language: Language;
  bnNumbers: boolean;
  promoDismissed: boolean;
  wishlistIds: string[];
  collectedCoupons: string[];
  recentSearches: string[];
  recentlyViewedIds: string[];
  setLanguage: (lang: Language) => void;
  toggleLanguage: () => void;
  toggleBnNumbers: () => void;
  dismissPromo: () => void;
  toggleWishlist: (productId: string) => boolean;
  collectCoupon: (code: string) => void;
  addRecentSearch: (term: string) => void;
  clearRecentSearches: () => void;
  trackViewedProduct: (productId: string) => void;
}

export const useUiStore = create<UiState>()(
  persist(
    (set, get) => ({
      language: 'en',
      bnNumbers: false,
      promoDismissed: false,
      wishlistIds: [],
      collectedCoupons: [],
      recentSearches: [],
      recentlyViewedIds: [],
      setLanguage: (language) => set({ language }),
      toggleLanguage: () => set((s) => ({ language: s.language === 'en' ? 'bn' : 'en' })),
      toggleBnNumbers: () => set((s) => ({ bnNumbers: !s.bnNumbers })),
      dismissPromo: () => set({ promoDismissed: true }),
      toggleWishlist: (productId) => {
        const exists = get().wishlistIds.includes(productId);
        set((s) => ({
          wishlistIds: exists
            ? s.wishlistIds.filter((id) => id !== productId)
            : [productId, ...s.wishlistIds].slice(0, 40),
        }));
        return !exists;
      },
      collectCoupon: (code) => {
        const clean = code.trim().toUpperCase();
        if (!clean) return;
        set((s) => ({
          collectedCoupons: s.collectedCoupons.includes(clean)
            ? s.collectedCoupons
            : [clean, ...s.collectedCoupons].slice(0, 15),
        }));
      },
      addRecentSearch: (term) => {
        const clean = term.trim();
        if (clean.length < 2) return;
        set((s) => ({
          recentSearches: [clean, ...s.recentSearches.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, 8),
        }));
      },
      clearRecentSearches: () => set({ recentSearches: [] }),
      trackViewedProduct: (productId) => {
        if (!productId) return;
        set((s) => ({
          recentlyViewedIds: [productId, ...s.recentlyViewedIds.filter((id) => id !== productId)].slice(0, 10),
        }));
      },
    }),
    {
      name: 'rodrow-ui-v2',
      partialize: (state) => ({
        language: state.language,
        bnNumbers: state.bnNumbers,
        promoDismissed: state.promoDismissed,
        wishlistIds: state.wishlistIds,
        collectedCoupons: state.collectedCoupons,
        recentSearches: state.recentSearches,
        recentlyViewedIds: state.recentlyViewedIds,
      }),
    },
  ),
);
