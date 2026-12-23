import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Copy,
  ExternalLink,
  Gift,
  Heart,
  KeyRound,
  LogOut,
  Mail,
  MapPin,
  Package,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  User as UserIcon,
  XCircle,
} from 'lucide-react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../hooks/useAuth';
import { useMyOrders } from '../hooks/useOrders';
import { useProducts } from '../hooks/useCatalog';
import { markNotificationRead, useMyNotifications } from '../hooks/useStoreExtras';
import { db } from '../lib/firebase';
import { formatBDT, formatNumberLocale, formatShortDate } from '../lib/format';
import { BD_DIVISIONS, getDistrictsForDivision, getUpazilasForDistrict } from '../lib/bdLocations';
import { getPathaoPublicTrackingUrl } from '../lib/pathao';
import { normalizeBdPhone, validateBdPhone } from '../lib/pricing';
import { copyText } from '../lib/platform';
import { useUiStore } from '../store/uiStore';
import { useToastStore } from '../store/toastStore';
import { ProductCard } from '../components/ProductCard';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { SeoHead } from '../components/SeoHead';
import type { Order, SavedAddress } from '../types/store';

type AccountTab = 'orders' | 'wishlist' | 'addresses' | 'notifications' | 'profile';

export default function Account() {
  const {
    user,
    profile,
    authReady,
    isAdmin,
    resendVerificationEmail,
    reloadUser,
    resetPassword,
    changeUserEmail,
    refreshProfile,
    logout,
  } = useAuth();
  const { data: orders = [], isLoading: ordersLoading } = useMyOrders(user?.uid, authReady);
  const { data: allProducts = [] } = useProducts(false);
  const { data: notifications = [] } = useMyNotifications(user?.uid);
  const queryClient = useQueryClient();

  const { bnNumbers, wishlistIds } = useUiStore();
  const pushToast = useToastStore((s) => s.push);

  const [activeTab, setActiveTab] = useState<AccountTab>('orders');
  const [returnOrder, setReturnOrder] = useState<Order | null>(null);
  const [returnReason, setReturnReason] = useState('');
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  // Verification banner state
  const [resendingVerify, setResendingVerify] = useState(false);
  const [reloadingVerify, setReloadingVerify] = useState(false);
  const [verifyCooldown, setVerifyCooldown] = useState(0);

  useEffect(() => {
    if (verifyCooldown <= 0) return;
    const t = window.setInterval(() => {
      setVerifyCooldown((c) => Math.max(0, c - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [verifyCooldown]);

  // Profile form state
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [division, setDivision] = useState('Dhaka');
  const [district, setDistrict] = useState('Dhaka');
  const [upazila, setUpazila] = useState('Dhanmondi');
  const [address, setAddress] = useState('');
  const [saving, setSaving] = useState(false);

  // Email change & password reset state
  const [newEmail, setNewEmail] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [updatingEmail, setUpdatingEmail] = useState(false);
  const [emailChangeStatus, setEmailChangeStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [sendingReset, setSendingReset] = useState(false);

  // New Saved Address form state
  const [showAddrForm, setShowAddrForm] = useState(false);
  const [addrLabel, setAddrLabel] = useState<SavedAddress['label']>('Home');
  const [addrRecipient, setAddrRecipient] = useState('');
  const [addrPhone, setAddrPhone] = useState('');
  const [addrDivision, setAddrDivision] = useState('Dhaka');
  const [addrDistrict, setAddrDistrict] = useState('Dhaka');
  const [addrUpazila, setAddrUpazila] = useState('Dhanmondi');
  const [addrLine, setAddrLine] = useState('');

  useEffect(() => {
    if (profile) {
      setName(profile.name || '');
      setPhone(profile.phone || '');
      setDivision(profile.division || 'Dhaka');
      setDistrict(profile.district || 'Dhaka');
      setUpazila(profile.upazila || 'Dhanmondi');
      setAddress(profile.address || '');
      setAddrRecipient(profile.name || '');
      setAddrPhone(profile.phone || '');
    } else if (user) {
      setName(user.displayName || '');
    }
  }, [profile, user]);

  const wishlistProducts = useMemo(() => {
    const mergedIds = Array.from(new Set([...(profile?.wishlist || []), ...wishlistIds]));
    return allProducts.filter((p) => mergedIds.includes(p.id));
  }, [allProducts, profile?.wishlist, wishlistIds]);

  const isEmailUnverified = Boolean(user && !user.emailVerified && !user.phoneNumber);
  const hasPasswordProvider = Boolean(user?.providerData.some((p) => p.providerId === 'password'));
  const unreadCount = notifications.filter((n) => !n.read).length;
  const savedAddresses = profile?.savedAddresses || [];
  const referralCode = profile?.referralCode || (user ? `RDR${user.uid.slice(0, 5).toUpperCase()}` : 'RDRVIP');

  const handleResendVerification = async () => {
    if (verifyCooldown > 0) return;
    setResendingVerify(true);
    try {
      await resendVerificationEmail();
      setVerifyCooldown(60);
      pushToast(`Verification email sent to ${user?.email}`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to resend email.', 'error');
    } finally {
      setResendingVerify(false);
    }
  };

  const handleRefreshVerification = async () => {
    setReloadingVerify(true);
    try {
      const verified = await reloadUser();
      if (verified) {
        pushToast('Email verified! Your account profile is active.', 'success');
      } else {
        pushToast('Email is not verified yet. Check your inbox and click the link.', 'info');
      }
    } catch {
      pushToast('Could not refresh verification status.', 'error');
    } finally {
      setReloadingVerify(false);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (isEmailUnverified) {
      pushToast('Verify your email first to save your profile.', 'error');
      return;
    }
    if (phone.trim() && !validateBdPhone(phone)) {
      pushToast('Enter a valid BD mobile number (e.g. 01712345678).', 'error');
      return;
    }

    setSaving(true);
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        name: name.trim().slice(0, 100) || 'RODROW Shopper',
        phone: phone.trim() ? normalizeBdPhone(phone) : '',
        division,
        district,
        upazila,
        address: address.trim().slice(0, 300),
        updatedAt: serverTimestamp(),
      });
      await refreshProfile();
      pushToast('Profile & phone saved.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to save profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleChangeEmail = async (e: FormEvent) => {
    e.preventDefault();
    setEmailChangeStatus(null);
    if (!user) return;
    if (isEmailUnverified) {
      setEmailChangeStatus({
        type: 'err',
        text: 'Please verify your current email address before changing to a new one.',
      });
      return;
    }

    setUpdatingEmail(true);
    try {
      await changeUserEmail(newEmail, currentPassword);
      setEmailChangeStatus({
        type: 'ok',
        text: `Verification link sent to ${newEmail.trim()}. Click that link to finalize your new email, then click "Refresh" or sign back in.`,
      });
      setNewEmail('');
      setCurrentPassword('');
      pushToast('Email verification sent to your new address.', 'success');
    } catch (err) {
      setEmailChangeStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not update email address.',
      });
    } finally {
      setUpdatingEmail(false);
    }
  };

  const handleSendPasswordReset = async () => {
    if (!user?.email) return;
    setSendingReset(true);
    try {
      await resetPassword(user.email);
      pushToast(`Password reset link sent to ${user.email}`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to send reset link.', 'error');
    } finally {
      setSendingReset(false);
    }
  };

  const handleCancelOrder = async (order: Order) => {
    if (order.status !== 'pending') return;
    setBusyOrderId(order.id);
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        status: 'cancelled',
        cancelFault: 'customer',
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'orderTracking', order.orderNumber), {
        status: 'cancelled',
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      await queryClient.invalidateQueries({ queryKey: ['my-orders'] });
      pushToast(`Order ${order.orderNumber} cancelled.`, 'info');
    } catch {
      pushToast('Could not cancel this order.', 'error');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleSubmitReturn = async (e: FormEvent) => {
    e.preventDefault();
    if (!returnOrder || !returnReason.trim()) return;
    setBusyOrderId(returnOrder.id);
    try {
      await updateDoc(doc(db, 'orders', returnOrder.id), {
        returnStatus: 'requested',
        returnReason: returnReason.trim().slice(0, 300),
        updatedAt: serverTimestamp(),
      });
      await queryClient.invalidateQueries({ queryKey: ['my-orders'] });
      pushToast(`Return request submitted for ${returnOrder.orderNumber}`, 'success');
      setReturnOrder(null);
      setReturnReason('');
    } catch {
      pushToast('Failed to submit return request.', 'error');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleAddSavedAddress = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (isEmailUnverified) {
      pushToast('Verify your email first to save addresses.', 'error');
      return;
    }
    if (!validateBdPhone(addrPhone)) {
      pushToast('Enter a valid BD mobile number.', 'error');
      return;
    }

    const newItem: SavedAddress = {
      id: `addr-${Date.now().toString(36)}`,
      label: addrLabel,
      recipientName: addrRecipient.trim() || name || 'Customer',
      phone: normalizeBdPhone(addrPhone),
      division: addrDivision,
      district: addrDistrict,
      upazila: addrUpazila,
      address: addrLine.trim(),
      isDefault: savedAddresses.length === 0,
    };

    try {
      const nextAddresses = [...savedAddresses, newItem].slice(0, 6);
      await updateDoc(doc(db, 'users', user.uid), {
        savedAddresses: nextAddresses,
        updatedAt: serverTimestamp(),
      });
      await refreshProfile();
      setShowAddrForm(false);
      setAddrLine('');
      pushToast('Address added!', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to save address.', 'error');
    }
  };

  const handleDeleteAddress = async (id: string) => {
    if (!user) return;
    try {
      const next = savedAddresses.filter((a) => a.id !== id);
      await updateDoc(doc(db, 'users', user.uid), {
        savedAddresses: next,
        updatedAt: serverTimestamp(),
      });
      await refreshProfile();
      pushToast('Address removed', 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not remove address.', 'error');
    }
  };

  const handleMarkRead = async (notifId: string) => {
    await markNotificationRead(notifId);
    await queryClient.invalidateQueries({ queryKey: ['my-notifications'] });
  };

  const tabs: Array<{ id: AccountTab; label: string; badge?: number; icon: typeof Package }> = [
    { id: 'orders', label: 'Orders', badge: orders.length || undefined, icon: Package },
    { id: 'wishlist', label: 'Wishlist', badge: wishlistProducts.length || undefined, icon: Heart },
    { id: 'addresses', label: 'Addresses', badge: savedAddresses.length || undefined, icon: MapPin },
    { id: 'notifications', label: 'Alerts', badge: unreadCount || undefined, icon: Bell },
    { id: 'profile', label: 'Profile & Security', icon: UserIcon },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-6">
      <SeoHead title="My Account | RODROW" description="Manage your orders, wishlist, saved addresses, security, and rewards." />

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#081B33]">
            {profile?.name || user?.displayName || 'My Account'}
          </h1>
          <p className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
            <span>{user?.phoneNumber || user?.email}</span>
            {user?.email && !user.phoneNumber && (
              <span
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                  user.emailVerified
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border border-amber-200'
                }`}
              >
                {user.emailVerified ? 'Verified Email' : 'Email Pending'}
              </span>
            )}
            <span>·</span>
            <span className="font-mono font-semibold text-[#FF5500]">
              {formatNumberLocale(profile?.walletPoints ?? 50, bnNumbers)} pts
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <Link
              to="/admin"
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-[#081B33] text-white text-xs font-semibold hover:bg-[#102A4C]"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#FF5500]" />
              <span>Admin Console</span>
            </Link>
          )}
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#081B33] hover:bg-slate-50 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {isEmailUnverified && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="text-xs sm:text-sm font-bold text-amber-900">Verify your email address</p>
              <p className="text-xs text-amber-800">
                We sent a confirmation link to <strong className="font-mono">{user?.email}</strong>. Please check your{' '}
                <strong>Inbox</strong> or <strong>Spam / Junk</strong> folder (ইনবক্সে না পেলে স্প্যাম ফোল্ডার চেক করুন) to verify and place orders.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={resendingVerify || verifyCooldown > 0}
              onClick={() => void handleResendVerification()}
              className="h-9 px-3 rounded-lg border border-amber-300 bg-white text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
            >
              {resendingVerify ? 'Sending...' : verifyCooldown > 0 ? `Resend (${verifyCooldown}s)` : 'Resend Email'}
            </button>
            <button
              type="button"
              disabled={reloadingVerify}
              onClick={() => void handleRefreshVerification()}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-[#081B33] text-white text-xs font-semibold hover:bg-[#102A4C] cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${reloadingVerify ? 'animate-spin' : ''}`} />
              <span>I&apos;ve Verified</span>
            </button>
          </div>
        </div>
      )}

      {/* Clean Underline Tabs */}
      <div className="flex items-center gap-1 border-b border-slate-200 overflow-x-auto no-scrollbar">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`shrink-0 inline-flex items-center gap-1.5 h-11 px-3.5 text-xs sm:text-[13px] font-semibold border-b-2 transition-colors cursor-pointer ${
                active
                  ? 'text-[#081B33] border-[#FF5500]'
                  : 'text-slate-500 border-transparent hover:text-[#081B33]'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#FF5500]' : 'text-slate-400'}`} />
              <span>{tab.label}</span>
              {typeof tab.badge === 'number' && tab.badge > 0 && (
                <span className="text-[11px] font-mono tabular-nums text-slate-400">
                  ({tab.badge})
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ORDERS TAB */}
      {activeTab === 'orders' && (
        <section className="space-y-3">
          {ordersLoading ? (
            <div className="space-y-3">
              {[1, 2].map((n) => (
                <div key={n} className="h-24 rounded-xl bg-slate-100 animate-pulse" />
              ))}
            </div>
          ) : orders.length === 0 ? (
            <div className="border border-slate-200 rounded-2xl p-8 text-center bg-slate-50 space-y-3">
              <p className="text-sm font-semibold text-[#081B33]">You have not placed any orders yet</p>
              <Link to="/shop" className="inline-flex px-4 py-2 rounded-xl bg-[#FF5500] text-white text-xs font-semibold">
                Start Shopping
              </Link>
            </div>
          ) : (
            orders.map((order) => (
              <div key={order.id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono font-bold text-[#081B33]">{order.orderNumber}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-500">{formatShortDate(order.createdAt)}</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span
                      className={`capitalize font-semibold px-2.5 py-0.5 rounded-md border ${
                        order.status === 'delivered'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : order.status === 'cancelled'
                            ? 'bg-red-50 text-red-700 border-red-200'
                            : order.status === 'on_hold'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-orange-50 text-[#FF5500] border-orange-200'
                      }`}
                    >
                      {order.status.replace(/_/g, ' ')}
                    </span>
                    <span className="font-mono font-bold text-[#081B33]">{formatBDT(order.total, bnNumbers)}</span>
                  </div>
                </div>

                {order.statusReason && (order.status === 'on_hold' || order.status === 'cancelled') && (
                  <p
                    className={`text-[11px] px-3 py-1.5 rounded-lg border ${
                      order.status === 'on_hold'
                        ? 'bg-amber-50 text-amber-900 border-amber-200'
                        : 'bg-red-50 text-red-700 border-red-200'
                    }`}
                  >
                    <strong>{order.status === 'on_hold' ? 'Hold Note:' : 'Cancellation Reason:'}</strong>{' '}
                    {order.statusReason}
                  </p>
                )}

                <div className="text-xs text-slate-600 space-y-1">
                  {order.items.map((item, idx) => (
                    <p key={idx}>
                      {item.name} × {item.quantity} {item.variant ? `(${item.variant})` : ''} —{' '}
                      <span className="font-mono">{formatBDT(item.lineTotal, bnNumbers)}</span>
                    </p>
                  ))}
                </div>

                {order.returnStatus && order.returnStatus !== 'none' && (
                  <p className="text-[11px] font-semibold text-amber-700 bg-amber-50 px-2.5 py-1 rounded-lg inline-block">
                    Return Status: {order.returnStatus}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-1">
                  <span>
                    {order.paymentMethod.toUpperCase()} {order.trxId ? `· TrxID: ${order.trxId}` : ''}
                    {order.courierProvider ? ` · ${order.courierProvider}` : ''}
                  </span>
                  <div className="flex items-center gap-2">
                    {order.status === 'pending' && (
                      <button
                        type="button"
                        disabled={busyOrderId === order.id}
                        onClick={() => void handleCancelOrder(order)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-200 text-red-600 font-semibold hover:bg-red-50 cursor-pointer"
                      >
                        <XCircle className="w-3 h-3" />
                        <span>Cancel</span>
                      </button>
                    )}
                    {order.status === 'delivered' && (!order.returnStatus || order.returnStatus === 'none') && (
                      <button
                        type="button"
                        onClick={() => setReturnOrder(order)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Request Return</span>
                      </button>
                    )}
                    {order.courierProvider === 'Pathao' && order.trackingCode && (
                      <a
                        href={getPathaoPublicTrackingUrl(order.trackingCode)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#FF5500]/40 bg-white text-[#FF5500] font-semibold hover:bg-orange-50"
                      >
                        <span>Track via Pathao</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    <Link
                      to={`/track?order=${encodeURIComponent(order.orderNumber)}`}
                      className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#081B33] text-white font-semibold hover:bg-[#102A4C]"
                    >
                      Track Timeline
                    </Link>
                  </div>
                </div>
              </div>
            ))
          )}
        </section>
      )}

      {/* WISHLIST TAB */}
      {activeTab === 'wishlist' && (
        <section>
          {wishlistProducts.length === 0 ? (
            <div className="border border-slate-200 rounded-2xl p-8 text-center bg-slate-50 space-y-3">
              <p className="text-sm font-semibold text-[#081B33]">Your wishlist is empty</p>
              <Link to="/shop" className="inline-flex px-4 py-2 rounded-xl bg-[#FF5500] text-white text-xs font-semibold">
                Explore Products
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
              {wishlistProducts.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          )}
        </section>
      )}

      {/* SAVED ADDRESSES TAB */}
      {activeTab === 'addresses' && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#081B33]">Address Book (Home / Office)</h2>
            <button
              type="button"
              onClick={() => setShowAddrForm((v) => !v)}
              className="inline-flex items-center gap-1 h-9 px-3 rounded-xl bg-[#FF5500] text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Address</span>
            </button>
          </div>

          {showAddrForm && (
            <form onSubmit={handleAddSavedAddress} className="bg-slate-50 border border-slate-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={addrLabel}
                onChange={(e) => setAddrLabel(e.target.value as SavedAddress['label'])}
                className="h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="Home">Home</option>
                <option value="Office">Office</option>
                <option value="Other">Other</option>
              </select>
              <input
                type="text"
                required
                value={addrRecipient}
                onChange={(e) => setAddrRecipient(e.target.value)}
                placeholder="Recipient name"
                className="h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white"
              />
              <input
                type="tel"
                required
                value={addrPhone}
                onChange={(e) => setAddrPhone(e.target.value)}
                placeholder="01XXXXXXXXX"
                className="h-9 px-3 text-xs font-mono border border-slate-300 rounded-lg bg-white"
              />
              <select
                value={addrDivision}
                onChange={(e) => {
                  const nextDiv = e.target.value;
                  const nextDist = getDistrictsForDivision(nextDiv)[0] || 'Dhaka';
                  setAddrDivision(nextDiv);
                  setAddrDistrict(nextDist);
                  setAddrUpazila(getUpazilasForDistrict(nextDiv, nextDist)[0] || 'Sadar');
                }}
                className="h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {BD_DIVISIONS.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
              <select
                value={addrDistrict}
                onChange={(e) => {
                  const dist = e.target.value;
                  setAddrDistrict(dist);
                  setAddrUpazila(getUpazilasForDistrict(addrDivision, dist)[0] || 'Sadar');
                }}
                className="h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {getDistrictsForDivision(addrDivision).map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
              <select
                value={addrUpazila}
                onChange={(e) => setAddrUpazila(e.target.value)}
                className="h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {getUpazilasForDistrict(addrDivision, addrDistrict).map((u) => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
              <input
                type="text"
                required
                value={addrLine}
                onChange={(e) => setAddrLine(e.target.value)}
                placeholder="House, Road, Block, Landmark"
                className="sm:col-span-2 h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white"
              />
              <div className="sm:col-span-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowAddrForm(false)} className="h-9 px-3 text-xs text-slate-600 cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="h-9 px-4 rounded-lg bg-[#081B33] text-white text-xs font-semibold cursor-pointer">
                  Save Address
                </button>
              </div>
            </form>
          )}

          {savedAddresses.length === 0 ? (
            <div className="border border-slate-200 rounded-2xl p-6 text-center text-xs text-slate-500 bg-white">
              No saved addresses yet. Add Home or Office addresses for faster checkout.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {savedAddresses.map((addr) => (
                <div key={addr.id} className="bg-white border border-slate-200 rounded-2xl p-4 flex justify-between gap-3">
                  <div className="space-y-1 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-[#081B33] text-white text-[10px] font-bold">
                        {addr.label}
                      </span>
                      <span className="font-bold text-[#081B33]">{addr.recipientName}</span>
                    </div>
                    <p className="font-mono text-slate-600">{addr.phone}</p>
                    <p className="text-slate-600">
                      {addr.address}, {addr.upazila}, {addr.district} ({addr.division})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteAddress(addr.id)}
                    aria-label="Remove saved address"
                    className="p-2 text-slate-400 hover:text-red-600 self-start cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* NOTIFICATIONS TAB */}
      {activeTab === 'notifications' && (
        <section className="space-y-3">
          {notifications.length === 0 ? (
            <div className="border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-500 bg-white">
              No order alerts yet. Status updates from Placed to Delivered appear here automatically.
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                className={`border rounded-2xl p-4 flex items-start justify-between gap-3 ${
                  n.read ? 'bg-white border-slate-200' : 'bg-orange-50/50 border-[#FF5500]/30'
                }`}
              >
                <div className="space-y-1">
                  <p className="text-xs font-bold text-[#081B33]">{n.title}</p>
                  <p className="text-xs text-slate-600">{n.body}</p>
                  <p className="text-[10px] text-slate-400">{formatShortDate(n.createdAt)}</p>
                </div>
                {!n.read && (
                  <button
                    type="button"
                    onClick={() => void handleMarkRead(n.id)}
                    className="shrink-0 text-[11px] font-semibold text-[#FF5500] hover:underline cursor-pointer"
                  >
                    Mark read
                  </button>
                )}
              </div>
            ))
          )}
        </section>
      )}

      {/* PROFILE & SECURITY TAB */}
      {activeTab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-6">
            <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <h2 className="text-base font-bold text-[#081B33]">Delivery Profile &amp; Phone Number</h2>
              <form onSubmit={handleSaveProfile} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="acc-name" className="block text-xs font-medium text-slate-700">Full Name</label>
                    <input
                      id="acc-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="acc-phone" className="block text-xs font-medium text-slate-700">Mobile Number (BD)</label>
                    <input
                      id="acc-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="01XXXXXXXXX"
                      className="w-full h-9 px-3 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <label htmlFor="acc-div" className="block text-xs font-medium text-slate-700">Division</label>
                    <select
                      id="acc-div"
                      value={division}
                      onChange={(e) => {
                        const d = e.target.value;
                        const dist = getDistrictsForDivision(d)[0] || 'Dhaka';
                        setDivision(d);
                        setDistrict(dist);
                        setUpazila(getUpazilasForDistrict(d, dist)[0] || 'Sadar');
                      }}
                      className="w-full h-9 px-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {BD_DIVISIONS.map((d) => <option key={d} value={d}>{d}</option>)}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="acc-dist" className="block text-xs font-medium text-slate-700">District</label>
                    <select
                      id="acc-dist"
                      value={district}
                      onChange={(e) => {
                        const dist = e.target.value;
                        setDistrict(dist);
                        setUpazila(getUpazilasForDistrict(division, dist)[0] || 'Sadar');
                      }}
                      className="w-full h-9 px-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {getDistrictsForDivision(division).map((d) => <option key={d} value={d}>{d}</option>)}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="acc-upazila" className="block text-xs font-medium text-slate-700">Upazila</label>
                    <select
                      id="acc-upazila"
                      value={upazila}
                      onChange={(e) => setUpazila(e.target.value)}
                      className="w-full h-9 px-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {getUpazilasForDistrict(division, district).map((u) => <option key={u} value={u}>{u}</option>)}
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <label htmlFor="acc-address" className="block text-xs font-medium text-slate-700">Street Address</label>
                  <textarea
                    id="acc-address"
                    rows={2}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full p-2.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  className="h-10 px-5 rounded-xl bg-[#081B33] text-white text-xs font-semibold hover:bg-[#102A4C] cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save Profile & Phone'}
                </button>
              </form>
            </section>

            {/* Account Security: Email Change & Password Reset */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#FF5500]" />
                  <h2 className="text-base font-bold text-[#081B33]">Account Security &amp; Email</h2>
                </div>
                <span className="text-[11px] text-slate-500">Email &amp; Password</span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <Mail className="w-4 h-4 text-slate-500" />
                  <div>
                    <p className="text-[11px] text-slate-500">Current Account Email</p>
                    <p className="font-mono font-semibold text-[#081B33]">
                      {user?.email || profile?.email || 'No email linked'}
                    </p>
                  </div>
                </div>
                {user?.email && (
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                      user.emailVerified
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {user.emailVerified ? 'Verified' : 'Unverified'}
                  </span>
                )}
              </div>

              {user?.email && (
                <form onSubmit={handleChangeEmail} className="space-y-3 pt-1">
                  <p className="text-xs font-semibold text-[#081B33]">Change Sign-In Email</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label htmlFor="acc-new-email" className="block text-xs font-medium text-slate-700">
                        New Email Address
                      </label>
                      <input
                        id="acc-new-email"
                        type="email"
                        required
                        value={newEmail}
                        onChange={(e) => setNewEmail(e.target.value)}
                        placeholder="new-email@example.com"
                        className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                    {hasPasswordProvider && (
                      <div className="space-y-1">
                        <label htmlFor="acc-cur-pw" className="block text-xs font-medium text-slate-700">
                          Current Password
                        </label>
                        <input
                          id="acc-cur-pw"
                          type="password"
                          required
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          placeholder="Confirm password"
                          className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
                        />
                      </div>
                    )}
                  </div>

                  {emailChangeStatus && (
                    <div
                      className={`p-3 rounded-xl text-xs flex items-start gap-2 border ${
                        emailChangeStatus.type === 'ok'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-red-50 border-red-200 text-red-700'
                      }`}
                    >
                      {emailChangeStatus.type === 'ok' ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      )}
                      <span>{emailChangeStatus.text}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="submit"
                      disabled={updatingEmail}
                      className="h-9 px-4 rounded-xl bg-[#FF5500] text-white text-xs font-semibold hover:bg-[#E04800] cursor-pointer"
                    >
                      {updatingEmail ? 'Verifying...' : 'Verify & Update Email'}
                    </button>

                    {hasPasswordProvider && user?.email && (
                      <button
                        type="button"
                        disabled={sendingReset}
                        onClick={() => void handleSendPasswordReset()}
                        className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#081B33] hover:bg-slate-50 cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>{sendingReset ? 'Sending...' : 'Send Password Reset Email'}</span>
                      </button>
                    )}
                  </div>
                </form>
              )}
            </section>
          </div>

          <section className="lg:col-span-5 bg-gradient-to-br from-[#081B33] to-[#112E55] text-white rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Gift className="w-5 h-5 text-[#FF5500]" />
              <h2 className="text-base font-bold">RODROW Rewards &amp; Referral</h2>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Share your referral code with friends. Earn wallet points with every completed order!
            </p>
            <div className="bg-white/10 rounded-xl p-3 flex items-center justify-between">
              <div>
                <p className="text-[10px] text-slate-300 uppercase">Your Referral Code</p>
                <p className="text-base font-mono font-bold tracking-wider">{referralCode}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  void copyText(referralCode);
                  pushToast('Referral code copied!', 'success');
                }}
                className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-[#FF5500] text-white text-xs font-semibold cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy</span>
              </button>
            </div>
            <div className="flex items-center justify-between text-xs pt-2 border-t border-white/15">
              <span className="text-slate-300">Available Wallet Points</span>
              <span className="text-sm font-mono font-bold text-[#FF5500]">
                {formatNumberLocale(profile?.walletPoints ?? 50, bnNumbers)} pts
              </span>
            </div>
          </section>
        </div>
      )}

      {/* Return Request Modal */}
      {returnOrder && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleSubmitReturn} className="w-full max-w-md bg-white rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#081B33]">
                Request Return — {returnOrder.orderNumber}
              </h3>
              <button type="button" onClick={() => setReturnOrder(null)} className="text-xs text-slate-500 cursor-pointer">
                Close
              </button>
            </div>
            <textarea
              required
              rows={3}
              value={returnReason}
              onChange={(e) => setReturnReason(e.target.value)}
              placeholder="Explain why you want to return or exchange this item..."
              className="w-full p-3 text-xs border border-slate-300 rounded-xl"
            />
            <button
              type="submit"
              disabled={busyOrderId === returnOrder.id}
              className="w-full h-10 rounded-xl bg-[#FF5500] text-white text-xs font-semibold cursor-pointer"
            >
              Submit Return Request
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
