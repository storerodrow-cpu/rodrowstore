import { useQuery } from '@tanstack/react-query';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  INITIAL_BANNERS,
  INITIAL_COUPONS,
  INITIAL_FLASH_SALES,
  INITIAL_QUESTIONS,
} from '../lib/seedData';
import type {
  AbandonedCheckout,
  AdminMember,
  AuditLogEntry,
  BannerSlide,
  Coupon,
  FlashSaleItem,
  PolicyPageDoc,
  PolicySlug,
  ProductQuestion,
  StockAlert,
  StockHistoryEntry,
  UserNotification,
} from '../types/store';

function normalizeIso(val: unknown): string {
  if (typeof val === 'string') return val;
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

export function usePublicCoupons() {
  return useQuery<Coupon[]>({
    queryKey: ['public-coupons'],
    staleTime: 60_000,
    queryFn: async () => {
      try {
        const snap = await getDocs(query(collection(db, 'coupons'), limit(20)));
        if (snap.empty) return INITIAL_COUPONS;
        return snap.docs
          .map((d) => {
            const data = d.data() as Coupon;
            return { ...data, createdAt: normalizeIso(data.createdAt) };
          })
          .filter((c) => c.active);
      } catch {
        return INITIAL_COUPONS;
      }
    },
  });
}

export function useFlashSales() {
  return useQuery<FlashSaleItem[]>({
    queryKey: ['flash-sales'],
    staleTime: 45_000,
    queryFn: async () => {
      try {
        const snap = await getDocs(query(collection(db, 'flashSales'), limit(20)));
        if (snap.empty) return INITIAL_FLASH_SALES;
        return snap.docs.map((d) => ({ ...(d.data() as FlashSaleItem), id: d.id })).filter((f) => f.active);
      } catch {
        return INITIAL_FLASH_SALES;
      }
    },
  });
}

export function useBanners() {
  return useQuery<BannerSlide[]>({
    queryKey: ['banners'],
    staleTime: 60_000,
    queryFn: async () => {
      try {
        const snap = await getDocs(query(collection(db, 'banners'), limit(100)));
        if (snap.empty) return INITIAL_BANNERS;
        return snap.docs
          .map((d) => ({ ...(d.data() as BannerSlide), id: d.id }))
          .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
      } catch {
        return INITIAL_BANNERS;
      }
    },
  });
}

export function useProductQuestions(productId: string | undefined) {
  return useQuery<ProductQuestion[]>({
    queryKey: ['product-questions', productId],
    enabled: Boolean(productId),
    staleTime: 30_000,
    queryFn: async () => {
      if (!productId) return [];
      try {
        const snap = await getDocs(
          query(collection(db, 'productQuestions'), where('productId', '==', productId), limit(25)),
        );
        if (snap.empty) {
          return INITIAL_QUESTIONS.filter((q) => q.productId === productId);
        }
        return snap.docs
          .map((d) => {
            const data = d.data() as ProductQuestion;
            return { ...data, id: d.id, createdAt: normalizeIso(data.createdAt) };
          })
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      } catch {
        return INITIAL_QUESTIONS.filter((q) => q.productId === productId);
      }
    },
  });
}

export function useMyNotifications(uid: string | undefined) {
  return useQuery<UserNotification[]>({
    queryKey: ['my-notifications', uid],
    enabled: Boolean(uid),
    staleTime: 25_000,
    queryFn: async () => {
      if (!uid) return [];
      try {
        const snap = await getDocs(
          query(collection(db, 'notifications'), where('uid', '==', uid), limit(30)),
        );
        return snap.docs
          .map((d) => {
            const data = d.data() as UserNotification;
            return { ...data, id: d.id, createdAt: normalizeIso(data.createdAt) };
          })
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      } catch {
        return [];
      }
    },
  });
}

export function useAdminStockHistory(isAdmin: boolean) {
  return useQuery<StockHistoryEntry[]>({
    queryKey: ['stock-history', isAdmin],
    enabled: isAdmin,
    staleTime: 20_000,
    queryFn: async () => {
      try {
        const snap = await getDocs(
          query(collection(db, 'stockHistory'), orderBy('createdAt', 'desc'), limit(60)),
        );
        return snap.docs.map((d) => {
          const data = d.data() as StockHistoryEntry;
          return { ...data, id: d.id, createdAt: normalizeIso(data.createdAt) };
        });
      } catch {
        return [];
      }
    },
  });
}

export function useAdminAuditLogs(isAdmin: boolean) {
  return useQuery<AuditLogEntry[]>({
    queryKey: ['audit-logs', isAdmin],
    enabled: isAdmin,
    staleTime: 20_000,
    queryFn: async () => {
      try {
        const snap = await getDocs(
          query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(80)),
        );
        return snap.docs.map((d) => {
          const data = d.data() as AuditLogEntry;
          return { ...data, id: d.id, createdAt: normalizeIso(data.createdAt) };
        });
      } catch {
        return [];
      }
    },
  });
}

export function useAdminTeam(isAdmin: boolean) {
  return useQuery<AdminMember[]>({
    queryKey: ['admin-team', isAdmin],
    enabled: isAdmin,
    staleTime: 30_000,
    queryFn: async () => {
      try {
        const snap = await getDocs(collection(db, 'admins'));
        return snap.docs.map((d) => ({ ...(d.data() as AdminMember), uid: d.id }));
      } catch {
        return [];
      }
    },
  });
}

export async function createCustomerNotification(params: {
  uid: string;
  orderNumber?: string;
  title: string;
  body: string;
}): Promise<void> {
  try {
    const id = `ntf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    await setDoc(doc(db, 'notifications', id), {
      uid: params.uid,
      ...(params.orderNumber ? { orderNumber: params.orderNumber } : {}),
      title: params.title.slice(0, 120),
      body: params.body.slice(0, 400),
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch {
    // non-critical background notification
  }
}

export async function markNotificationRead(id: string): Promise<void> {
  await updateDoc(doc(db, 'notifications', id), { read: true });
}

export async function recordAuditLog(params: {
  actorUid: string;
  actorEmail: string;
  action: string;
  target: string;
  details: string;
}): Promise<void> {
  try {
    const id = `aud-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    await setDoc(doc(db, 'auditLogs', id), {
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: params.action.slice(0, 80),
      target: params.target.slice(0, 120),
      details: params.details.slice(0, 400),
      createdAt: serverTimestamp(),
    });
  } catch {
    // ignore non-blocking audit failures
  }
}

export async function recordStockHistory(params: {
  productId: string;
  productName: string;
  delta: number;
  newStock: number;
  reason: string;
  actorEmail: string;
}): Promise<void> {
  try {
    const id = `stk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    await setDoc(doc(db, 'stockHistory', id), {
      productId: params.productId,
      productName: params.productName.slice(0, 140),
      delta: params.delta,
      newStock: params.newStock,
      reason: params.reason.slice(0, 200),
      actorEmail: params.actorEmail,
      createdAt: serverTimestamp(),
    });
  } catch {
    // ignore
  }
}

export function usePolicyDoc(slug: PolicySlug) {
  return useQuery<PolicyPageDoc | null>({
    queryKey: ['policy-doc', slug],
    staleTime: 60_000,
    queryFn: async () => {
      try {
        const snap = await getDoc(doc(db, 'policies', slug));
        if (!snap.exists()) return null;
        const data = snap.data() as PolicyPageDoc;
        return { ...data, slug, updatedAt: normalizeIso(data.updatedAt) };
      } catch {
        return null;
      }
    },
  });
}

export function useAdminAbandonedCheckouts(isAdmin: boolean) {
  return useQuery<AbandonedCheckout[]>({
    queryKey: ['admin-abandoned-checkouts', isAdmin],
    enabled: isAdmin,
    staleTime: 20_000,
    queryFn: async () => {
      try {
        const snap = await getDocs(
          query(collection(db, 'abandonedCheckouts'), orderBy('updatedAt', 'desc'), limit(100)),
        );
        return snap.docs.map((d) => {
          const data = d.data() as AbandonedCheckout;
          return {
            ...data,
            id: d.id,
            createdAt: normalizeIso(data.createdAt),
            updatedAt: normalizeIso(data.updatedAt),
          };
        });
      } catch {
        return [];
      }
    },
  });
}

export function useAdminStockAlerts(isAdmin: boolean) {
  return useQuery<StockAlert[]>({
    queryKey: ['admin-stock-alerts', isAdmin],
    enabled: isAdmin,
    staleTime: 20_000,
    queryFn: async () => {
      try {
        const snap = await getDocs(
          query(collection(db, 'stockAlerts'), orderBy('createdAt', 'desc'), limit(120)),
        );
        return snap.docs.map((d) => {
          const data = d.data() as StockAlert;
          return {
            ...data,
            id: d.id,
            createdAt: normalizeIso(data.createdAt),
            ...(data.notifiedAt ? { notifiedAt: normalizeIso(data.notifiedAt) } : {}),
          };
        });
      } catch {
        return [];
      }
    },
  });
}

