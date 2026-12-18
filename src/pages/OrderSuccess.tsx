import { Link, useLocation, useParams } from 'react-router-dom';
import { CheckCircle2, PackageSearch, ShoppingBag } from 'lucide-react';
import { formatBDT } from '../lib/format';
import type { OrderItem, PaymentMethodId } from '../types/store';

interface SuccessState {
  orderNumber?: string;
  total?: number;
  subtotal?: number;
  deliveryCharge?: number;
  codFee?: number;
  discount?: number;
  paymentMethod?: PaymentMethodId;
  district?: string;
  customerName?: string;
  items?: OrderItem[];
}

export default function OrderSuccess() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const state = (location.state as SuccessState | null) || {};
  const orderNumber = state.orderNumber || id || 'RDR-CONFIRMED';

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
      <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
        <div className="text-center space-y-2.5 border-b border-slate-200 pb-6">
          <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <p className="text-xs font-mono font-semibold text-[#FF5500]">{orderNumber}</p>
          <h1 className="text-2xl font-bold text-[#081B33]">Order Confirmed</h1>
          <p className="text-sm text-slate-600">
            Thank you{state.customerName ? `, ${state.customerName}` : ''}. Your order has been received and is queued for dispatch.
          </p>
        </div>

        {state.items && state.items.length > 0 && (
          <div className="space-y-3 border-b border-slate-200 pb-5">
            <h2 className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Items</h2>
            {state.items.map((item, idx) => (
              <div key={`${item.productId}-${idx}`} className="flex justify-between text-sm">
                <span className="text-[#081B33]">
                  {item.name} × {item.quantity}
                  {item.variant ? ` (${item.variant})` : ''}
                </span>
                <span className="font-mono tabular-nums font-medium text-[#081B33]">
                  {formatBDT(item.lineTotal)}
                </span>
              </div>
            ))}
          </div>
        )}

        {typeof state.total === 'number' && (
          <div className="space-y-1.5 text-sm">
            {typeof state.subtotal === 'number' && (
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">{formatBDT(state.subtotal)}</span>
              </div>
            )}
            {typeof state.deliveryCharge === 'number' && (
              <div className="flex justify-between text-slate-600">
                <span>Delivery ({state.district || 'Bangladesh'})</span>
                <span className="font-mono tabular-nums">{formatBDT(state.deliveryCharge)}</span>
              </div>
            )}
            {typeof state.codFee === 'number' && state.codFee > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>Cash on Delivery Fee</span>
                <span className="font-mono tabular-nums">+{formatBDT(state.codFee)}</span>
              </div>
            )}
            {typeof state.discount === 'number' && state.discount > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Coupon Discount</span>
                <span className="font-mono tabular-nums">-{formatBDT(state.discount)}</span>
              </div>
            )}
            <div className="flex justify-between text-base font-bold text-[#081B33] pt-2 border-t border-slate-100">
              <span>Total ({state.paymentMethod?.toUpperCase() || 'Confirmed'})</span>
              <span className="font-mono tabular-nums text-[#FF5500]">{formatBDT(state.total)}</span>
            </div>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <Link
            to={`/track?order=${encodeURIComponent(orderNumber)}`}
            className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#081B33] text-white text-xs sm:text-sm font-semibold hover:bg-[#102A4C] transition-colors"
          >
            <PackageSearch className="w-4 h-4" />
            <span>Track Order Status</span>
          </Link>
          <Link
            to="/shop"
            className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border border-slate-300 bg-white text-[#081B33] text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-colors"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Continue Shopping</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
