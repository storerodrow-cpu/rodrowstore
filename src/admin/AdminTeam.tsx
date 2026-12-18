import { useState, type FormEvent } from 'react';
import { ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../hooks/useAuth';
import { recordAuditLog, useAdminAuditLogs, useAdminTeam } from '../hooks/useStoreExtras';
import { db } from '../lib/firebase';
import { formatShortDate } from '../lib/format';
import { useToastStore } from '../store/toastStore';
import type { AdminRole } from '../types/store';

export default function AdminTeam() {
  const { user, isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const { data: team = [] } = useAdminTeam(isAdmin);
  const { data: logs = [] } = useAdminAuditLogs(isAdmin);
  const pushToast = useToastStore((s) => s.push);

  const [memberUid, setMemberUid] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState<AdminRole>('manager');

  const handleAddMember = async (e: FormEvent) => {
    e.preventDefault();
    const uid = memberUid.trim();
    if (!uid || !memberEmail.trim()) return;
    await setDoc(doc(db, 'admins', uid), {
      uid,
      email: memberEmail.trim().toLowerCase(),
      role: memberRole,
      createdAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: user?.uid || 'admin',
      actorEmail: user?.email || 'admin',
      action: 'ADMIN_ROLE_SET',
      target: uid,
      details: `${memberEmail.trim()} -> ${memberRole}`,
    });
    setMemberUid('');
    setMemberEmail('');
    await queryClient.invalidateQueries({ queryKey: ['admin-team'] });
    await queryClient.invalidateQueries({ queryKey: ['audit-logs'] });
    pushToast('Admin role assigned!', 'success');
  };

  const handleRemoveMember = async (uid: string) => {
    await deleteDoc(doc(db, 'admins', uid));
    await queryClient.invalidateQueries({ queryKey: ['admin-team'] });
    pushToast('Role revoked', 'info');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[#081B33]">Roles &amp; Audit Logs</h1>
        <p className="text-xs text-slate-500">Assign Super Admin, Manager, or Staff access and review admin activity.</p>
      </div>

      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <UserPlus className="w-4 h-4 text-[#FF5500]" />
          <h2 className="text-sm font-bold text-[#081B33]">Assign Team Member Role</h2>
        </div>

        <form onSubmit={handleAddMember} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <input
            type="text"
            required
            value={memberUid}
            onChange={(e) => setMemberUid(e.target.value)}
            placeholder="Firebase User UID *"
            className="h-9 px-3 text-xs font-mono border border-slate-300 rounded-lg"
          />
          <input
            type="email"
            required
            value={memberEmail}
            onChange={(e) => setMemberEmail(e.target.value)}
            placeholder="Verified email *"
            className="h-9 px-3 text-xs border border-slate-300 rounded-lg"
          />
          <select
            value={memberRole}
            onChange={(e) => setMemberRole(e.target.value as AdminRole)}
            className="h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="staff">Staff (Orders &amp; Inventory)</option>
            <option value="manager">Manager (+Marketing, Reports)</option>
            <option value="super_admin">Super Admin (Full Access)</option>
          </select>
          <button type="submit" className="h-9 px-3 rounded-lg bg-[#081B33] text-white text-xs font-semibold cursor-pointer">
            Grant Access
          </button>
        </form>

        <div className="divide-y divide-slate-100 text-xs">
          {team.map((m) => (
            <div key={m.uid} className="py-2.5 flex items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-[#081B33]">{m.email}</p>
                <p className="text-[11px] font-mono text-slate-400">UID: {m.uid}</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="px-2 py-0.5 rounded bg-orange-50 text-[#FF5500] font-mono uppercase text-[10px] font-bold">
                  {m.role}
                </span>
                <button type="button" onClick={() => void handleRemoveMember(m.uid)} className="text-slate-400 hover:text-red-600 cursor-pointer">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#081B33]" />
          <h2 className="text-sm font-bold text-[#081B33]">Immutable Admin Audit Log</h2>
        </div>

        {logs.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">No admin actions logged yet.</p>
        ) : (
          <div className="divide-y divide-slate-100 text-xs max-h-96 overflow-y-auto">
            {logs.map((log) => (
              <div key={log.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono font-bold text-[#FF5500] mr-2">{log.action}</span>
                  <span className="font-semibold text-[#081B33]">{log.target}</span>
                  <p className="text-[11px] text-slate-500">{log.details}</p>
                </div>
                <div className="text-right text-[11px] text-slate-400">
                  <p>{log.actorEmail}</p>
                  <p>{formatShortDate(log.createdAt)}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
