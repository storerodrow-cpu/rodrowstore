import { useMemo, useState } from 'react';
import { Eye, Printer, Search, Truck, X } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { useAdminOrders } from '../hooks/useOrders';
import { useAuth } from '../hooks/useAuth';
import { createCustomerNotification, recordAuditLog } from '../hooks/useStoreExtras';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatBDT, formatShortDate } from '../lib/format';
import { printPage } from '../lib/platform';
import { useToastStore } from '../store/toastStore';
import type { CourierProvider, Order, OrderStatus, PaymentStatus } from '../types/store';

const STATUS_FILTERS: Array<'all' | OrderStatus> = [
  'all',
  'pending',
  'confirmed',
  'packed',
  'shipped',
  'out_for_delivery',
  'delivered',
  'cancelled',
];

export default function AdminOrders() {
  const { user, isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const { data: orders = [], isLoading } = useAdminOrders(isAdmin);
  const pushToast = useToastStore((s) => s.push);

  const [filter, setFilter] = useState<'all' | OrderStatus>('all');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState<OrderStatus>('confirmed');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [courierInput, setCourierInput] = useState<CourierProvider>('Pathao');
  const [trackingInput, setTrackingInput] = useState('');
  const [updating, setUpdating] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (filter !== 'all' && o.status !== filter) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.phone.toLowerCase().includes(q) ||
        (o.trxId || '').toLowerCase().includes(q)
      );
    });
  }, [orders, filter, search]);

  const inspectOrder = (order: Order) => {
    setSelectedOrder(order);
    setCourierInput(order.courierProvider || 'Pathao');
    setTrackingInput(order.trackingCode || '');
  };

  const handleUpdateOrder = async (
    order: Order,
    nextStatus: OrderStatus,
    nextPaymentStatus: PaymentStatus,
    courier?: CourierProvider,
    trackingCode?: string,
  ) => {
    setUpdating(true);
    try {
      const batch = writeBatch(db);
      const orderPatch: Record<string, unknown> = {
        status: nextStatus,
        paymentStatus: nextPaymentStatus,
        updatedAt: serverTimestamp(),
      };
      const trackPatch: Record<string, unknown> = {
        status: nextStatus,
        paymentStatus: nextPaymentStatus,
        updatedAt: serverTimestamp(),
      };
      if (courier) {
        orderPatch.courierProvider = courier;
        trackPatch.courierProvider = courier;
      }
      if (trackingCode !== undefined && trackingCode.trim()) {
        orderPatch.trackingCode = trackingCode.trim();
        trackPatch.trackingCode = trackingCode.trim();
      }

      batch.update(doc(db, 'orders', order.id), orderPatch);
      batch.update(doc(db, 'orderTracking', order.orderNumber), trackPatch);
      await batch.commit();

      await createCustomerNotification({
        uid: order.uid,
        orderNumber: order.orderNumber,
        title: `Order ${order.orderNumber} is ${nextStatus.replace(/_/g, ' ')}`,
        body: trackingCode?.trim()
          ? `Dispatched via ${courier || order.courierProvider || 'Courier'} (Tracking: ${trackingCode.trim()}).`
          : `Order status updated to ${nextStatus.replace(/_/g, ' ')}.`,
      });
      await recordAuditLog({
        actorUid: user?.uid || 'admin',
        actorEmail: user?.email || 'admin',
        action: 'ORDER_UPDATE',
        target: order.orderNumber,
        details: `status=${nextStatus}, payment=${nextPaymentStatus}`,
      });

      await queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      setSelectedOrder((prev) =>
        prev && prev.id === order.id
          ? {
              ...prev,
              status: nextStatus,
              paymentStatus: nextPaymentStatus,
              ...(courier ? { courierProvider: courier } : {}),
              ...(trackingCode?.trim() ? { trackingCode: trackingCode.trim() } : {}),
            }
          : prev,
      );
      pushToast(`Order ${order.orderNumber} updated`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
    } finally {
      setUpdating(false);
    }
  };

  const handleBulkUpdate = async () => {
    if (selectedIds.length === 0) return;
    setUpdating(true);
    try {
      const batch = writeBatch(db);
      for (const id of selectedIds) {
        const ord = orders.find((o) => o.id === id);
        if (!ord) continue;
        batch.update(doc(db, 'orders', ord.id), { status: bulkStatus, updatedAt: serverTimestamp() });
        batch.update(doc(db, 'orderTracking', ord.orderNumber), { status: bulkStatus, updatedAt: serverTimestamp() });
      }
      await batch.commit();
      await queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      pushToast(`Updated ${selectedIds.length} orders to ${bulkStatus}`, 'success');
      setSelectedIds([]);
    } catch {
      pushToast('Bulk status update failed.', 'error');
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-xl font-bold text-[#081B33]">Orders &amp; Fulfillment</h1>
          <p className="text-xs text-slate-500">Verify TrxIDs, assign Pathao/Steadfast/RedX couriers, and print invoices.</p>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order #, phone, TrxID"
            className="w-full h-9 pl-8 pr-3 text-xs border border-slate-300 rounded-lg bg-white"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {STATUS_FILTERS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setFilter(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize whitespace-nowrap shrink-0 cursor-pointer ${
                filter === s ? 'bg-[#081B33] text-white' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {s.replace(/_/g, ' ')}
            </button>
          ))}
        </div>

        {selectedIds.length > 0 && (
          <div className="flex items-center gap-2 bg-orange-50 border border-orange-200 px-3 py-1.5 rounded-lg">
            <span className="text-xs font-semibold text-[#081B33]">{selectedIds.length} selected</span>
            <select
              value={bulkStatus}
              onChange={(e) => setBulkStatus(e.target.value as OrderStatus)}
              className="h-7 px-2 text-xs border border-slate-300 rounded bg-white"
            >
              <option value="confirmed">Confirmed</option>
              <option value="packed">Packed</option>
              <option value="shipped">Shipped</option>
              <option value="out_for_delivery">Out for delivery</option>
              <option value="delivered">Delivered</option>
            </select>
            <button
              type="button"
              disabled={updating}
              onClick={() => void handleBulkUpdate()}
              className="h-7 px-2.5 rounded bg-[#FF5500] text-white text-xs font-semibold cursor-pointer"
            >
              Apply
            </button>
          </div>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden print:hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase">
                <th className="py-3 px-3 w-8">
                  <input
                    type="checkbox"
                    checked={filtered.length > 0 && selectedIds.length === filtered.length}
                    onChange={(e) => setSelectedIds(e.target.checked ? filtered.map((o) => o.id) : [])}
                    aria-label="Select all orders"
                  />
                </th>
                <th className="py-3 px-3">Order</th>
                <th className="py-3 px-3">Customer</th>
                <th className="py-3 px-3">Payment</th>
                <th className="py-3 px-3">Status / Courier</th>
                <th className="py-3 px-3 text-right">Total</th>
                <th className="py-3 px-3 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {isLoading ? (
                <tr><td colSpan={7} className="py-8 text-center text-slate-500">Loading orders...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={7} className="py-8 text-center text-slate-500">No matching orders found.</td></tr>
              ) : (
                filtered.map((order) => (
                  <tr key={order.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(order.id)}
                        onChange={(e) =>
                          setSelectedIds((prev) =>
                            e.target.checked ? [...prev, order.id] : prev.filter((x) => x !== order.id),
                          )
                        }
                        aria-label={`Select order ${order.orderNumber}`}
                      />
                    </td>
                    <td className="py-3 px-3">
                      <p className="font-mono font-bold text-[#081B33]">{order.orderNumber}</p>
                      <p className="text-[11px] text-slate-500">{formatShortDate(order.createdAt)}</p>
                    </td>
                    <td className="py-3 px-3">
                      <p className="font-medium text-[#081B33]">{order.customerName}</p>
                      <p className="text-[11px] font-mono text-slate-500">{order.phone} · {order.district}</p>
                    </td>
                    <td className="py-3 px-3">
                      <p className="font-semibold uppercase text-[#081B33]">{order.paymentMethod}</p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        {order.trxId ? `Trx: ${order.trxId}` : order.paymentStatus}
                      </p>
                    </td>
                    <td className="py-3 px-3">
                      <span className="capitalize font-semibold text-[#FF5500]">{order.status.replace(/_/g, ' ')}</span>
                      {order.courierProvider && (
                        <p className="text-[10px] text-slate-500">{order.courierProvider} {order.trackingCode ? `(${order.trackingCode})` : ''}</p>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-[#081B33]">
                      {formatBDT(order.total)}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => inspectOrder(order)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-[#081B33] hover:bg-slate-100 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Manage</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Order Detail & Printable Packing Slip Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 print:static print:bg-white print:p-0" role="dialog" aria-modal="true">
          <div className="bg-white rounded-xl border border-slate-200 max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 space-y-4 print:border-0 print:max-h-none">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">RODROW Packing Slip / Invoice</p>
                <h2 className="text-base font-bold font-mono text-[#081B33]">{selectedOrder.orderNumber}</h2>
                <p className="text-xs text-slate-500">{formatShortDate(selectedOrder.createdAt)}</p>
              </div>
              <div className="flex items-center gap-2 print:hidden">
                <button
                  type="button"
                  onClick={printPage}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-[#081B33] hover:bg-slate-50 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
                <button type="button" onClick={() => setSelectedOrder(null)} aria-label="Close order details" className="p-1 text-slate-400">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="text-xs space-y-1 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
              <p className="font-semibold text-[#081B33]">{selectedOrder.customerName} · {selectedOrder.phone}</p>
              <p className="text-slate-600">
                {selectedOrder.address}, {selectedOrder.upazila ? `${selectedOrder.upazila}, ` : ''}{selectedOrder.district}
              </p>
              {selectedOrder.note && <p className="text-slate-500 italic">Note: {selectedOrder.note}</p>}
            </div>

            <div className="space-y-2 text-xs border-b border-slate-200 pb-3">
              {selectedOrder.items.map((item, i) => (
                <div key={i} className="flex justify-between">
                  <span>{item.name} × {item.quantity} {item.variant ? `(${item.variant})` : ''}</span>
                  <span className="font-mono tabular-nums font-semibold">{formatBDT(item.lineTotal)}</span>
                </div>
              ))}
              <div className="flex justify-between text-slate-500 pt-1">
                <span>Delivery</span>
                <span className="font-mono tabular-nums">{formatBDT(selectedOrder.deliveryCharge)}</span>
              </div>
              {typeof selectedOrder.codFee === 'number' && selectedOrder.codFee > 0 && (
                <div className="flex justify-between text-slate-500">
                  <span>Cash on Delivery Fee</span>
                  <span className="font-mono tabular-nums">+{formatBDT(selectedOrder.codFee)}</span>
                </div>
              )}
              {selectedOrder.discount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount ({selectedOrder.couponCode})</span>
                  <span className="font-mono tabular-nums">-{formatBDT(selectedOrder.discount)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-bold text-[#081B33] pt-1 border-t border-slate-100">
                <span>Total</span>
                <span className="font-mono tabular-nums text-[#FF5500]">{formatBDT(selectedOrder.total)}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 print:hidden">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">Order Status</label>
                <select
                  disabled={updating}
                  value={selectedOrder.status}
                  onChange={(e) =>
                    void handleUpdateOrder(
                      selectedOrder,
                      e.target.value as OrderStatus,
                      selectedOrder.paymentStatus,
                    )
                  }
                  className="w-full px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
                >
                  <option value="pending">Pending</option>
                  <option value="confirmed">Confirmed</option>
                  <option value="packed">Packed</option>
                  <option value="shipped">Shipped</option>
                  <option value="out_for_delivery">Out for delivery</option>
                  <option value="delivered">Delivered</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">Payment / Refund Status</label>
                <select
                  disabled={updating}
                  value={selectedOrder.paymentStatus}
                  onChange={(e) =>
                    void handleUpdateOrder(
                      selectedOrder,
                      selectedOrder.status,
                      e.target.value as PaymentStatus,
                    )
                  }
                  className="w-full px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
                >
                  <option value="pending">Pending Verification</option>
                  <option value="verified">Verified</option>
                  <option value="cod_due">COD Due</option>
                  <option value="failed">Failed / Invalid TrxID</option>
                  <option value="refunded">Refunded</option>
                </select>
              </div>
            </div>

            {/* Courier Assignment */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2 print:hidden">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#081B33]">
                <Truck className="w-3.5 h-3.5 text-[#FF5500]" />
                <span>Assign Courier &amp; Consignment ID</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={courierInput}
                  onChange={(e) => setCourierInput(e.target.value as CourierProvider)}
                  className="h-8 px-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Pathao">Pathao</option>
                  <option value="Steadfast">Steadfast</option>
                  <option value="RedX">RedX</option>
                  <option value="Own Rider">Own Rider</option>
                </select>
                <input
                  type="text"
                  value={trackingInput}
                  onChange={(e) => setTrackingInput(e.target.value)}
                  placeholder="Consignment ID"
                  className="h-8 px-2.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                />
                <button
                  type="button"
                  disabled={updating}
                  onClick={() =>
                    void handleUpdateOrder(
                      selectedOrder,
                      selectedOrder.status === 'pending' ? 'shipped' : selectedOrder.status,
                      selectedOrder.paymentStatus,
                      courierInput,
                      trackingInput,
                    )
                  }
                  className="h-8 px-3 rounded-lg bg-[#081B33] text-white text-xs font-semibold cursor-pointer"
                >
                  Assign &amp; Notify
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
