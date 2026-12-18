import type { Order, Review } from '../types/store';
import { calculateDeliveryCharge as calcDelivery } from './pricing';

export { calculateDeliveryCharge } from './pricing';

export function findEligibleOrderForProduct(orders: Order[], productId: string): Order | null {
  for (const order of orders) {
    if (order.status === 'cancelled') continue;
    const matchesProductIds = Array.isArray(order.productIds) && order.productIds.includes(productId);
    const matchesItems = Array.isArray(order.items) && order.items.some((item) => item.productId === productId);
    if (matchesProductIds || matchesItems) return order;
  }
  return null;
}

export function calculateReviewSummary(reviews: Review[]): {
  averageRating: number;
  totalReviews: number;
} {
  if (reviews.length === 0) return { averageRating: 0, totalReviews: 0 };
  const sum = reviews.reduce((acc, r) => acc + Math.min(5, Math.max(1, r.rating)), 0);
  return {
    averageRating: Math.round((sum / reviews.length) * 10) / 10,
    totalReviews: reviews.length,
  };
}

export { calcDelivery };
