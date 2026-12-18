import { useMemo, useState } from 'react';
import { Ban, CheckCircle2 } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { collection, doc, getDocs, limit, query, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAdminOrders } from '../hooks/useOrders';
import { useAuth } from '../hooks/useAuth';
import { formatBDT } from '../lib/format';
import { useToastStore } from '../store/toastStore';
import type { UserProfile } from '../types/store';

export default function AdminCustomers() {
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const { data: orders = [] } = useAdminOrders(isAdmin);
  const pushToast = useToastStore((s) => s.push);
  const [busyUid, setBusyUid] = useState<string | null>(null);

  const { data: users = [], isLoading } = useQuery<UserProfile[]>({
    queryKey: ['admin-customers', isAdmin],
    enabled: isAdmin,
    queryFn: async () => {
      try {
        const snap = await getDocs(query(collection(db, 'users'), limit(100)));
        return snap.docs.map((d) => d.data() as UserProfile);
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'users');
      }
    },
  });

  const statsByUid = useMemo(() => {
    const map = new Map<string, { count: number; spent: number }>();
    for (const o of orders) {
      if (o.status === 'cancelled') continue;
      const cur = map.get(o.uid) || { count: 0, spent: 0 };
      map.set(o.uid, { count: cur.count + 1, spent: cur.spent + o.total });
    }
    return map;
  }, [orders]);

  const toggleBlock = async (u: UserProfile) => {
    setBusyUid(u.uid);
    try {
      await updateDoc(doc(db, 'users', u.uid), {
        blocked: !u.blocked,
        updatedAt: serverTimestamp(),
      });
      await queryClient.invalidateQueries({ queryKey: ['admin-customers'] });
      pushToast(u.blocked ? `Unblocked ${u.name}` : `Blocked ${u.name}`, 'info');
    } catch {
      pushToast('Failed to update customer status', 'error');
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-[#081B33]">Customers</h1>
        <p className="text-xs text-slate-500">Registered shoppers, lifetime order totals, and account moderation.</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase">
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Phone</th>
                <th className="py-3 px-4">District</th>
                <th className="py-3 px-4 text-right">Orders</th>
                <th className="py-3 px-4 text-right">Total Spent</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {isLoading ? (
                <tr><td colSpan={6} className="py-8 text-center text-slate-500">Loading customers...</td></tr>
              ) : users.length === 0 ? (
                <tr><td colSpan={6} className="py-8 text-center text-slate-500">No customer profiles recorded yet.</td></tr>
              ) : (
                users.map((u) => {
                  const st = statsByUid.get(u.uid) || { count: 0, spent: 0 };
                  return (
                    <tr key={u.uid} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#081B33]">
                          {u.name} {u.blocked && <span className="text-[10px] text-red-600 font-bold">(Blocked)</span>}
                        </p>
                        <p className="text-[11px] text-slate-500">{u.email}</p>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600">{u.phone || '—'}</td>
                      <td className="py-3 px-4 text-slate-600">{u.district || '—'}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{st.count}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#081B33]">{formatBDT(st.spent)}</td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          disabled={busyUid === u.uid}
                          onClick={() => void toggleBlock(u)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                            u.blocked
                              ? 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                              : 'border-red-200 text-red-600 hover:bg-red-50'
                          }`}
                        >
                          {u.blocked ? <CheckCircle2 className="w-3 h-3" /> : <Ban className="w-3 h-3" />}
                          <span>{u.blocked ? 'Unblock' : 'Block'}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
