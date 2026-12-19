import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Box, Check, CheckCircle2, Clock, Copy, PackageCheck, PauseCircle, Search, Truck, XCircle } from 'lucide-react';
import { lookupOrderTracking } from '../hooks/useOrders';
import { formatBDT, formatShortDate } from '../lib/format';
import { copyText } from '../lib/platform';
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
  const [copiedCode, setCopiedCode] = useState(false);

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
    if (initialOrder) {
      setOrderInput(initialOrder);
      void runLookup(initialOrder);
    }
  }, [initialOrder]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = orderInput.trim().toUpperCase();
    if (!cleaned) return;
    setSearchParams({ order: cleaned });
    void runLookup(cleaned);
  };

  const activeIdx = tracking ? STEPS.findIndex((s) => s.key === tracking.status) : -1;
  const progressPct = activeIdx >= 0 ? Math.round((activeIdx / (STEPS.length - 1)) * 100) : 0;

  return (
    <div className="max-w-3xl mx-auto px-3 sm:px-6 py-6 sm:py-10 space-y-5">
      <div className="space-y-1">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#081B33]">Track Your Order</h1>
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
            className="w-full h-11 pl-9 pr-3 text-xs sm:text-sm font-mono uppercase border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#FF5500]"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="h-11 px-6 rounded-lg bg-[#FF5500] text-white text-xs sm:text-sm font-semibold hover:bg-[#E04800] disabled:opacity-60 cursor-pointer"
        >
          {loading ? 'Searching...' : 'Track'}
        </button>
      </form>

      {searched && !loading && !tracking && (
        <div className="border border-slate-200 rounded-2xl p-8 text-center bg-white space-y-2">
          <Clock className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-[#081B33]">No order found for &ldquo;{orderInput.toUpperCase()}&rdquo;</p>
          <p className="text-xs text-slate-500">Verify your order number from your confirmation email or check My Orders in Account.</p>
        </div>
      )}

      {tracking && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">Order ID</p>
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
            <div className="space-y-3">
              <div className="relative h-1.5 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    tracking.status === 'delivered' ? 'bg-emerald-500' : 'bg-[#FF5500]'
                  }`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {STEPS.map((step, idx) => {
                  const completed = idx <= activeIdx;
                  const isCurrent = idx === activeIdx;
                  return (
                    <div key={step.key} className="flex flex-col items-center text-center gap-1.5">
                      <div
                        className={`w-7 h-7 rounded-full flex items-center justify-center border ${
                          completed
                            ? idx === 5
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-600'
                              : 'bg-orange-50 border-[#FF5500]/30 text-[#FF5500]'
                            : 'bg-white border-slate-200 text-slate-300'
                        } ${isCurrent ? 'ring-2 ring-offset-1 ring-[#FF5500]/30' : ''}`}
                      >
                        {idx === 0 && <CheckCircle2 className="w-3.5 h-3.5" />}
                        {idx === 1 && <PackageCheck className="w-3.5 h-3.5" />}
                        {idx === 2 && <Box className="w-3.5 h-3.5" />}
                        {idx === 3 && <Truck className="w-3.5 h-3.5" />}
                        {idx === 4 && <Truck className="w-3.5 h-3.5" />}
                        {idx === 5 && <CheckCircle2 className="w-3.5 h-3.5" />}
                      </div>
                      <span className={`text-[10px] leading-tight ${completed ? 'font-semibold text-[#081B33]' : 'text-slate-400'}`}>
                        {step.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-slate-100 text-xs">
            <div>
              <p className="text-slate-500">Destination</p>
              <p className="font-semibold text-[#081B33] mt-0.5">{tracking.district}</p>
            </div>
            <div>
              <p className="text-slate-500">Items</p>
              <p className="font-semibold font-mono tabular-nums text-[#081B33] mt-0.5">{tracking.itemCount}</p>
            </div>
            <div>
              <p className="text-slate-500">Courier Partner</p>
              <p className="font-semibold text-[#081B33] mt-0.5">{tracking.courierProvider || 'Assigning...'}</p>
            </div>
            <div>
              <p className="text-slate-500">{tracking.trackingCode ? 'Courier Tracking' : 'Placed On'}</p>
              {tracking.trackingCode ? (
                <div className="inline-flex items-center gap-1.5 mt-0.5">
                  <p className="font-semibold font-mono text-[#081B33]">{tracking.trackingCode}</p>
                  <button
                    type="button"
                    onClick={() => {
                      void copyText(tracking.trackingCode || '').then(() => {
                        setCopiedCode(true);
                        setTimeout(() => setCopiedCode(false), 1800);
                      });
                    }}
                    aria-label="Copy courier tracking code"
                    className="text-slate-400 hover:text-[#FF5500] cursor-pointer"
                  >
                    {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              ) : (
                <p className="font-semibold font-mono text-[#081B33] mt-0.5">{formatShortDate(tracking.createdAt)}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
