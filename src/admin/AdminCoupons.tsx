import { useState, type FormEvent } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { collection, deleteDoc, doc, getDocs, limit, query, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../hooks/useAuth';
import { formatBDT } from '../lib/format';
import type { Coupon } from '../types/store';

export default function AdminCoupons() {
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();

  const { data: coupons = [], isLoading } = useQuery<Coupon[]>({
    queryKey: ['admin-coupons', isAdmin],
    enabled: isAdmin,
    queryFn: async () => {
      try {
        const snap = await getDocs(query(collection(db, 'coupons'), limit(50)));
        return snap.docs.map((d) => d.data() as Coupon);
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'coupons');
      }
    },
  });

  const [modalOpen, setModalOpen] = useState(false);
  const [code, setCode] = useState('');
  const [type, setType] = useState<'percent' | 'fixed'>('percent');
  const [value, setValue] = useState('10');
  const [minOrder, setMinOrder] = useState('1000');
  const [maxUses, setMaxUses] = useState('100');
  const [expiresAt, setExpiresAt] = useState('2027-12-31');
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const cleanCode = code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (cleanCode.length < 2) return;

    setSaving(true);
    try {
      await setDoc(doc(db, 'coupons', cleanCode), {
        code: cleanCode,
        type,
        value: Math.max(1, Number(value) || 10),
        minOrder: Math.max(0, Number(minOrder) || 0),
        maxUses: Math.max(1, Number(maxUses) || 100),
        usedCount: 0,
        expiresAt: new Date(expiresAt).toISOString(),
        active,
        createdAt: serverTimestamp(),
      });
      await queryClient.invalidateQueries({ queryKey: ['admin-coupons'] });
      setModalOpen(false);
      setCode('');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `coupons/${cleanCode}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (couponCode: string) => {
    try {
      await deleteDoc(doc(db, 'coupons', couponCode));
      await queryClient.invalidateQueries({ queryKey: ['admin-coupons'] });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `coupons/${couponCode}`);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#081B33]">Coupons</h1>
          <p className="text-xs text-slate-500">Manage promo codes, minimum order rules, and expiry dates.</p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#FF5500] text-white text-xs sm:text-sm font-semibold hover:bg-[#E04800] cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Create Coupon</span>
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase">
                <th className="py-3 px-4">Code</th>
                <th className="py-3 px-4">Discount</th>
                <th className="py-3 px-4">Min Order</th>
                <th className="py-3 px-4">Usage</th>
                <th className="py-3 px-4">Expires</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">Loading coupons...</td>
                </tr>
              ) : coupons.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">No coupons created yet.</td>
                </tr>
              ) : (
                coupons.map((c) => (
                  <tr key={c.code}>
                    <td className="py-3 px-4 font-mono font-bold text-[#081B33]">{c.code}</td>
                    <td className="py-3 px-4 font-mono">{c.type === 'percent' ? `${c.value}%` : formatBDT(c.value)}</td>
                    <td className="py-3 px-4 font-mono">{formatBDT(c.minOrder)}</td>
                    <td className="py-3 px-4 font-mono">{c.usedCount} / {c.maxUses}</td>
                    <td className="py-3 px-4 text-xs text-slate-500">{c.expiresAt.slice(0, 10)}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => void handleDelete(c.code)}
                        aria-label={`Delete ${c.code}`}
                        className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" role="dialog" aria-modal="true">
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-[#081B33]">New Coupon</h2>
              <button type="button" onClick={() => setModalOpen(false)} aria-label="Close modal" className="p-1 text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-3">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">Coupon Code *</label>
                <input
                  type="text"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="EID2026"
                  className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Type</label>
                  <select value={type} onChange={(e) => setType(e.target.value as 'percent' | 'fixed')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                    <option value="percent">Percent (%)</option>
                    <option value="fixed">Fixed (৳)</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Value *</label>
                  <input type="number" min={1} required value={value} onChange={(e) => setValue(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Min Order (৳)</label>
                  <input type="number" min={0} value={minOrder} onChange={(e) => setMinOrder(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Max Uses</label>
                  <input type="number" min={1} value={maxUses} onChange={(e) => setMaxUses(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 items-center">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Expiry Date</label>
                  <input type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                </div>
                <label className="inline-flex items-center gap-2 text-xs pt-5 cursor-pointer">
                  <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
                  <span>Active</span>
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs">Cancel</button>
                <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-[#FF5500] text-white text-xs font-semibold">
                  {saving ? 'Saving...' : 'Save Coupon'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
