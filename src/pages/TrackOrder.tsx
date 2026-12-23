import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Box,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  MapPin,
  PackageCheck,
  PauseCircle,
  RefreshCw,
  RotateCcw,
  Search,
  Truck,
  Warehouse,
  XCircle,
} from 'lucide-react';
import { lookupOrderTracking } from '../hooks/useOrders';
import { formatBDT, formatShortDate } from '../lib/format';
import {
  PATHAO_PIPELINE_STEPS,
  getPathaoPublicTrackingUrl,
  mapPathaoStatusToPipeline,
} from '../lib/pathao';
import { fetchPublicPathaoTracking, type PublicPathaoTrackResult } from '../lib/pathaoClient';
import { copyText } from '../lib/platform';
import type { OrderStatus, OrderTracking } from '../types/store';

const STORE_STEPS: Array<{ key: OrderStatus; label: string }> = [
  { key: 'pending', label: 'Placed' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'packed', label: 'Packed' },
  { key: 'shipped', label: 'Shipped' },
  { key: 'out_for_delivery', label: 'Out for Delivery' },
  { key: 'delivered', label: 'Delivered' },
];

const WAREHOUSE_PREP_STEPS: Array<{ key: OrderStatus; label: string }> = [
  { key: 'pending', label: 'Order Placed' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'packed', label: 'Packed Ready' },
];

function getPathaoStageIcon(stageKey: string) {
  switch (stageKey) {
    case 'pickup_requested':
      return <Clock className="w-3.5 h-3.5" />;
    case 'picked':
      return <PackageCheck className="w-3.5 h-3.5" />;
    case 'sorting_hub':
      return <Warehouse className="w-3.5 h-3.5" />;
    case 'in_transit':
      return <Truck className="w-3.5 h-3.5" />;
    case 'last_mile_hub':
      return <Building2 className="w-3.5 h-3.5" />;
    case 'out_for_delivery':
      return <MapPin className="w-3.5 h-3.5" />;
    default:
      return <CheckCircle2 className="w-3.5 h-3.5" />;
  }
}

export default function TrackOrder() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialOrder = searchParams.get('order') || '';

  const [orderInput, setOrderInput] = useState(initialOrder);
  const [tracking, setTracking] = useState<OrderTracking | null>(null);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const [livePathao, setLivePathao] = useState<PublicPathaoTrackResult | null>(null);
  const [loadingPathao, setLoadingPathao] = useState(false);

  const loadLivePathao = async (consignmentId: string, forceRefresh = false) => {
    setLoadingPathao(true);
    try {
      const live = await fetchPublicPathaoTracking(consignmentId, forceRefresh);
      setLivePathao(live);
    } finally {
      setLoadingPathao(false);
    }
  };

  const runLookup = async (code: string) => {
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) return;
    setLoading(true);
    setSearched(true);
    setLivePathao(null);
    try {
      const result = await lookupOrderTracking(trimmed);
      setTracking(result);
      if (result?.courierProvider === 'Pathao' && result.trackingCode) {
        void loadLivePathao(result.trackingCode, false);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialOrder) {
      setOrderInput(initialOrder);
      void runLookup(initialOrder);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialOrder]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = orderInput.trim().toUpperCase();
    if (!cleaned) return;
    setSearchParams({ order: cleaned });
    void runLookup(cleaned);
  };

  const isPathaoTracked = Boolean(
    tracking && tracking.courierProvider === 'Pathao' && tracking.trackingCode,
  );

  // Fallback mapping from Firestore status if Pathao server is temporarily unreachable
  const fallbackPathaoStage = tracking
    ? tracking.status === 'delivered'
      ? mapPathaoStatusToPipeline('Delivered', 'Delivered')
      : tracking.status === 'out_for_delivery'
        ? mapPathaoStatusToPipeline('Assigned_for_Delivery', 'Out for Delivery')
        : tracking.status === 'on_hold'
          ? mapPathaoStatusToPipeline('Hold', 'Hold')
          : mapPathaoStatusToPipeline('In_Transit', 'Shipped via Pathao')
    : null;

  const effectivePathaoStageIndex =
    livePathao?.ok && typeof livePathao.stageIndex === 'number'
      ? livePathao.stageIndex
      : (fallbackPathaoStage?.stageIndex ?? 0);

  const effectivePathaoLabel =
    livePathao?.ok && livePathao.label ? livePathao.label : (fallbackPathaoStage?.label ?? 'Booked with Pathao');

  const effectivePathaoSubtitle =
    livePathao?.ok && livePathao.subtitle
      ? livePathao.subtitle
      : (fallbackPathaoStage?.subtitle ?? 'Live parcel tracking active on Pathao Courier.');

  const activeIdx = tracking ? STORE_STEPS.findIndex((s) => s.key === tracking.status) : -1;
  const progressPct = activeIdx >= 0 ? Math.round((activeIdx / (STORE_STEPS.length - 1)) * 100) : 0;

  return (
    <div className="max-w-3xl mx-auto px-3 sm:px-6 py-6 sm:py-10 space-y-5">
      <div className="space-y-1">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#081B33]">Track Your Order</h1>
        <p className="text-xs sm:text-sm text-slate-500">
          Enter your RODROW order number (e.g. RDR-104281) to view store packing progress and live Pathao Courier updates.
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
          ) : tracking.status === 'on_hold' && !isPathaoTracked ? (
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
          ) : isPathaoTracked ? (
            <div className="space-y-5">
              {/* Phase 1: Store Warehouse Preparation (Placed -> Confirmed -> Packed) */}
              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  1. Store Preparation (RODROW)
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {WAREHOUSE_PREP_STEPS.map((st, idx) => (
                    <div
                      key={st.key}
                      className="flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <div className="min-w-0">
                        <p className="font-semibold text-[#081B33] truncate">{st.label}</p>
                        <p className="text-[10px] text-emerald-700">Step {idx + 1} done</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Phase 2: Live Pathao Courier Server Pipeline */}
              <div className="rounded-xl border border-orange-200 bg-orange-50/30 p-4 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FF5500] text-white text-[10px] font-bold uppercase tracking-wider">
                        <Truck className="w-3 h-3" />
                        <span>{livePathao?.ok ? 'Live Pathao Server Status' : 'Pathao Courier'}</span>
                      </span>
                      {livePathao?.ok && livePathao.orderStatus && (
                        <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[10.5px] font-mono font-semibold text-[#081B33]">
                          {livePathao.orderStatus}
                        </span>
                      )}
                    </div>
                    <h2 className="text-sm sm:text-base font-bold text-[#081B33] pt-0.5">
                      {loadingPathao ? 'Checking live Pathao courier status...' : effectivePathaoLabel}
                    </h2>
                    <p className="text-xs text-slate-600">{effectivePathaoSubtitle}</p>
                    {livePathao?.ok && livePathao.updatedAt && (
                      <p className="text-[11px] font-mono text-slate-500">
                        Pathao Updated: {formatShortDate(livePathao.updatedAt)}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={loadingPathao}
                      onClick={() => void loadLivePathao(tracking.trackingCode || '', true)}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#081B33] hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loadingPathao ? 'animate-spin' : ''}`} />
                      <span>Refresh Live</span>
                    </button>
                    {tracking.trackingCode && (
                      <a
                        href={getPathaoPublicTrackingUrl(tracking.trackingCode)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-[#FF5500]/40 bg-white text-xs font-semibold text-[#FF5500] hover:bg-orange-50"
                      >
                        <span>Track via Pathao</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>

                {livePathao?.ok && livePathao.alertKind && (
                  <div
                    className={`p-3 rounded-lg border flex items-start gap-2 text-xs ${
                      livePathao.alertKind === 'hold'
                        ? 'bg-amber-50 border-amber-200 text-amber-900'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">{livePathao.label}</p>
                      <p className="text-[11px] opacity-90">{livePathao.subtitle}</p>
                    </div>
                  </div>
                )}

                {/* 7-stage Pathao Pipeline Bar */}
                <div className="space-y-2.5 pt-1">
                  <div className="relative h-1.5 rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        effectivePathaoStageIndex === PATHAO_PIPELINE_STEPS.length - 1
                          ? 'bg-emerald-500'
                          : 'bg-[#FF5500]'
                      }`}
                      style={{
                        width: `${Math.round(
                          (Math.max(0, effectivePathaoStageIndex) / (PATHAO_PIPELINE_STEPS.length - 1)) * 100,
                        )}%`,
                      }}
                    />
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-7 gap-2">
                    {PATHAO_PIPELINE_STEPS.map((step, idx) => {
                      const completed = idx <= effectivePathaoStageIndex;
                      const isCurrent = idx === effectivePathaoStageIndex;
                      const isDeliveredStep = idx === PATHAO_PIPELINE_STEPS.length - 1;
                      return (
                        <div
                          key={step.key}
                          title={step.description}
                          className="flex flex-col items-center text-center gap-1.5"
                        >
                          <div
                            className={`w-7 h-7 rounded-full flex items-center justify-center border ${
                              completed
                                ? isDeliveredStep
                                  ? 'bg-emerald-50 border-emerald-300 text-emerald-600'
                                  : 'bg-white border-[#FF5500]/50 text-[#FF5500]'
                                : 'bg-white border-slate-200 text-slate-300'
                            } ${isCurrent ? 'ring-2 ring-offset-1 ring-[#FF5500]/40' : ''}`}
                          >
                            {getPathaoStageIcon(step.key)}
                          </div>
                          <span
                            className={`text-[10px] leading-tight ${
                              completed ? 'font-semibold text-[#081B33]' : 'text-slate-400'
                            }`}
                          >
                            {step.shortLabel}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-slate-500 pt-1">
                    Pathao syncs the 7 main delivery stages live here. For hub-to-hub logs on Pathao&apos;s panel, click{' '}
                    <span className="font-semibold text-[#081B33]">Track via Pathao</span> above.
                  </p>
                </div>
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
                {STORE_STEPS.map((step, idx) => {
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
              {tracking.status === 'packed' && (
                <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  Your parcel is packed at RODROW warehouse. Live courier hub updates (Picked → Sorting Hub → Transit → Delivery) will appear here once Pathao booking is completed.
                </p>
              )}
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
              <p className="text-slate-500">{tracking.trackingCode ? 'Consignment ID' : 'Placed On'}</p>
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

          {tracking.status === 'delivered' && (
            <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-slate-600">
                <RotateCcw className="w-4 h-4 text-[#FF5500] shrink-0" />
                <span>Need a size exchange or return within 7 days of delivery?</span>
              </div>
              <div className="flex items-center gap-3">
                <Link to="/policies/return-policy" className="text-slate-500 hover:text-[#081B33] underline">
                  Return Policy
                </Link>
                <Link
                  to="/account"
                  className="inline-flex items-center h-8 px-3 rounded-lg bg-[#081B33] text-white font-semibold hover:bg-[#102A4C]"
                >
                  Request Return / Exchange
                </Link>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
