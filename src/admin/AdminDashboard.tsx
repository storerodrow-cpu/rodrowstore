import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Database, Package, ShoppingCart, TrendingUp } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useAdminOrders } from '../hooks/useOrders';
import { useProducts } from '../hooks/useCatalog';
import { useAuth } from '../hooks/useAuth';
import { formatBDT } from '../lib/format';
import { seedCatalogToFirestore } from '../lib/seedData';
import type { OrderStatus } from '../types/store';

type ChartPeriod = 'daily' | 'weekly' | 'monthly';

export default function AdminDashboard() {
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const { data: orders = [] } = useAdminOrders(isAdmin);
  const { data: products = [] } = useProducts(true);

  const [period, setPeriod] = useState<ChartPeriod>('daily');
  const [seeding, setSeeding] = useState(false);
  const [seedMessage, setSeedMessage] = useState('');

  const metrics = useMemo(() => {
    const now = new Date();
    const todayKey = now.toISOString().slice(0, 10);
    const monthKey = now.toISOString().slice(0, 7);

    let todaySales = 0;
    let monthSales = 0;
    let pendingOrders = 0;

    const statusCounts: Record<OrderStatus, number> = {
      pending: 0,
      confirmed: 0,
      packed: 0,
      shipped: 0,
      out_for_delivery: 0,
      delivered: 0,
      cancelled: 0,
    };

    const productSales = new Map<string, { name: string; qty: number; revenue: number }>();

    for (const o of orders) {
      statusCounts[o.status] = (statusCounts[o.status] || 0) + 1;
      if (o.status === 'pending') pendingOrders += 1;
      if (o.status === 'cancelled') continue;

      const day = o.createdAt.slice(0, 10);
      const month = o.createdAt.slice(0, 7);
      if (day === todayKey) todaySales += o.total;
      if (month === monthKey) monthSales += o.total;

      for (const item of o.items) {
        const cur = productSales.get(item.productId) || { name: item.name, qty: 0, revenue: 0 };
        productSales.set(item.productId, {
          name: item.name,
          qty: cur.qty + item.quantity,
          revenue: cur.revenue + item.lineTotal,
        });
      }
    }

    const bucketMap = new Map<string, number>();
    if (period === 'daily') {
      for (let i = 6; i >= 0; i -= 1) {
        const d = new Date(now);
        d.setDate(now.getDate() - i);
        bucketMap.set(d.toISOString().slice(0, 10), 0);
      }
      for (const o of orders) {
        if (o.status === 'cancelled') continue;
        const key = o.createdAt.slice(0, 10);
        if (bucketMap.has(key)) bucketMap.set(key, (bucketMap.get(key) || 0) + o.total);
      }
    } else if (period === 'weekly') {
      for (let i = 5; i >= 0; i -= 1) {
        bucketMap.set(`W-${i === 0 ? 'Now' : i}`, 0);
      }
      for (const o of orders) {
        if (o.status === 'cancelled') continue;
        const diffDays = Math.floor((now.getTime() - Date.parse(o.createdAt)) / 86_400_000);
        const wIdx = Math.floor(diffDays / 7);
        if (wIdx >= 0 && wIdx < 6) {
          const k = `W-${wIdx === 0 ? 'Now' : wIdx}`;
          bucketMap.set(k, (bucketMap.get(k) || 0) + o.total);
        }
      }
    } else {
      for (let i = 5; i >= 0; i -= 1) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        bucketMap.set(d.toISOString().slice(0, 7), 0);
      }
      for (const o of orders) {
        if (o.status === 'cancelled') continue;
        const key = o.createdAt.slice(0, 7);
        if (bucketMap.has(key)) bucketMap.set(key, (bucketMap.get(key) || 0) + o.total);
      }
    }

    const chartBars = Array.from(bucketMap.entries()).map(([label, amount]) => ({
      label: period === 'daily' ? label.slice(5) : label,
      amount,
    }));
    const maxBar = Math.max(1000, ...chartBars.map((b) => b.amount));

    const topProducts = Array.from(productSales.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);

    return { todaySales, monthSales, pendingOrders, chartBars, maxBar, statusCounts, topProducts };
  }, [orders, period]);

  const lowStockProducts = useMemo(() => products.filter((p) => p.stock <= 8), [products]);

  const handleSeedDatabase = async () => {
    setSeeding(true);
    setSeedMessage('');
    try {
      await seedCatalogToFirestore();
      await queryClient.invalidateQueries({ queryKey: ['products'] });
      await queryClient.invalidateQueries({ queryKey: ['categories'] });
      await queryClient.invalidateQueries({ queryKey: ['store-settings'] });
      await queryClient.invalidateQueries({ queryKey: ['flash-sales'] });
      await queryClient.invalidateQueries({ queryKey: ['banners'] });
      setSeedMessage('Catalog, flash sales, banners, coupons, and settings synced to Firestore.');
    } catch (err) {
      setSeedMessage(err instanceof Error ? err.message : 'Failed to sync starter catalog.');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#081B33]">Overview</h1>
          <p className="text-xs text-slate-500">Live sales analytics, order breakdown, and stock health across RODROW.</p>
        </div>

        <button
          type="button"
          disabled={seeding}
          onClick={() => void handleSeedDatabase()}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#081B33] hover:bg-slate-100 cursor-pointer"
        >
          <Database className="w-3.5 h-3.5 text-[#FF5500]" />
          <span>{seeding ? 'Syncing Starter Data...' : 'Sync Starter Catalog to Firestore'}</span>
        </button>
      </div>

      {seedMessage && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{seedMessage}</span>
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Today&apos;s Sales</span>
            <TrendingUp className="w-4 h-4 text-[#FF5500]" />
          </div>
          <p className="text-xl font-bold font-mono tabular-nums text-[#081B33]">{formatBDT(metrics.todaySales)}</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>This Month</span>
            <TrendingUp className="w-4 h-4 text-[#081B33]" />
          </div>
          <p className="text-xl font-bold font-mono tabular-nums text-[#081B33]">{formatBDT(metrics.monthSales)}</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total Orders</span>
            <ShoppingCart className="w-4 h-4 text-[#FF5500]" />
          </div>
          <p className="text-xl font-bold font-mono tabular-nums text-[#081B33]">
            {orders.length}{' '}
            <span className="text-xs font-normal text-amber-600">({metrics.pendingOrders} pending)</span>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Low Stock Items</span>
            <Package className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-xl font-bold font-mono tabular-nums text-[#081B33]">{lowStockProducts.length}</p>
        </div>
      </div>

      {/* Revenue Chart & Order Status Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#081B33]">Revenue Chart (BDT)</h2>
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
              {(['daily', 'weekly', 'monthly'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={`px-2.5 py-1 rounded-md capitalize cursor-pointer ${
                    period === p ? 'bg-white text-[#081B33] shadow-xs' : 'text-slate-500'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          <div className="h-48 flex items-end gap-3 pt-4 border-b border-slate-200 pb-2">
            {metrics.chartBars.map((bar) => {
              const heightPct = Math.max(6, Math.round((bar.amount / metrics.maxBar) * 100));
              return (
                <div key={bar.label} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                  <span className="text-[10px] font-mono tabular-nums text-slate-500">
                    {bar.amount > 0 ? formatBDT(bar.amount) : '৳0'}
                  </span>
                  <div
                    className="w-full max-w-[38px] rounded-t-md bg-[#FF5500]/90 transition-all"
                    style={{ height: `${heightPct}%` }}
                    title={`${bar.label}: ${formatBDT(bar.amount)}`}
                  />
                  <span className="text-[11px] font-mono text-slate-500">{bar.label}</span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#081B33]">Order Status Breakdown</h2>
          <div className="space-y-2 text-xs">
            {(Object.keys(metrics.statusCounts) as OrderStatus[]).map((st) => {
              const count = metrics.statusCounts[st] || 0;
              const pct = orders.length ? Math.round((count / orders.length) * 100) : 0;
              return (
                <div key={st} className="space-y-1">
                  <div className="flex justify-between capitalize">
                    <span className="text-slate-600">{st.replace(/_/g, ' ')}</span>
                    <span className="font-mono font-semibold text-[#081B33]">{count}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div className="h-full bg-[#081B33] rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Top Selling Products & Low Stock Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#081B33]">Top Selling Products</h2>
          {metrics.topProducts.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">No order sales recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {metrics.topProducts.map((tp, idx) => (
                <div key={idx} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#081B33] truncate">{tp.name}</p>
                    <p className="text-[11px] text-slate-500">{tp.qty} units sold</p>
                  </div>
                  <span className="font-mono font-bold text-[#FF5500] shrink-0">{formatBDT(tp.revenue)}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <h2 className="text-sm font-bold text-[#081B33]">Low Stock Alerts</h2>
            </div>
            <Link to="/admin/inventory" className="text-xs font-semibold text-[#FF5500] hover:underline">
              Adjust Stock
            </Link>
          </div>

          {lowStockProducts.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">All products are well stocked.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {lowStockProducts.slice(0, 6).map((p) => (
                <div key={p.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <span className="font-medium text-[#081B33] truncate">{p.name}</span>
                  <span
                    className={`font-mono tabular-nums font-semibold shrink-0 ${
                      p.stock === 0 ? 'text-red-600' : 'text-amber-600'
                    }`}
                  >
                    {p.stock} left
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
