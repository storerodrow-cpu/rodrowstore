import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BellRing,
  CheckCircle2,
  ExternalLink,
  FileText,
  Mail,
  MessageCircle,
  Save,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../hooks/useAuth';
import { useStoreSettings } from '../hooks/useSettings';
import {
  useAdminAbandonedCheckouts,
  useAdminStockAlerts,
  usePolicyDoc,
} from '../hooks/useStoreExtras';
import { db } from '../lib/firebase';
import { formatBDT, formatShortDate } from '../lib/format';
import { buildCustomManualEmailPayload, isDeliverableCustomerEmail } from '../lib/email';
import { sendOrderEmailViaServer } from '../lib/emailClient';
import { DEFAULT_POLICIES, POLICY_SLUGS } from '../lib/policies';
import { RichTextEditor } from '../components/RichTextEditor';
import { useToastStore } from '../store/toastStore';
import type { AbandonedCheckout, PolicySlug, StockAlert } from '../types/store';

type GrowthTab = 'abandoned' | 'restock' | 'policies';

export default function AdminGrowth() {
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const { data: settings } = useStoreSettings();
  const { data: abandoned = [], isLoading: loadingAbandoned } = useAdminAbandonedCheckouts(isAdmin);
  const { data: alerts = [], isLoading: loadingAlerts } = useAdminStockAlerts(isAdmin);
  const pushToast = useToastStore((s) => s.push);

  const [tab, setTab] = useState<GrowthTab>('abandoned');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Policy editor state
  const [policySlug, setPolicySlug] = useState<PolicySlug>('privacy-policy');
  const { data: livePolicy } = usePolicyDoc(policySlug);
  const [policyTitle, setPolicyTitle] = useState(DEFAULT_POLICIES['privacy-policy'].title);
  const [policyTitleBn, setPolicyTitleBn] = useState(DEFAULT_POLICIES['privacy-policy'].titleBn || '');
  const [policyHtml, setPolicyHtml] = useState(DEFAULT_POLICIES['privacy-policy'].contentHtml);
  const [savingPolicy, setSavingPolicy] = useState(false);

  useEffect(() => {
    const fallback = DEFAULT_POLICIES[policySlug];
    setPolicyTitle(livePolicy?.title || fallback.title);
    setPolicyTitleBn(livePolicy?.titleBn || fallback.titleBn || '');
    setPolicyHtml(livePolicy?.contentHtml || fallback.contentHtml);
  }, [policySlug, livePolicy]);

  const brevoSettingsPayload = () => ({
    enabled: settings?.brevoEnabled ?? true,
    senderEmail: settings?.brevoSenderEmail,
    senderName: settings?.brevoSenderName,
    siteUrl: typeof window !== 'undefined' ? window.location.origin : 'https://rodrowstore.vercel.app',
    cdnBase: settings?.cloudflareCdnBase || undefined,
    supportPhone: settings?.supportPhone,
    supportEmail: settings?.supportEmail,
    supportAddress: settings?.supportAddress,
  });

  const handleUpdateAbandonedStatus = async (
    row: AbandonedCheckout,
    nextStatus: AbandonedCheckout['status'],
  ) => {
    setBusyId(row.id);
    try {
      await updateDoc(doc(db, 'abandonedCheckouts', row.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      await queryClient.invalidateQueries({ queryKey: ['admin-abandoned-checkouts'] });
      pushToast(`Marked ${row.customerName} as ${nextStatus}`, 'success');
    } catch {
      pushToast('Failed to update checkout status', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteAbandoned = async (id: string) => {
    setBusyId(id);
    try {
      await deleteDoc(doc(db, 'abandonedCheckouts', id));
      await queryClient.invalidateQueries({ queryKey: ['admin-abandoned-checkouts'] });
      pushToast('Removed abandoned checkout record', 'info');
    } catch {
      pushToast('Failed to delete record', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSendRecoveryEmail = async (row: AbandonedCheckout) => {
    if (!row.email || !isDeliverableCustomerEmail(row.email)) {
      pushToast('No deliverable email address captured for this checkout.', 'info');
      return;
    }
    setBusyId(row.id);
    try {
      const itemsText = row.items.map((it) => `• ${it.name} × ${it.quantity}`).join('\n');
      const result = await sendOrderEmailViaServer(
        brevoSettingsPayload(),
        buildCustomManualEmailPayload({
          toEmail: row.email,
          toName: row.customerName,
          subject: `You left items in your RODROW bag!`,
          badgeText: 'Bag Reminder',
          headline: 'Your items are still waiting.',
          message: `Hi ${row.customerName},\n\nWe noticed you started checking out at RODROW but didn't finish your order:\n\n${itemsText}\n\nTotal subtotal: ${formatBDT(row.subtotal)}\n\nTap below to complete your order with fast nationwide delivery.`,
          ctaLabel: 'Complete Your Order',
          ctaUrl: 'https://rodrowstore.vercel.app/checkout',
        }),
      );
      if (result.sent) {
        await updateDoc(doc(db, 'abandonedCheckouts', row.id), {
          status: 'contacted',
          updatedAt: serverTimestamp(),
        });
        await queryClient.invalidateQueries({ queryKey: ['admin-abandoned-checkouts'] });
        pushToast(`Recovery email sent to ${row.email}`, 'success');
      } else {
        pushToast(result.reason || 'Brevo could not send the email.', 'error');
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleNotifyRestock = async (alert: StockAlert) => {
    setBusyId(alert.id);
    try {
      const result = await sendOrderEmailViaServer(
        brevoSettingsPayload(),
        buildCustomManualEmailPayload({
          toEmail: alert.email,
          toName: 'Shopper',
          subject: `Back in stock: ${alert.productName} | RODROW`,
          badgeText: 'Restock Alert',
          headline: `${alert.productName} is back!`,
          message: `Good news — ${alert.productName}${alert.variant ? ` (${alert.variant})` : ''} is back in stock at RODROW.\n\nQuantities are limited, so grab yours before it sells out again.`,
          ctaLabel: 'Shop Now',
          ctaUrl: `https://rodrowstore.vercel.app/product/${encodeURIComponent(alert.productSlug)}`,
        }),
      );
      if (result.sent) {
        await updateDoc(doc(db, 'stockAlerts', alert.id), {
          status: 'notified',
          notifiedAt: serverTimestamp(),
        });
        await queryClient.invalidateQueries({ queryKey: ['admin-stock-alerts'] });
        pushToast(`Restock email sent to ${alert.email}`, 'success');
      } else {
        pushToast(result.reason || 'Brevo could not send restock email.', 'error');
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteAlert = async (id: string) => {
    setBusyId(id);
    try {
      await deleteDoc(doc(db, 'stockAlerts', id));
      await queryClient.invalidateQueries({ queryKey: ['admin-stock-alerts'] });
      pushToast('Alert deleted', 'info');
    } catch {
      pushToast('Failed to delete alert', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSavePolicy = async () => {
    if (!policyTitle.trim()) {
      pushToast('Policy title is required', 'error');
      return;
    }
    setSavingPolicy(true);
    try {
      await setDoc(doc(db, 'policies', policySlug), {
        slug: policySlug,
        title: policyTitle.trim().slice(0, 120),
        titleBn: policyTitleBn.trim().slice(0, 120),
        contentHtml: policyHtml.slice(0, 60000),
        updatedAt: serverTimestamp(),
      });
      await queryClient.invalidateQueries({ queryKey: ['policy-doc', policySlug] });
      pushToast(`${policyTitle} saved & live!`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to save policy', 'error');
    } finally {
      setSavingPolicy(false);
    }
  };

  const openAbandonedCount = abandoned.filter((a) => a.status === 'open').length;
  const pendingAlertsCount = alerts.filter((a) => a.status === 'pending').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#081B33]">Recovery, Restock &amp; Policies</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Recover abandoned checkouts, notify out-of-stock shoppers, and edit official store policy pages.
          </p>
        </div>

        <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl p-1">
          <button
            type="button"
            onClick={() => setTab('abandoned')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'abandoned' ? 'bg-[#081B33] text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>Abandoned ({openAbandonedCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('restock')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'restock' ? 'bg-[#081B33] text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <BellRing className="w-3.5 h-3.5" />
            <span>Restock ({pendingAlertsCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('policies')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'policies' ? 'bg-[#081B33] text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Policy Pages</span>
          </button>
        </div>
      </div>

      {/* TAB 1: ABANDONED CHECKOUTS */}
      {tab === 'abandoned' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase">
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Cart Items</th>
                  <th className="py-3 px-4 text-right">Subtotal</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Recover</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loadingAbandoned ? (
                  <tr><td colSpan={5} className="py-8 text-center text-slate-500">Loading abandoned checkouts...</td></tr>
                ) : abandoned.length === 0 ? (
                  <tr><td colSpan={5} className="py-8 text-center text-slate-500">No abandoned checkouts captured yet.</td></tr>
                ) : (
                  abandoned.map((row) => {
                    const waDigits = row.phone.replace(/\D/g, '').replace(/^0/, '880');
                    const waMessage = encodeURIComponent(
                      `Hi ${row.customerName}, you left ${row.items.map((i) => i.name).join(', ')} in your RODROW bag (${formatBDT(row.subtotal)}). Need help completing your order? https://rodrowstore.vercel.app/checkout`,
                    );
                    return (
                      <tr key={row.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <p className="font-semibold text-[#081B33]">{row.customerName}</p>
                          <p className="font-mono text-[11px] text-slate-500">{row.phone}{row.district ? ` · ${row.district}` : ''}</p>
                          {row.email && <p className="text-[11px] text-slate-400">{row.email}</p>}
                          <p className="text-[10px] text-slate-400">{formatShortDate(row.updatedAt)}</p>
                        </td>
                        <td className="py-3 px-4 max-w-[260px]">
                          {row.items.map((it, idx) => (
                            <p key={idx} className="text-slate-700 truncate">
                              {it.name} × {it.quantity} {it.variant ? `(${it.variant})` : ''}
                            </p>
                          ))}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-[#081B33] whitespace-nowrap">
                          {formatBDT(row.subtotal)}
                        </td>
                        <td className="py-3 px-4">
                          <select
                            value={row.status}
                            disabled={busyId === row.id}
                            onChange={(e) =>
                              void handleUpdateAbandonedStatus(row, e.target.value as AbandonedCheckout['status'])
                            }
                            className="h-7 px-2 rounded border border-slate-200 text-[11px] font-semibold bg-white"
                          >
                            <option value="open">Open</option>
                            <option value="contacted">Contacted</option>
                            <option value="recovered">Recovered</option>
                          </select>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <a
                              href={`https://wa.me/${waDigits}?text=${waMessage}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => {
                                if (row.status === 'open') void handleUpdateAbandonedStatus(row, 'contacted');
                              }}
                              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold hover:bg-emerald-100"
                            >
                              <MessageCircle className="w-3 h-3" />
                              <span>WhatsApp</span>
                            </a>
                            {row.email && (
                              <button
                                type="button"
                                disabled={busyId === row.id}
                                onClick={() => void handleSendRecoveryEmail(row)}
                                className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-orange-50 border border-orange-200 text-[#C2410C] font-semibold hover:bg-orange-100 cursor-pointer disabled:opacity-50"
                              >
                                <Mail className="w-3 h-3" />
                                <span>Email</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busyId === row.id}
                              onClick={() => void handleDeleteAbandoned(row.id)}
                              aria-label="Delete abandoned checkout"
                              className="h-7 w-7 inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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
      )}

      {/* TAB 2: BACK-IN-STOCK ALERTS */}
      {tab === 'restock' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase">
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4">Subscriber Email</th>
                  <th className="py-3 px-4">Requested</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loadingAlerts ? (
                  <tr><td colSpan={5} className="py-8 text-center text-slate-500">Loading restock alerts...</td></tr>
                ) : alerts.length === 0 ? (
                  <tr><td colSpan={5} className="py-8 text-center text-slate-500">No Back-in-Stock alerts yet.</td></tr>
                ) : (
                  alerts.map((al) => (
                    <tr key={al.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#081B33]">{al.productName}</p>
                        {al.variant && <p className="text-[11px] text-slate-500">Variant: {al.variant}</p>}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700">{al.email}</td>
                      <td className="py-3 px-4 text-slate-500">{formatShortDate(al.createdAt)}</td>
                      <td className="py-3 px-4">
                        {al.status === 'notified' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10.5px] font-semibold">
                            <CheckCircle2 className="w-3 h-3" /> Notified
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10.5px] font-semibold">
                            Pending
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === al.id}
                            onClick={() => void handleNotifyRestock(al)}
                            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-[#FF5500] text-white font-semibold hover:bg-[#E04800] cursor-pointer disabled:opacity-50"
                          >
                            <Mail className="w-3 h-3" />
                            <span>{al.status === 'notified' ? 'Resend' : 'Notify Now'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyId === al.id}
                            onClick={() => void handleDeleteAlert(al.id)}
                            aria-label="Delete stock alert"
                            className="h-7 w-7 inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: POLICY PAGES EDITOR */}
      {tab === 'policies' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {POLICY_SLUGS.map((slug) => {
                const active = policySlug === slug;
                return (
                  <button
                    key={slug}
                    type="button"
                    onClick={() => setPolicySlug(slug)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                      active
                        ? 'bg-[#081B33] text-white border-[#081B33]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {DEFAULT_POLICIES[slug].title}
                  </button>
                );
              })}
            </div>

            <Link
              to={`/policies/${policySlug}`}
              target="_blank"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#FF5500] hover:underline"
            >
              <span>View Live Page</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">Page Title (English)</label>
              <input
                type="text"
                value={policyTitle}
                onChange={(e) => setPolicyTitle(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">Page Title (Bangla)</label>
              <input
                type="text"
                value={policyTitleBn}
                onChange={(e) => setPolicyTitleBn(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">Policy Content</label>
            <RichTextEditor value={policyHtml} onChange={setPolicyHtml} />
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={savingPolicy}
              onClick={() => void handleSavePolicy()}
              className="inline-flex items-center gap-1.5 h-10 px-5 rounded-lg bg-[#FF5500] text-white text-xs font-semibold hover:bg-[#E04800] disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{savingPolicy ? 'Saving...' : 'Save & Publish Policy'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
