import { useQuery } from '@tanstack/react-query';
import { collection, doc, getDocs, limit, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { Review } from '../types/store';

function normalizeTimestamp(val: unknown): string {
  if (typeof val === 'string') return val;
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

export function useProductReviews(productId: string | undefined) {
  return useQuery<Review[]>({
    queryKey: ['product-reviews', productId],
    enabled: Boolean(productId),
    staleTime: 30_000,
    queryFn: async () => {
      if (!productId) return [];
      try {
        const q = query(
          collection(db, 'reviews'),
          where('productId', '==', productId),
          limit(30),
        );
        const snap = await getDocs(q);
        const list = snap.docs.map((d) => {
          const data = d.data() as Review;
          return {
            ...data,
            id: d.id,
            createdAt: normalizeTimestamp(data.createdAt),
          };
        });
        list.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
        return list;
      } catch {
        return [];
      }
    },
  });
}

export async function createVerifiedReview(params: {
  productId: string;
  uid: string;
  userName: string;
  orderId: string;
  rating: number;
  comment: string;
  images: string[];
}): Promise<void> {
  const reviewId = `${params.uid}_${params.productId}`;
  try {
    await setDoc(doc(db, 'reviews', reviewId), {
      productId: params.productId,
      uid: params.uid,
      userName: params.userName.trim().slice(0, 100) || 'Verified Buyer',
      orderId: params.orderId,
      rating: Math.min(5, Math.max(1, Math.round(params.rating))),
      comment: params.comment.trim().slice(0, 1500),
      images: params.images.slice(0, 3),
      verifiedPurchase: true,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reviews/${reviewId}`);
  }
}
