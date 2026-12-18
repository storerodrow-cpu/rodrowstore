import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Ban, CheckCircle2, Mail, Search } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { collection, doc, getDocs, limit, query, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAdminOrders } from '../hooks/useOrders';
import { useAuth } from '../hooks/useAuth';
import { isDeliverableCustomerEmail } from '../lib/email';
import { formatBDT } from '../lib/format';
import { useToastStore } from '../store/toastStore';
import type { UserProfile } from '../types/store';

export default function AdminCustomers() {
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const { data: orders = [] } = useAdminOrders(isAdmin);
  const pushToast = useToastStore((s) => s.push);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [search, setSearch] = useState('');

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

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        (u.name || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.phone || '').toLowerCase().includes(q) ||
        (u.district || '').toLowerCase().includes(q),
    );
  }, [users, search]);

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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#081B33]">Customers</h1>
          <p className="text-xs text-slate-500">Registered shoppers, lifetime order totals, direct email, and account moderation.</p>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, phone..."
            className="w-full h-9 pl-8 pr-3 text-xs border border-slate-300 rounded-lg bg-white"
          />
        </div>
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
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {isLoading ? (
                <tr><td colSpan={6} className="py-8 text-center text-slate-500">Loading customers...</td></tr>
              ) : filteredUsers.length === 0 ? (
                <tr><td colSpan={6} className="py-8 text-center text-slate-500">No matching customer profiles found.</td></tr>
              ) : (
                filteredUsers.map((u) => {
                  const st = statsByUid.get(u.uid) || { count: 0, spent: 0 };
                  const canEmail = isDeliverableCustomerEmail(u.email);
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
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {canEmail && (
                            <Link
                              to={`/admin/emails?to=${encodeURIComponent(u.email)}&name=${encodeURIComponent(u.name || '')}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-[11px] font-semibold text-[#081B33] hover:bg-slate-100"
                            >
                              <Mail className="w-3 h-3 text-[#FF5500]" />
                              <span>Email</span>
                            </Link>
                          )}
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
                        </div>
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
