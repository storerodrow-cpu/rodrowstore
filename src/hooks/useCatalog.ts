import { useQuery } from '@tanstack/react-query';
import { collection, doc, getDoc, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { INITIAL_CATEGORIES, INITIAL_PRODUCTS } from '../lib/seedData';
import type { Category, Product } from '../types/store';

function normalizeTimestamp(val: unknown): string {
  if (typeof val === 'string') return val;
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

export function useCategories(includeInactive = false) {
  return useQuery<Category[]>({
    queryKey: ['categories', includeInactive],
    staleTime: 60_000,
    queryFn: async () => {
      try {
        const q = query(collection(db, 'categories'), orderBy('sortOrder', 'asc'), limit(50));
        const snap = await getDocs(q);
        if (snap.empty) {
          return includeInactive ? INITIAL_CATEGORIES : INITIAL_CATEGORIES.filter((c) => c.active);
        }
        const items = snap.docs.map((d) => ({ ...(d.data() as Category), id: d.id }));
        return includeInactive ? items : items.filter((c) => c.active);
      } catch {
        return includeInactive ? INITIAL_CATEGORIES : INITIAL_CATEGORIES.filter((c) => c.active);
      }
    },
  });
}

export function useProducts(includeInactive = false) {
  return useQuery<Product[]>({
    queryKey: ['products', includeInactive],
    staleTime: 30_000,
    queryFn: async () => {
      try {
        const q = query(collection(db, 'products'), limit(100));
        const snap = await getDocs(q);
        if (snap.empty) {
          return includeInactive ? INITIAL_PRODUCTS : INITIAL_PRODUCTS.filter((p) => p.active);
        }
        const items = snap.docs.map((d) => {
          const data = d.data() as Product;
          return {
            ...data,
            id: d.id,
            createdAt: normalizeTimestamp(data.createdAt),
            updatedAt: normalizeTimestamp(data.updatedAt),
          };
        });
        items.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
        return includeInactive ? items : items.filter((p) => p.active);
      } catch {
        return includeInactive ? INITIAL_PRODUCTS : INITIAL_PRODUCTS.filter((p) => p.active);
      }
    },
  });
}

export function useProductByIdOrSlug(idOrSlug: string | undefined) {
  const { data: products = [], isLoading } = useProducts(false);
  const matchedFromCatalog = idOrSlug
    ? products.find((p) => p.id === idOrSlug || p.slug === idOrSlug)
    : undefined;

  return useQuery<Product | null>({
    queryKey: ['product-detail', idOrSlug, products.length, matchedFromCatalog?.updatedAt || ''],
    enabled: Boolean(idOrSlug),
    staleTime: 10_000,
    queryFn: async () => {
      if (!idOrSlug) return null;
      if (matchedFromCatalog) return matchedFromCatalog;

      try {
        const snap = await getDoc(doc(db, 'products', idOrSlug));
        if (snap.exists()) {
          const data = snap.data() as Product;
          return {
            ...data,
            id: snap.id,
            createdAt: normalizeTimestamp(data.createdAt),
            updatedAt: normalizeTimestamp(data.updatedAt),
          };
        }
      } catch {
        // Fallback below
      }
      return INITIAL_PRODUCTS.find((p) => p.id === idOrSlug || p.slug === idOrSlug) || null;
    },
    initialData: isLoading ? undefined : matchedFromCatalog ?? undefined,
  });
}
