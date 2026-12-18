import { useQuery } from '@tanstack/react-query';
import { collection, doc, getDoc, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { Order, OrderTracking } from '../types/store';

function normalizeTimestamp(val: unknown): string {
  if (typeof val === 'string') return val;
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

export function useMyOrders(uid: string | undefined, authReady: boolean) {
  return useQuery<Order[]>({
    queryKey: ['my-orders', uid],
    enabled: authReady && Boolean(uid),
    staleTime: 20_000,
    queryFn: async () => {
      if (!uid) return [];
      try {
        const q = query(
          collection(db, 'orders'),
          where('uid', '==', uid),
          limit(50),
        );
        const snap = await getDocs(q);
        const orders = snap.docs.map((d) => {
          const data = d.data() as Order;
          return {
            ...data,
            id: d.id,
            createdAt: normalizeTimestamp(data.createdAt),
            updatedAt: normalizeTimestamp(data.updatedAt),
          };
        });
        orders.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
        return orders;
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, 'orders');
      }
    },
  });
}

export function useAdminOrders(isAdmin: boolean) {
  return useQuery<Order[]>({
    queryKey: ['admin-orders', isAdmin],
    enabled: isAdmin,
    staleTime: 15_000,
    queryFn: async () => {
      try {
        const q = query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(100));
        const snap = await getDocs(q);
        return snap.docs.map((d) => {
          const data = d.data() as Order;
          return {
            ...data,
            id: d.id,
            createdAt: normalizeTimestamp(data.createdAt),
            updatedAt: normalizeTimestamp(data.updatedAt),
          };
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, 'orders');
      }
    },
  });
}

export async function lookupOrderTracking(orderNumber: string): Promise<OrderTracking | null> {
  const cleaned = orderNumber.trim().toUpperCase();
  if (!cleaned || !/^[A-Z0-9_-]{4,32}$/.test(cleaned)) {
    return null;
  }
  const snap = await getDoc(doc(db, 'orderTracking', cleaned));
  if (!snap.exists()) return null;
  const data = snap.data() as OrderTracking;
  return {
    ...data,
    createdAt: normalizeTimestamp(data.createdAt),
    updatedAt: normalizeTimestamp(data.updatedAt),
  };
}
