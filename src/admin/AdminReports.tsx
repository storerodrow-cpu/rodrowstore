import { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { useAdminOrders } from '../hooks/useOrders';
import { useAuth } from '../hooks/useAuth';
import { formatBDT, formatShortDate } from '../lib/format';
import { downloadFile, printPage } from '../lib/platform';
import { useToastStore } from '../store/toastStore';

export default function AdminReports() {
  const { isAdmin } = useAuth();
  const { data: orders = [] } = useAdminOrders(isAdmin);
  const pushToast = useToastStore((s) => s.push);

  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const filtered = useMemo(() => {
    return orders.filter((o) => {
      if (o.status === 'cancelled') return false;
      const d = o.createdAt.slice(0, 10);
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      return true;
    });
  }, [orders, fromDate, toDate]);

  const summary = useMemo(() => {
    const revenue = filtered.reduce((sum, o) => sum + o.total, 0);
    const delivery = filtered.reduce((sum, o) => sum + o.deliveryCharge, 0);
    const discounts = filtered.reduce((sum, o) => sum + o.discount, 0);
    return {
      orderCount: filtered.length,
      revenue,
      delivery,
      discounts,
      netSales: revenue - delivery,
    };
  }, [filtered]);

  const exportSalesCsv = () => {
    const header = ['OrderNumber', 'Date', 'Customer', 'District', 'Method', 'Status', 'Subtotal', 'Delivery', 'Discount', 'Total'];
    const rows = filtered.map((o) =>
      [
        o.orderNumber,
        o.createdAt.slice(0, 10),
        `"${o.customerName.replace(/"/g, '""')}"`,
        o.district,
        o.paymentMethod,
        o.status,
        o.subtotal,
        o.deliveryCharge,
        o.discount,
        o.total,
      ].join(','),
    );
    downloadFile(`rodrow-sales-report-${new Date().toISOString().slice(0, 10)}.csv`, [header.join(','), ...rows].join('\n'));
    pushToast('Downloaded sales Excel/CSV report', 'success');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-xl font-bold text-[#081B33]">Sales &amp; Finance Reports</h1>
          <p className="text-xs text-slate-500">Export Excel-compatible CSV spreadsheets or print PDF summaries.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportSalesCsv}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-[#081B33] text-white text-xs font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV / Excel</span>
          </button>
          <button
            type="button"
            onClick={printPage}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#081B33] cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print PDF</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-3 items-center bg-white border border-slate-200 rounded-xl p-4 print:hidden">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-medium text-slate-600">From</span>
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="h-8 px-2 border border-slate-300 rounded-lg" />
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="font-medium text-slate-600">To</span>
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="h-8 px-2 border border-slate-300 rounded-lg" />
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Valid Orders</p>
          <p className="text-xl font-bold font-mono text-[#081B33]">{summary.orderCount}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Gross Revenue</p>
          <p className="text-xl font-bold font-mono text-[#FF5500]">{formatBDT(summary.revenue)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Net Product Sales</p>
          <p className="text-xl font-bold font-mono text-[#081B33]">{formatBDT(summary.netSales)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Discounts Given</p>
          <p className="text-xl font-bold font-mono text-emerald-700">{formatBDT(summary.discounts)}</p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase">
              <th className="py-2.5 px-4">Order</th>
              <th className="py-2.5 px-4">Date</th>
              <th className="py-2.5 px-4">Customer</th>
              <th className="py-2.5 px-4">Method</th>
              <th className="py-2.5 px-4 text-right">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((o) => (
              <tr key={o.id}>
                <td className="py-2.5 px-4 font-mono font-bold text-[#081B33]">{o.orderNumber}</td>
                <td className="py-2.5 px-4 text-slate-500">{formatShortDate(o.createdAt)}</td>
                <td className="py-2.5 px-4">{o.customerName}</td>
                <td className="py-2.5 px-4 uppercase">{o.paymentMethod}</td>
                <td className="py-2.5 px-4 text-right font-mono font-semibold">{formatBDT(o.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
