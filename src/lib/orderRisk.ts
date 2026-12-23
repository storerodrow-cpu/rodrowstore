import { normalizeBdPhone } from './pricing';
import type { Order } from '../types/store';

export type OrderRiskLevel = 'new' | 'trusted' | 'low' | 'medium' | 'high';

export interface CustomerOrderRiskSummary {
  level: OrderRiskLevel;
  label: string;
  totalOrders: number;
  deliveredCount: number;
  cancelledCount: number;
  adminCancelledCount: number;
  onHoldCount: number;
  returnCount: number;
  activeCount: number;
  duplicateActiveOrders: number;
  successRatePct: number | null;
  cancelRatePct: number;
  reasons: string[];
}

export function isAdminCancelledOrder(order: Pick<Order, 'status' | 'cancelFault' | 'statusReason'>): boolean {
  if (order.status !== 'cancelled') return false;
  if (order.cancelFault === 'admin') return true;
  if (order.cancelFault === 'customer') return false;
  const reason = (order.statusReason || '').trim().toLowerCase();
  return reason.startsWith('[admin cancel]') || reason.startsWith('[store cancel]');
}

export function buildPhoneRiskMap(orders: Order[]): Map<string, CustomerOrderRiskSummary> {
  const grouped = new Map<string, Order[]>();

  for (const order of orders) {
    const key = normalizeBdPhone(order.phone || '');
    if (!key) continue;
    const list = grouped.get(key) || [];
    list.push(order);
    grouped.set(key, list);
  }

  const map = new Map<string, CustomerOrderRiskSummary>();

  for (const [phoneKey, list] of grouped.entries()) {
    const totalOrders = list.length;
    const deliveredCount = list.filter((o) => o.status === 'delivered').length;
    const adminCancelledCount = list.filter((o) => isAdminCancelledOrder(o)).length;
    const cancelledCount = list.filter((o) => o.status === 'cancelled' && !isAdminCancelledOrder(o)).length;
    const onHoldCount = list.filter((o) => o.status === 'on_hold').length;
    const returnCount = list.filter(
      (o) => o.returnStatus === 'requested' || o.returnStatus === 'approved',
    ).length;
    const activeCount = list.filter(
      (o) =>
        o.status === 'pending' ||
        o.status === 'on_hold' ||
        o.status === 'confirmed' ||
        o.status === 'packed',
    ).length;

    const faultEvents = cancelledCount + returnCount;
    const resolvedCount = deliveredCount + cancelledCount;
    const successRatePct = resolvedCount > 0 ? Math.round((deliveredCount / resolvedCount) * 100) : null;
    const customerRelevantTotal = totalOrders - adminCancelledCount;
    const cancelRatePct =
      customerRelevantTotal > 0 ? Math.round((cancelledCount / customerRelevantTotal) * 100) : 0;

    const reasons: string[] = [];
    if (activeCount >= 2) {
      reasons.push(`${activeCount} open orders from same phone`);
    }
    if (cancelledCount >= 2) {
      reasons.push(`${cancelledCount} customer-cancelled orders`);
    } else if (cancelledCount === 1 && deliveredCount === 0) {
      reasons.push('Previous order cancelled by customer');
    }
    if (returnCount >= 1) {
      reasons.push(`${returnCount} returned order${returnCount === 1 ? '' : 's'}`);
    }
    if (onHoldCount >= 1) {
      reasons.push(`${onHoldCount} order${onHoldCount === 1 ? '' : 's'} placed on hold`);
    }
    if (adminCancelledCount >= 1) {
      reasons.push(`${adminCancelledCount} admin-cancelled (excluded)`);
    }

    let level: OrderRiskLevel = 'new';
    let label = 'New Buyer';

    if (
      (faultEvents >= 2 && deliveredCount === 0) ||
      (cancelledCount >= 3 && cancelRatePct >= 50) ||
      returnCount >= 2 ||
      activeCount >= 3
    ) {
      level = 'high';
      label = 'High Risk';
    } else if (
      cancelledCount >= 2 ||
      (cancelledCount >= 1 && deliveredCount === 0) ||
      returnCount >= 1 ||
      activeCount >= 2 ||
      onHoldCount >= 1
    ) {
      level = 'medium';
      label = activeCount >= 2 ? 'Duplicate Watch' : returnCount >= 1 ? 'Return Watch' : 'Medium Risk';
    } else if (deliveredCount >= 2 && faultEvents === 0) {
      level = 'trusted';
      label = 'Trusted Buyer';
    } else if (deliveredCount >= 1) {
      level = 'low';
      label = 'Repeat Buyer';
    }

    map.set(phoneKey, {
      level,
      label,
      totalOrders,
      deliveredCount,
      cancelledCount,
      adminCancelledCount,
      onHoldCount,
      returnCount,
      activeCount,
      duplicateActiveOrders: activeCount >= 2 ? activeCount : 0,
      successRatePct,
      cancelRatePct,
      reasons,
    });
  }

  return map;
}

export function getRiskBadgeClass(level: OrderRiskLevel): string {
  switch (level) {
    case 'high':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'medium':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'trusted':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'low':
      return 'bg-sky-50 text-sky-700 border-sky-200';
    default:
      return 'bg-slate-50 text-slate-600 border-slate-200';
  }
}
