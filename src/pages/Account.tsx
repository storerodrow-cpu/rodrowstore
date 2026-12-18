import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  CheckCircle2,
  Copy,
  Gift,
  Heart,
  LogOut,
  MapPin,
  Package,
  Plus,
  RotateCcw,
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
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatBDT, formatNumberLocale, formatShortDate } from '../lib/format';
import { BD_DIVISIONS, getDistrictsForDivision, getUpazilasForDistrict } from '../lib/bdLocations';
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
  const { user, profile, authReady, refreshProfile, logout } = useAuth();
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

  // Profile form state
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [division, setDivision] = useState('Dhaka');
  const [district, setDistrict] = useState('Dhaka');
  const [upazila, setUpazila] = useState('Dhanmondi');
  const [address, setAddress] = useState('');
  const [saving, setSaving] = useState(false);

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

  const unreadCount = notifications.filter((n) => !n.read).length;
  const savedAddresses = profile?.savedAddresses || [];
  const referralCode = profile?.referralCode || (user ? `RDR${user.uid.slice(0, 5).toUpperCase()}` : 'RDRVIP');

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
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
      pushToast('Profile saved.', 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
    } finally {
      setSaving(false);
    }
  };

  const handleCancelOrder = async (order: Order) => {
    if (order.status !== 'pending') return;
    setBusyOrderId(order.id);
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        status: 'cancelled',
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

    const nextAddresses = [...savedAddresses, newItem].slice(0, 6);
    await updateDoc(doc(db, 'users', user.uid), {
      savedAddresses: nextAddresses,
      updatedAt: serverTimestamp(),
    });
    await refreshProfile();
    setShowAddrForm(false);
    setAddrLine('');
    pushToast('Address added!', 'success');
  };

  const handleDeleteAddress = async (id: string) => {
    if (!user) return;
    const next = savedAddresses.filter((a) => a.id !== id);
    await updateDoc(doc(db, 'users', user.uid), {
      savedAddresses: next,
      updatedAt: serverTimestamp(),
    });
    await refreshProfile();
    pushToast('Address removed', 'info');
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
    { id: 'profile', label: 'Profile & Rewards', icon: UserIcon },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-6">
      <SeoHead title="My Account | RODROW" description="Manage your orders, wishlist, saved addresses, and rewards." />

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#081B33]">
            {profile?.name || user?.displayName || 'My Account'}
          </h1>
          <p className="text-xs text-slate-500">
            {user?.phoneNumber || user?.email} ·{' '}
            <span className="font-mono font-semibold text-[#FF5500]">
              {formatNumberLocale(profile?.walletPoints ?? 50, bnNumbers)} pts
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2">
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

      {/* Scrollable Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`shrink-0 inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#081B33] text-white border-[#081B33]'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
              {typeof tab.badge === 'number' && tab.badge > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                    active ? 'bg-[#FF5500] text-white' : 'bg-slate-100 text-[#081B33]'
                  }`}
                >
                  {tab.badge}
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
                    <span className="capitalize font-semibold px-2 py-0.5 rounded bg-orange-50 text-[#FF5500]">
                      {order.status.replace(/_/g, ' ')}
                    </span>
                    <span className="font-mono font-bold text-[#081B33]">{formatBDT(order.total, bnNumbers)}</span>
                  </div>
                </div>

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

      {/* PROFILE & REWARDS TAB */}
      {activeTab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <h2 className="text-base font-bold text-[#081B33]">Delivery Profile</h2>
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
                  <label htmlFor="acc-phone" className="block text-xs font-medium text-slate-700">Mobile (BD)</label>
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
                {saving ? 'Saving...' : 'Save Profile'}
              </button>
            </form>
          </section>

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
