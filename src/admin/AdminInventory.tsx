import { useState } from 'react';
import { Minus, Plus, History } from 'lucide-react';
import { collection, doc, getDocs, limit, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { useQueryClient } from '@tanstack/react-query';
import { useProducts } from '../hooks/useCatalog';
import { useAuth } from '../hooks/useAuth';
import { useStoreSettings } from '../hooks/useSettings';
import { recordAuditLog, recordStockHistory, useAdminStockHistory } from '../hooks/useStoreExtras';
import { db } from '../lib/firebase';
import { buildCustomManualEmailPayload } from '../lib/email';
import { sendOrderEmailViaServer } from '../lib/emailClient';
import { formatShortDate } from '../lib/format';
import { useToastStore } from '../store/toastStore';
import type { Product, StockAlert } from '../types/store';

export default function AdminInventory() {
  const { user, isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const { data: products = [] } = useProducts(true);
  const { data: settings } = useStoreSettings();
  const { data: history = [] } = useAdminStockHistory(isAdmin);
  const pushToast = useToastStore((s) => s.push);

  const [reason, setReason] = useState('Restock shipment');
  const [busyId, setBusyId] = useState<string | null>(null);

  const adjustStock = async (product: Product, delta: number) => {
    const nextStock = Math.max(0, product.stock + delta);
    if (nextStock === product.stock) return;
    setBusyId(product.id);
    try {
      await updateDoc(doc(db, 'products', product.id), {
        stock: nextStock,
        updatedAt: serverTimestamp(),
      });
      await recordStockHistory({
        productId: product.id,
        productName: product.name,
        delta: nextStock - product.stock,
        newStock: nextStock,
        reason: reason.trim() || 'Manual adjustment',
        actorEmail: user?.email || 'admin',
      });
      await recordAuditLog({
        actorUid: user?.uid || 'admin',
        actorEmail: user?.email || 'admin',
        action: 'STOCK_ADJUST',
        target: product.id,
        details: `${product.name}: ${product.stock} -> ${nextStock} (${reason})`,
      });
      await queryClient.invalidateQueries({ queryKey: ['products'] });
      await queryClient.invalidateQueries({ queryKey: ['stock-history'] });
      pushToast(`Updated ${product.name} stock to ${nextStock}`, 'success');

      // Auto-notify pending Back-in-Stock subscribers when item moves from 0 -> >0
      if (product.stock <= 0 && nextStock > 0) {
        try {
          const alertSnap = await getDocs(
            query(
              collection(db, 'stockAlerts'),
              where('productId', '==', product.id),
              where('status', '==', 'pending'),
              limit(25),
            ),
          );
          if (!alertSnap.empty) {
            let notifiedCount = 0;
            const brevoCfg = {
              enabled: settings?.brevoEnabled ?? true,
              senderEmail: settings?.brevoSenderEmail,
              senderName: settings?.brevoSenderName,
              siteUrl: typeof window !== 'undefined' ? window.location.origin : 'https://rodrowstore.vercel.app',
              cdnBase: settings?.cloudflareCdnBase || undefined,
              supportPhone: settings?.supportPhone,
              supportEmail: settings?.supportEmail,
              supportAddress: settings?.supportAddress,
            };
            for (const docSnap of alertSnap.docs) {
              const al = docSnap.data() as StockAlert;
              const res = await sendOrderEmailViaServer(
                brevoCfg,
                buildCustomManualEmailPayload({
                  toEmail: al.email,
                  toName: 'Shopper',
                  subject: `Back in stock: ${product.name} | RODROW`,
                  badgeText: 'Restock Alert',
                  headline: `${product.name} is back!`,
                  message: `Good news — ${product.name}${al.variant ? ` (${al.variant})` : ''} is now back in stock (${nextStock} available).\n\nOrder now before it sells out again.`,
                  ctaLabel: 'Shop Now',
                  ctaUrl: `https://rodrowstore.vercel.app/product/${encodeURIComponent(product.slug)}`,
                }),
              );
              if (res.sent) {
                await updateDoc(doc(db, 'stockAlerts', docSnap.id), {
                  status: 'notified',
                  notifiedAt: serverTimestamp(),
                });
                notifiedCount += 1;
              }
            }
            if (notifiedCount > 0) {
              await queryClient.invalidateQueries({ queryKey: ['admin-stock-alerts'] });
              pushToast(`Sent restock alerts to ${notifiedCount} waiting shopper${notifiedCount === 1 ? '' : 's'}!`, 'success');
            }
          }
        } catch {
          // non-blocking restock alert dispatch
        }
      }
    } catch {
      pushToast('Failed to update stock (ensure catalog is synced to Firestore).', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#081B33]">Inventory &amp; Stock History</h1>
          <p className="text-xs text-slate-500">Quick stock +/- adjustments with automatic audit history.</p>
        </div>

        <input
          type="text"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Adjustment reason..."
          className="h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white w-64"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase">
                <th className="py-3 px-4">Product</th>
                <th className="py-3 px-4 text-right">Stock</th>
                <th className="py-3 px-4 text-right">Adjust</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {products.map((p) => (
                <tr key={p.id}>
                  <td className="py-2.5 px-4 font-semibold text-[#081B33]">{p.name}</td>
                  <td className="py-2.5 px-4 text-right font-mono font-bold">
                    <span className={p.stock <= 5 ? 'text-amber-600' : 'text-[#081B33]'}>{p.stock}</span>
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => void adjustStock(p, -1)}
                        className="w-7 h-7 rounded border border-slate-200 inline-flex items-center justify-center hover:bg-slate-100 cursor-pointer"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => void adjustStock(p, +5)}
                        className="px-2 h-7 rounded bg-[#081B33] text-white text-[11px] font-mono hover:bg-[#102A4C] cursor-pointer inline-flex items-center gap-0.5"
                      >
                        <Plus className="w-3 h-3" />5
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
            <History className="w-4 h-4 text-[#FF5500]" />
            <h2 className="text-sm font-bold text-[#081B33]">Stock Change Log</h2>
          </div>
          {history.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No stock movements logged yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs max-h-[420px] overflow-y-auto">
              {history.map((h) => (
                <div key={h.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#081B33] truncate">{h.productName}</p>
                    <p className="text-[11px] text-slate-500">{h.reason} · {formatShortDate(h.createdAt)}</p>
                  </div>
                  <div className="text-right shrink-0 font-mono">
                    <span className={h.delta >= 0 ? 'text-emerald-700 font-bold' : 'text-red-600 font-bold'}>
                      {h.delta >= 0 ? `+${h.delta}` : h.delta}
                    </span>
                    <p className="text-[10px] text-slate-400">Stock: {h.newStock}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
