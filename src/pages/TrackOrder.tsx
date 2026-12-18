import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Box, CheckCircle2, Clock, PackageCheck, PauseCircle, Search, Truck, XCircle } from 'lucide-react';
import { lookupOrderTracking } from '../hooks/useOrders';
import { formatBDT, formatShortDate } from '../lib/format';
import type { OrderStatus, OrderTracking } from '../types/store';

const STEPS: Array<{ key: OrderStatus; label: string }> = [
  { key: 'pending', label: 'Placed' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'packed', label: 'Packed' },
  { key: 'shipped', label: 'Shipped' },
  { key: 'out_for_delivery', label: 'Out for Delivery' },
  { key: 'delivered', label: 'Delivered' },
];

export default function TrackOrder() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialOrder = searchParams.get('order') || '';

  const [orderInput, setOrderInput] = useState(initialOrder);
  const [tracking, setTracking] = useState<OrderTracking | null>(null);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  const runLookup = async (code: string) => {
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) return;
    setLoading(true);
    setSearched(true);
    try {
      const result = await lookupOrderTracking(trimmed);
      setTracking(result);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialOrder) void runLookup(initialOrder);
  }, [initialOrder]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = orderInput.trim().toUpperCase();
    if (!cleaned) return;
    setSearchParams({ order: cleaned });
    void runLookup(cleaned);
  };

  const activeIdx = tracking ? STEPS.findIndex((s) => s.key === tracking.status) : -1;

  return (
    <div className="max-w-3xl mx-auto px-3 sm:px-6 py-6 sm:py-10 space-y-5">
      <div className="space-y-1">
        <h1 className="text-xl sm:text-2xl font-bold text-[#081B33]">Track Your Order</h1>
        <p className="text-xs sm:text-sm text-slate-500">
          Enter your RODROW order number (e.g. RDR-104281) to view real-time courier and delivery progress.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={orderInput}
            onChange={(e) => setOrderInput(e.target.value)}
            placeholder="RDR-XXXXXX"
            aria-label="Order number"
            className="w-full h-10 pl-9 pr-3 text-xs sm:text-sm font-mono uppercase border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#FF5500]"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="h-10 px-5 rounded-lg bg-[#FF5500] text-white text-xs sm:text-sm font-semibold hover:bg-[#E04800] cursor-pointer"
        >
          {loading ? 'Searching...' : 'Track'}
        </button>
      </form>

      {searched && !loading && !tracking && (
        <div className="border border-slate-200 rounded-xl p-8 text-center bg-white space-y-2">
          <Clock className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-[#081B33]">No order found for &ldquo;{orderInput.toUpperCase()}&rdquo;</p>
          <p className="text-xs text-slate-500">Verify your order number from your receipt or check My Orders in Account.</p>
        </div>
      )}

      {tracking && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <p className="text-[11px] font-mono text-slate-500">Order ID</p>
              <p className="text-lg font-bold font-mono text-[#081B33]">{tracking.orderNumber}</p>
            </div>
            <div className="text-right">
              <p className="text-[11px] text-slate-500">Total ({tracking.paymentMethod.toUpperCase()})</p>
              <p className="text-lg font-bold font-mono tabular-nums text-[#FF5500]">{formatBDT(tracking.total)}</p>
            </div>
          </div>

          {tracking.status === 'cancelled' ? (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 flex items-start gap-3 text-xs sm:text-sm text-red-700">
              <XCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold">This order was cancelled.</p>
                {tracking.statusReason ? (
                  <p className="text-xs text-red-600">Reason: {tracking.statusReason}</p>
                ) : (
                  <p className="text-xs text-red-600">Contact RODROW support if you need help or a payment follow-up.</p>
                )}
              </div>
            </div>
          ) : tracking.status === 'on_hold' ? (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3 text-xs sm:text-sm text-amber-900">
              <PauseCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold">This order is currently on hold.</p>
                <p className="text-xs text-amber-800">
                  {tracking.statusReason
                    ? `Note: ${tracking.statusReason}`
                    : 'Our team is verifying order or payment details and will update you shortly.'}
                </p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
              {STEPS.map((step, idx) => {
                const completed = idx <= activeIdx;
                return (
                  <div key={step.key} className="space-y-2 text-center">
                    <div className={`h-1.5 rounded-full ${completed ? 'bg-[#FF5500]' : 'bg-slate-200'}`} />
                    <div className="flex flex-col items-center gap-1">
                      {idx === 0 && <CheckCircle2 className={`w-4 h-4 ${completed ? 'text-[#FF5500]' : 'text-slate-300'}`} />}
                      {idx === 1 && <PackageCheck className={`w-4 h-4 ${completed ? 'text-[#FF5500]' : 'text-slate-300'}`} />}
                      {idx === 2 && <Box className={`w-4 h-4 ${completed ? 'text-[#FF5500]' : 'text-slate-300'}`} />}
                      {idx === 3 && <Truck className={`w-4 h-4 ${completed ? 'text-[#FF5500]' : 'text-slate-300'}`} />}
                      {idx === 4 && <Truck className={`w-4 h-4 ${completed ? 'text-[#FF5500]' : 'text-slate-300'}`} />}
                      {idx === 5 && <CheckCircle2 className={`w-4 h-4 ${completed ? 'text-emerald-600' : 'text-slate-300'}`} />}
                      <span className={`text-[10px] font-semibold leading-tight ${completed ? 'text-[#081B33]' : 'text-slate-400'}`}>
                        {step.label}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-slate-100 text-xs">
            <div>
              <p className="text-slate-500">Destination</p>
              <p className="font-semibold text-[#081B33]">{tracking.district}</p>
            </div>
            <div>
              <p className="text-slate-500">Items</p>
              <p className="font-semibold font-mono tabular-nums text-[#081B33]">{tracking.itemCount}</p>
            </div>
            <div>
              <p className="text-slate-500">Courier Partner</p>
              <p className="font-semibold text-[#081B33]">{tracking.courierProvider || 'Assigning...'}</p>
            </div>
            <div>
              <p className="text-slate-500">{tracking.trackingCode ? 'Courier Tracking' : 'Placed On'}</p>
              <p className="font-semibold font-mono text-[#081B33]">
                {tracking.trackingCode || formatShortDate(tracking.createdAt)}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
