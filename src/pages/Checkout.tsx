import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Check, CheckCircle2, Copy, Lock, MapPin, ShieldCheck, Tag, Truck } from 'lucide-react';
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { useCartStore } from '../store/cartStore';
import { useStoreSettings } from '../hooks/useSettings';
import { useProducts } from '../hooks/useCatalog';
import { useAuth } from '../hooks/useAuth';
import { createCustomerNotification } from '../hooks/useStoreExtras';
import { useUiStore } from '../store/uiStore';
import { useToastStore } from '../store/toastStore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { INITIAL_COUPONS } from '../lib/seedData';
import {
  BD_DIVISIONS,
  getDistrictsForDivision,
  getUpazilasForDistrict,
} from '../lib/bdLocations';
import {
  COD_EXTRA_FEE,
  calculateOrderSummary,
  evaluateCouponDiscount,
  getEffectivePrice,
  normalizeBdPhone,
  validateBdPhone,
  validateTrxId,
} from '../lib/pricing';
import { formatBDT, generateOrderNumber } from '../lib/format';
import { verifySendMoneyPayment } from '../lib/payment';
import { copyText } from '../lib/platform';
import { buildOrderConfirmationEmailPayload } from '../lib/email';
import { sendOrderEmailViaServer } from '../lib/emailClient';
import { suggestPathaoCityId, type PathaoArea, type PathaoCity, type PathaoZone } from '../lib/pathao';
import {
  fetchPublicPathaoAreas,
  fetchPublicPathaoCities,
  fetchPublicPathaoZones,
} from '../lib/pathaoClient';
import type { Coupon, OrderItem, PaymentMethodId, SavedAddress } from '../types/store';
import { FallbackImage } from '../components/FallbackImage';

export default function Checkout() {
  const navigate = useNavigate();
  const { items, clearSelectedItems } = useCartStore();
  const { data: settings } = useStoreSettings();
  const { data: liveProducts = [] } = useProducts(false);
  const { user, profile, resendVerificationEmail, reloadUser } = useAuth();
  const { collectedCoupons, bnNumbers } = useUiStore();
  const pushToast = useToastStore((s) => s.push);

  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [division, setDivision] = useState('Dhaka');
  const [district, setDistrict] = useState('Dhaka');
  const [upazila, setUpazila] = useState('Dhanmondi');
  const [areaName, setAreaName] = useState('');
  const [address, setAddress] = useState('');
  const [note, setNote] = useState('');

  // Pathao Courier cascading address selection (City -> Zone -> Area)
  const [pathaoAvailable, setPathaoAvailable] = useState(false);
  const [pathaoCities, setPathaoCities] = useState<PathaoCity[]>([]);
  const [pathaoZones, setPathaoZones] = useState<PathaoZone[]>([]);
  const [pathaoAreas, setPathaoAreas] = useState<PathaoArea[]>([]);
  const [pathaoCityId, setPathaoCityId] = useState<number>(0);
  const [pathaoZoneId, setPathaoZoneId] = useState<number>(0);
  const [pathaoAreaId, setPathaoAreaId] = useState<number>(0);
  const [loadingZones, setLoadingZones] = useState(false);
  const [loadingAreas, setLoadingAreas] = useState(false);

  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  const [couponMessage, setCouponMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [checkingCoupon, setCheckingCoupon] = useState(false);

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodId>('cod');
  const [trxId, setTrxId] = useState('');
  const [senderPhone, setSenderPhone] = useState('');
  const [copiedNumber, setCopiedNumber] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const profilePrefilledRef = useRef(false);
  const errorBannerRef = useRef<HTMLDivElement | null>(null);
  const abandonedDraftIdRef = useRef<string | null>(null);
  const orderCompletedRef = useRef(false);

  const savedAddresses = profile?.savedAddresses || [];

  const applySavedAddress = (addr: SavedAddress) => {
    setCustomerName(addr.recipientName);
    setPhone(addr.phone);
    setDivision(addr.division || 'Dhaka');
    setDistrict(addr.district || 'Dhaka');
    setUpazila(addr.upazila || 'Sadar');
    setAddress(addr.address);
    if (pathaoAvailable && pathaoCities.length > 0) {
      const matched = suggestPathaoCityId(addr.district || '', pathaoCities);
      if (matched) {
        setPathaoCityId(matched);
      }
    }
    profilePrefilledRef.current = true;
  };

  useEffect(() => {
    if (profilePrefilledRef.current) return;
    if (profile) {
      if (profile.name) setCustomerName(profile.name);
      if (profile.phone) setPhone(profile.phone);
      if (profile.address) setAddress(profile.address);
      if (profile.division) setDivision(profile.division);
      if (profile.district) setDistrict(profile.district);
      if (profile.upazila) setUpazila(profile.upazila);
      profilePrefilledRef.current = true;
    } else if (user?.displayName) {
      setCustomerName(user.displayName);
      profilePrefilledRef.current = true;
    }
  }, [profile, user]);

  // Load Pathao public City list (gracefully falls back to bdLocations when unconfigured)
  useEffect(() => {
    let active = true;
    void fetchPublicPathaoCities().then((res) => {
      if (!active) return;
      if (res.available && res.cities.length > 0) {
        setPathaoAvailable(true);
        setPathaoCities(res.cities);
        const suggested = suggestPathaoCityId(profile?.district || district || 'Dhaka', res.cities);
        const initialCity = res.cities.find((c) => c.city_id === suggested) || res.cities[0];
        if (initialCity) {
          setPathaoCityId(initialCity.city_id);
          setDistrict(initialCity.city_name);
        }
      } else {
        setPathaoAvailable(false);
        setPathaoCities([]);
      }
    });
    return () => {
      active = false;
    };
    // Intentionally fetch Pathao public cities once on mount (uses current district hint if available)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cascade: Pathao Zones for selected City
  useEffect(() => {
    if (!pathaoAvailable || !pathaoCityId) {
      setPathaoZones([]);
      setPathaoZoneId(0);
      setPathaoAreas([]);
      setPathaoAreaId(0);
      setAreaName('');
      return;
    }
    let active = true;
    setLoadingZones(true);
    setPathaoZoneId(0);
    setPathaoAreas([]);
    setPathaoAreaId(0);
    setAreaName('');

    void fetchPublicPathaoZones(pathaoCityId)
      .then((zones) => {
        if (!active) return;
        setPathaoZones(zones);
        const targetUpazila = (profile?.upazila || upazila || '').trim().toLowerCase();
        const matchedZone =
          zones.find((z) => z.zone_name.trim().toLowerCase() === targetUpazila) ||
          zones.find((z) => targetUpazila && z.zone_name.trim().toLowerCase().includes(targetUpazila)) ||
          zones[0];
        if (matchedZone) {
          setPathaoZoneId(matchedZone.zone_id);
          setUpazila(matchedZone.zone_name);
        }
      })
      .finally(() => {
        if (active) setLoadingZones(false);
      });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathaoAvailable, pathaoCityId]);

  // Cascade: Pathao Areas for selected Zone
  useEffect(() => {
    if (!pathaoAvailable || !pathaoZoneId) {
      setPathaoAreas([]);
      setPathaoAreaId(0);
      setAreaName('');
      return;
    }
    let active = true;
    setLoadingAreas(true);
    setPathaoAreaId(0);
    setAreaName('');

    void fetchPublicPathaoAreas(pathaoZoneId)
      .then((areas) => {
        if (!active) return;
        setPathaoAreas(areas);
        if (areas[0]) {
          setPathaoAreaId(areas[0].area_id);
          setAreaName(areas[0].area_name);
        }
      })
      .finally(() => {
        if (active) setLoadingAreas(false);
      });

    return () => {
      active = false;
    };
  }, [pathaoAvailable, pathaoZoneId]);

  useEffect(() => {
    if (formError && errorBannerRef.current) {
      errorBannerRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [formError]);

  const districtsList = useMemo(() => getDistrictsForDivision(division), [division]);
  const upazilasList = useMemo(() => getUpazilasForDistrict(division, district), [division, district]);

  const activeCartItems = useMemo(() => {
    const selected = items.filter((i) => i.selected !== false);
    return selected.length > 0 ? selected : items;
  }, [items]);

  const reconciledItems = useMemo(() => {
    return activeCartItems.map((item) => {
      const fresh = liveProducts.find((p) => p.id === item.productId);
      if (!fresh) return item;
      return {
        ...item,
        price: fresh.price,
        salePrice: fresh.salePrice ?? null,
        stock: fresh.stock,
      };
    });
  }, [activeCartItems, liveProducts]);

  const configuredCodFee = settings?.paymentMethods?.cod?.fee ?? COD_EXTRA_FEE;

  const enabledMethods = useMemo(() => {
    const pm = settings?.paymentMethods;
    const list: Array<{ id: PaymentMethodId; label: string; number?: string; accountType?: string }> = [];
    if (pm?.cod?.enabled !== false) {
      list.push({ id: 'cod', label: `Cash on Delivery (+${formatBDT(configuredCodFee, bnNumbers)})` });
    }
    if (pm?.bkash?.enabled) list.push({ id: 'bkash', label: 'bKash', number: pm.bkash.number, accountType: pm.bkash.accountType });
    if (pm?.nagad?.enabled) list.push({ id: 'nagad', label: 'Nagad', number: pm.nagad.number, accountType: pm.nagad.accountType });
    if (pm?.rocket?.enabled) list.push({ id: 'rocket', label: 'Rocket', number: pm.rocket.number, accountType: pm.rocket.accountType });
    if (pm?.upay?.enabled) list.push({ id: 'upay', label: 'Upay', number: pm.upay.number, accountType: pm.upay.accountType });
    return list;
  }, [settings, configuredCodFee, bnNumbers]);

  useEffect(() => {
    if (enabledMethods.length > 0 && !enabledMethods.some((m) => m.id === paymentMethod)) {
      setPaymentMethod(enabledMethods[0].id);
    }
  }, [enabledMethods, paymentMethod]);

  const summary = useMemo(() => {
    const deliverySettings = {
      dhakaDeliveryCharge: settings?.dhakaDeliveryCharge ?? 60,
      outsideDhakaDeliveryCharge: settings?.outsideDhakaDeliveryCharge ?? 120,
      freeDeliveryThreshold: settings?.freeDeliveryThreshold ?? 3500,
      districtCharges: settings?.districtCharges,
      codFee: configuredCodFee,
    };
    return calculateOrderSummary(reconciledItems, district, deliverySettings, appliedCoupon, Date.now(), paymentMethod);
  }, [reconciledItems, district, settings, appliedCoupon, paymentMethod, configuredCodFee]);

  // Auto-capture abandoned checkout draft (debounced 2s, skipped once order completes)
  useEffect(() => {
    if (orderCompletedRef.current || submitting || reconciledItems.length === 0) return;
    if (customerName.trim().length < 2 || !validateBdPhone(phone)) return;

    const timer = window.setTimeout(() => {
      if (orderCompletedRef.current) return;
      const cleanPhone = normalizeBdPhone(phone);
      const draftId = user?.uid
        ? `abd-${user.uid.slice(0, 12)}-${cleanPhone.slice(-6)}`
        : abandonedDraftIdRef.current || `abd-g-${Date.now().toString(36)}-${cleanPhone.slice(-4)}`;
      if (!user?.uid && abandonedDraftIdRef.current) return; // Guests write once (updates require owner auth)
      abandonedDraftIdRef.current = draftId;

      const payload: Record<string, unknown> = {
        customerName: customerName.trim().slice(0, 100),
        phone: cleanPhone,
        district: district.slice(0, 60),
        items: reconciledItems.slice(0, 25).map((item) => ({
          productId: item.productId,
          name: item.name.slice(0, 120),
          ...(item.variant ? { variant: item.variant.slice(0, 60) } : {}),
          price: getEffectivePrice(item),
          quantity: Math.max(1, Math.floor(item.quantity)),
          ...(item.image ? { image: item.image.slice(0, 400) } : {}),
        })),
        subtotal: Math.max(0, summary.subtotal),
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (user?.uid) payload.uid = user.uid;
      if (user?.email) payload.email = user.email.slice(0, 150);
      if (address.trim()) payload.address = address.trim().slice(0, 300);

      void setDoc(doc(db, 'abandonedCheckouts', draftId), payload).catch(() => {
        // Non-blocking draft capture
      });
    }, 2000);

    return () => window.clearTimeout(timer);
  }, [customerName, phone, district, address, reconciledItems, summary.subtotal, user, submitting]);

  const handleApplyCoupon = async (overrideCode?: string) => {
    const code = (overrideCode ?? couponInput).trim().toUpperCase();
    if (overrideCode) setCouponInput(code);
    if (!code) {
      setCouponMessage({ type: 'err', text: 'Enter a voucher code first.' });
      return;
    }
    setCheckingCoupon(true);
    setCouponMessage(null);
    try {
      let coupon: Coupon | null = null;
      try {
        const snap = await getDoc(doc(db, 'coupons', code));
        if (snap.exists()) coupon = snap.data() as Coupon;
      } catch {
        // fallback below
      }
      if (!coupon) {
        coupon = INITIAL_COUPONS.find((c) => c.code === code) || null;
      }

      const evalResult = evaluateCouponDiscount(summary.subtotal, coupon);
      if (!evalResult.valid || !coupon) {
        setAppliedCoupon(null);
        setCouponMessage({ type: 'err', text: evalResult.reason || 'Invalid coupon code.' });
      } else {
        setAppliedCoupon(coupon);
        setCouponMessage({
          type: 'ok',
          text: `${coupon.code} applied (-${formatBDT(evalResult.discount, bnNumbers)})`,
        });
      }
    } finally {
      setCheckingCoupon(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (reconciledItems.length === 0) {
      setFormError('Your bag is empty.');
      return;
    }
    if (customerName.trim().length < 2) {
      setFormError('Please enter your full name.');
      return;
    }
    if (!validateBdPhone(phone)) {
      setFormError('Enter a valid Bangladeshi phone number (e.g., 01712345678).');
      return;
    }
    if (address.trim().length < 5) {
      setFormError('Please enter your complete delivery address.');
      return;
    }

    if (pathaoAvailable) {
      if (!pathaoCityId) {
        setFormError('Please select your Delivery City.');
        return;
      }
      if (pathaoZones.length > 0 && !pathaoZoneId) {
        setFormError('Please select your Delivery Zone / Thana.');
        return;
      }
    }

    if (paymentMethod !== 'cod') {
      if (!validateBdPhone(senderPhone)) {
        setFormError(`Enter a valid ${paymentMethod.toUpperCase()} sender mobile number (e.g., 01712345678).`);
        return;
      }
      if (!validateTrxId(trxId, paymentMethod)) {
        setFormError(`Enter a valid ${paymentMethod.toUpperCase()} Transaction ID (6–32 alphanumeric characters).`);
        return;
      }
    }

    if (!user) {
      setFormError('Please sign in below to place and track your order.');
      return;
    }

    if (!user.emailVerified && !user.phoneNumber) {
      setFormError('Please verify your email address first using the banner above before placing an order.');
      return;
    }

    setSubmitting(true);
    try {
      const orderNumber = generateOrderNumber();
      const orderItems: OrderItem[] = reconciledItems.map((item) => {
        const unitPrice = getEffectivePrice(item);
        return {
          productId: item.productId,
          name: item.name,
          image: item.image,
          ...(item.variant ? { variant: item.variant } : {}),
          unitPrice,
          quantity: item.quantity,
          lineTotal: unitPrice * item.quantity,
        };
      });

      const normalizedPhone = normalizeBdPhone(phone);
      const itemCount = orderItems.reduce((sum, item) => sum + item.quantity, 0);
      const productIds = Array.from(new Set(orderItems.map((item) => item.productId)));
      const paymentStatus = paymentMethod === 'cod' ? 'cod_due' : 'pending';

      if (paymentMethod !== 'cod') {
        const trxCheck = verifySendMoneyPayment(paymentMethod, trxId, summary.total);
        if (!trxCheck.valid) {
          setFormError(trxCheck.error || 'Transaction ID verification failed.');
          setSubmitting(false);
          return;
        }
      }

      const orderPayload: Record<string, unknown> = {
        orderNumber,
        uid: user.uid,
        customerName: customerName.trim().slice(0, 100),
        phone: normalizedPhone,
        address: address.trim().slice(0, 300),
        division,
        district,
        upazila,
        area: (areaName || upazila).trim().slice(0, 100),
        productIds,
        items: orderItems,
        subtotal: summary.subtotal,
        deliveryCharge: summary.deliveryCharge,
        codFee: summary.codFee,
        discount: summary.discount,
        total: summary.total,
        paymentMethod,
        paymentStatus,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      if (pathaoCityId > 0) orderPayload.pathaoCityId = pathaoCityId;
      if (pathaoZoneId > 0) orderPayload.pathaoZoneId = pathaoZoneId;
      if (pathaoAreaId > 0) orderPayload.pathaoAreaId = pathaoAreaId;
      if (appliedCoupon && summary.discount > 0) orderPayload.couponCode = appliedCoupon.code;
      if (paymentMethod !== 'cod') {
        orderPayload.trxId = trxId.trim().toUpperCase().slice(0, 64);
        orderPayload.senderPhone = normalizeBdPhone(senderPhone);
      }
      if (note.trim()) orderPayload.note = note.trim().slice(0, 300);

      const trackingPayload = {
        orderNumber,
        status: 'pending',
        paymentMethod,
        paymentStatus,
        total: summary.total,
        district,
        itemCount,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const batch = writeBatch(db);
      batch.set(doc(db, 'orders', orderNumber), orderPayload);
      batch.set(doc(db, 'orderTracking', orderNumber), trackingPayload);
      await batch.commit();
      orderCompletedRef.current = true;
      if (abandonedDraftIdRef.current && user?.uid) {
        void deleteDoc(doc(db, 'abandonedCheckouts', abandonedDraftIdRef.current)).catch(() => {});
      }

      const receiptEmail = user.email || profile?.email;
      if (receiptEmail) {
        void sendOrderEmailViaServer(
          {
            enabled: settings?.brevoEnabled ?? true,
            senderEmail: settings?.brevoSenderEmail,
            senderName: settings?.brevoSenderName,
            siteUrl: typeof window !== 'undefined' ? window.location.origin : 'https://rodrowstore.vercel.app',
            cdnBase: settings?.cloudflareCdnBase || undefined,
            supportPhone: settings?.supportPhone,
            supportEmail: settings?.supportEmail,
            supportAddress: settings?.supportAddress,
          },
          buildOrderConfirmationEmailPayload({
            toEmail: receiptEmail,
            toName: customerName.trim(),
            orderNumber,
            paymentMethod,
            trxId: paymentMethod !== 'cod' ? trxId.trim().toUpperCase() : undefined,
            subtotal: summary.subtotal,
            deliveryCharge: summary.deliveryCharge,
            codFee: summary.codFee,
            discount: summary.discount,
            couponCode: appliedCoupon && summary.discount > 0 ? appliedCoupon.code : undefined,
            total: summary.total,
            district,
            address: address.trim(),
            phone: normalizedPhone,
            items: orderItems,
          }),
        );
      }

      await createCustomerNotification({
        uid: user.uid,
        orderNumber,
        title: `Order ${orderNumber} Placed`,
        body: `Your order of ${formatBDT(summary.total)} has been placed and is awaiting confirmation.`,
      });

      clearSelectedItems();

      navigate(`/order-success/${orderNumber}`, {
        state: {
          orderNumber,
          total: summary.total,
          subtotal: summary.subtotal,
          deliveryCharge: summary.deliveryCharge,
          codFee: summary.codFee,
          discount: summary.discount,
          paymentMethod,
          district,
          customerName: customerName.trim(),
          items: orderItems,
        },
      });
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.WRITE, 'orders');
      } catch (wrapped) {
        setFormError(wrapped instanceof Error ? wrapped.message : 'Failed to place order.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (items.length === 0) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="text-xl font-bold text-[#081B33]">Nothing to Checkout</h1>
        <p className="text-xs text-slate-500">Your shopping bag is empty. Add products before checking out.</p>
        <Link
          to="/shop"
          className="inline-flex items-center h-10 px-5 rounded-lg bg-[#FF5500] text-white text-xs font-semibold"
        >
          Browse Store
        </Link>
      </div>
    );
  }

  const activeMethodObj = enabledMethods.find((m) => m.id === paymentMethod);

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-6 py-5 sm:py-8 space-y-5">
      <div className="border-b border-slate-200 pb-3">
        <h1 className="text-xl sm:text-2xl font-bold text-[#081B33]">Checkout</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Fast delivery across Bangladesh · Pay via Send Money (bKash, Nagad, Rocket, Upay) or Cash on Delivery (+{formatBDT(configuredCodFee, bnNumbers)})
        </p>
      </div>

      {!user && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-[#FF5500] shrink-0 mt-0.5" />
            <div>
              <p className="text-xs sm:text-sm font-semibold text-[#081B33]">Sign in required to place order</p>
              <p className="text-xs text-slate-500">Sign in so your order links to My Orders and live notifications.</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              to="/login"
              className="h-9 px-4 rounded-lg bg-[#081B33] text-white text-xs font-semibold inline-flex items-center whitespace-nowrap"
            >
              Sign In with Email
            </Link>
          </div>
        </div>
      )}

      {user && !user.emailVerified && !user.phoneNumber && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs sm:text-sm font-semibold text-amber-900">Email verification pending ({user.email})</p>
              <p className="text-xs text-amber-800">
                Click the verification link in your Inbox (or check your Spam / Junk folder — ইনবক্সে না পেলে স্প্যাম ফোল্ডার চেক করুন), then tap &quot;I&apos;ve Verified&quot; to place your order.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                void resendVerificationEmail()
                  .then(() => pushToast('Verification email sent!', 'success'))
                  .catch((err) => pushToast(err instanceof Error ? err.message : 'Unable to send email', 'error'))
              }
              className="h-9 px-3 rounded-lg border border-amber-300 bg-white text-xs font-semibold text-amber-900 cursor-pointer"
            >
              Resend Link
            </button>
            <button
              type="button"
              onClick={() =>
                void reloadUser().then((ok) =>
                  pushToast(ok ? 'Email verified! You can place your order now.' : 'Still awaiting verification.', ok ? 'success' : 'info'),
                )
              }
              className="h-9 px-3 rounded-lg bg-[#081B33] text-white text-xs font-semibold cursor-pointer"
            >
              I&apos;ve Verified
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-5">
          <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold text-[#081B33]">1. Shipping Address</h2>
                {pathaoAvailable && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-orange-50 border border-orange-200 text-[10.5px] font-semibold text-[#C2410C]">
                    <Truck className="w-3 h-3" />
                    <span>Pathao City → Zone → Area</span>
                  </span>
                )}
              </div>
              {savedAddresses.length > 0 && (
                <span className="text-[11px] text-slate-500">Tap a saved address to autofill</span>
              )}
            </div>

            {savedAddresses.length > 0 && (
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                {savedAddresses.map((addr) => (
                  <button
                    key={addr.id}
                    type="button"
                    onClick={() => applySavedAddress(addr)}
                    className="shrink-0 text-left border border-slate-200 hover:border-[#FF5500] rounded-lg px-3 py-2 bg-slate-50 space-y-0.5 cursor-pointer"
                  >
                    <p className="text-[11px] font-bold text-[#081B33] flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-[#FF5500]" />
                      {addr.label} · {addr.district}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate max-w-[180px]">{addr.address}</p>
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1">
                <label htmlFor="checkout-name" className="block text-xs font-medium text-slate-700">Full Name *</label>
                <input
                  id="checkout-name"
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="e.g. Tanvir Ahmed"
                  className="w-full h-10 px-3 text-xs sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#FF5500]"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="checkout-phone" className="block text-xs font-medium text-slate-700">Mobile Number (BD) *</label>
                <input
                  id="checkout-phone"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="017XXXXXXXX"
                  className="w-full h-10 px-3 text-xs sm:text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#FF5500]"
                />
              </div>
            </div>

            {pathaoAvailable ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label htmlFor="checkout-pathao-city" className="block text-xs font-medium text-slate-700">
                    City (District) *
                  </label>
                  <select
                    id="checkout-pathao-city"
                    value={pathaoCityId || ''}
                    onChange={(e) => {
                      const nextId = Number(e.target.value) || 0;
                      setPathaoCityId(nextId);
                      const cityObj = pathaoCities.find((c) => c.city_id === nextId);
                      if (cityObj) setDistrict(cityObj.city_name);
                    }}
                    className="w-full h-10 px-2.5 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {pathaoCities.map((c) => (
                      <option key={c.city_id} value={c.city_id}>
                        {c.city_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="checkout-pathao-zone" className="block text-xs font-medium text-slate-700">
                    Zone / Thana *
                  </label>
                  <select
                    id="checkout-pathao-zone"
                    value={pathaoZoneId || ''}
                    disabled={loadingZones || pathaoZones.length === 0}
                    onChange={(e) => {
                      const nextId = Number(e.target.value) || 0;
                      setPathaoZoneId(nextId);
                      const zoneObj = pathaoZones.find((z) => z.zone_id === nextId);
                      if (zoneObj) setUpazila(zoneObj.zone_name);
                    }}
                    className="w-full h-10 px-2.5 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-50"
                  >
                    {loadingZones ? (
                      <option value="">Loading zones...</option>
                    ) : pathaoZones.length === 0 ? (
                      <option value="">Select city first</option>
                    ) : (
                      pathaoZones.map((z) => (
                        <option key={z.zone_id} value={z.zone_id}>
                          {z.zone_name}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="checkout-pathao-area" className="block text-xs font-medium text-slate-700">
                    Area / Delivery Point
                  </label>
                  <select
                    id="checkout-pathao-area"
                    value={pathaoAreaId || ''}
                    disabled={loadingAreas || pathaoAreas.length === 0}
                    onChange={(e) => {
                      const nextId = Number(e.target.value) || 0;
                      setPathaoAreaId(nextId);
                      const areaObj = pathaoAreas.find((a) => a.area_id === nextId);
                      setAreaName(areaObj ? areaObj.area_name : '');
                    }}
                    className="w-full h-10 px-2.5 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-50"
                  >
                    {loadingAreas ? (
                      <option value="">Loading areas...</option>
                    ) : pathaoAreas.length === 0 ? (
                      <option value="">Zone-wide delivery</option>
                    ) : (
                      pathaoAreas.map((a) => (
                        <option key={a.area_id} value={a.area_id}>
                          {a.area_name}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label htmlFor="checkout-division" className="block text-xs font-medium text-slate-700">Division *</label>
                  <select
                    id="checkout-division"
                    value={division}
                    onChange={(e) => {
                      const nextDiv = e.target.value;
                      const nextDist = getDistrictsForDivision(nextDiv)[0] || 'Dhaka';
                      const nextUpazila = getUpazilasForDistrict(nextDiv, nextDist)[0] || 'Sadar';
                      setDivision(nextDiv);
                      setDistrict(nextDist);
                      setUpazila(nextUpazila);
                    }}
                    className="w-full h-10 px-2.5 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {BD_DIVISIONS.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="checkout-district" className="block text-xs font-medium text-slate-700">District / City *</label>
                  <select
                    id="checkout-district"
                    value={district}
                    onChange={(e) => {
                      const nextDist = e.target.value;
                      setDistrict(nextDist);
                      setUpazila(getUpazilasForDistrict(division, nextDist)[0] || 'Sadar');
                    }}
                    className="w-full h-10 px-2.5 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {districtsList.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="checkout-upazila" className="block text-xs font-medium text-slate-700">Zone / Upazila / Area *</label>
                  <select
                    id="checkout-upazila"
                    value={upazila}
                    onChange={(e) => setUpazila(e.target.value)}
                    className="w-full h-10 px-2.5 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {upazilasList.map((u) => (
                      <option key={u} value={u}>{u}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div className="space-y-1">
              <label htmlFor="checkout-address" className="block text-xs font-medium text-slate-700">House, Road &amp; Landmark *</label>
              <textarea
                id="checkout-address"
                required
                rows={2}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="House no, road no, flat/floor, nearby landmark"
                className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#FF5500]"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="checkout-note" className="block text-xs font-medium text-slate-700">Delivery Note (Optional)</label>
              <input
                id="checkout-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Preferred delivery window or instructions"
                className="w-full h-10 px-3 text-xs sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#FF5500]"
              />
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
            <h2 className="text-sm sm:text-base font-bold text-[#081B33]">2. Payment Method</h2>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {enabledMethods.map((method) => {
                const selected = paymentMethod === method.id;
                return (
                  <button
                    key={method.id}
                    type="button"
                    onClick={() => {
                      setPaymentMethod(method.id);
                      setCopiedNumber(false);
                    }}
                    className={`min-h-10 px-2.5 py-2 rounded-lg border text-xs font-semibold text-center transition-colors cursor-pointer ${
                      selected
                        ? 'border-[#FF5500] bg-orange-50/70 text-[#081B33]'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    {method.label}
                  </button>
                );
              })}
            </div>

            {paymentMethod === 'cod' ? (
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-start gap-2">
                <Truck className="w-4 h-4 text-[#FF5500] shrink-0 mt-0.5" />
                <p>
                  Pay <strong className="text-[#081B33] font-mono">{formatBDT(summary.total, bnNumbers)}</strong> in cash upon delivery
                  {summary.codFee > 0 ? ` (includes +${formatBDT(summary.codFee, bnNumbers)} COD handling charge)` : ''}.
                </p>
              </div>
            ) : (
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
                <div className="text-xs text-slate-700 space-y-1.5">
                  <p className="font-semibold text-[#081B33]">
                    Send Money via {activeMethodObj?.label} ({activeMethodObj?.accountType || 'Personal'})
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2">
                    <div>
                      <span className="text-[11px] text-slate-500 block">Wallet Number</span>
                      <span className="font-mono text-sm font-bold text-[#081B33] select-all">
                        {activeMethodObj?.number || '01700-000001'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const rawNum = (activeMethodObj?.number || '01700-000001').replace(/-/g, '');
                        void copyText(rawNum).then(() => {
                          setCopiedNumber(true);
                          pushToast(`${activeMethodObj?.label} number copied`, 'success');
                          setTimeout(() => setCopiedNumber(false), 2000);
                        });
                      }}
                      className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md border border-slate-300 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-[#081B33] cursor-pointer"
                    >
                      {copiedNumber ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedNumber ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <p>
                    Send exact amount:{' '}
                    <span className="font-mono font-bold text-[#FF5500]">{formatBDT(summary.total, bnNumbers)}</span>
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="checkout-sender" className="block text-xs font-medium text-slate-700">Sender Number *</label>
                    <input
                      id="checkout-sender"
                      type="tel"
                      required
                      value={senderPhone}
                      onChange={(e) => setSenderPhone(e.target.value)}
                      placeholder="01XXXXXXXXX"
                      className="w-full h-9 px-3 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="checkout-trxid" className="block text-xs font-medium text-slate-700">Transaction ID (TrxID) *</label>
                    <input
                      id="checkout-trxid"
                      type="text"
                      required
                      value={trxId}
                      onChange={(e) => setTrxId(e.target.value)}
                      placeholder="e.g. BKS9A4X2L8"
                      className="w-full h-9 px-3 text-xs font-mono uppercase border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>

        <aside className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4 lg:sticky lg:top-24">
          <h2 className="text-sm sm:text-base font-bold text-[#081B33]">Order Summary</h2>

          <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
            {reconciledItems.map((item) => (
              <div key={`${item.productId}-${item.variant || 'default'}`} className="flex items-center gap-2.5 text-xs">
                <div className="w-11 h-11 rounded-lg overflow-hidden bg-slate-50 border border-slate-200 shrink-0">
                  <FallbackImage src={item.image} alt={item.name} className="w-full h-full object-cover" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-[#081B33] truncate">{item.name}</p>
                  <p className="text-slate-500">
                    Qty {item.quantity} {item.variant ? `· ${item.variant}` : ''}
                  </p>
                </div>
                <span className="font-mono tabular-nums font-semibold text-[#081B33] shrink-0">
                  {formatBDT(getEffectivePrice(item) * item.quantity, bnNumbers)}
                </span>
              </div>
            ))}
          </div>

          {/* Collected Vouchers + Manual Code */}
          <div className="pt-3 border-t border-slate-200 space-y-2">
            <label htmlFor="coupon-input" className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
              <Tag className="w-3.5 h-3.5 text-[#FF5500]" />
              <span>Voucher Code</span>
            </label>

            {collectedCoupons.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {collectedCoupons.map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => void handleApplyCoupon(code)}
                    className="px-2 py-1 rounded bg-orange-50 border border-[#FF5500]/30 text-[10px] font-mono font-bold text-[#FF5500] hover:bg-orange-100 cursor-pointer"
                  >
                    Use {code}
                  </button>
                ))}
              </div>
            )}

            <div className="flex gap-2">
              <input
                id="coupon-input"
                type="text"
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value)}
                placeholder="Enter code (e.g. RODROW10)"
                className="flex-1 h-9 px-3 text-xs font-mono uppercase border border-slate-300 rounded-lg focus:outline-none focus:border-[#FF5500]"
              />
              <button
                type="button"
                disabled={checkingCoupon}
                onClick={() => void handleApplyCoupon()}
                className="h-9 px-3.5 rounded-lg bg-[#081B33] text-white text-xs font-semibold cursor-pointer"
              >
                {checkingCoupon ? '...' : 'Apply'}
              </button>
            </div>
            {couponMessage && (
              <p className={`text-xs flex items-center gap-1 ${couponMessage.type === 'ok' ? 'text-emerald-700' : 'text-red-600'}`}>
                {couponMessage.type === 'ok' && <CheckCircle2 className="w-3.5 h-3.5" />}
                <span>{couponMessage.text}</span>
              </p>
            )}
          </div>

          <div className="pt-3 border-t border-slate-200 space-y-1.5 text-xs sm:text-sm">
            <div className="flex justify-between">
              <span className="text-slate-600">Subtotal</span>
              <span className="font-mono tabular-nums font-semibold text-[#081B33]">{formatBDT(summary.subtotal, bnNumbers)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Delivery ({district})</span>
              <span className="font-mono tabular-nums font-semibold text-[#081B33]">
                {summary.deliveryCharge === 0 ? 'Free' : formatBDT(summary.deliveryCharge, bnNumbers)}
              </span>
            </div>
            {summary.codFee > 0 && (
              <div className="flex justify-between text-slate-700">
                <span>Cash on Delivery Fee</span>
                <span className="font-mono tabular-nums font-semibold text-[#081B33]">
                  +{formatBDT(summary.codFee, bnNumbers)}
                </span>
              </div>
            )}
            {summary.discount > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Voucher ({appliedCoupon?.code})</span>
                <span className="font-mono tabular-nums font-semibold">-{formatBDT(summary.discount, bnNumbers)}</span>
              </div>
            )}
            <div className="flex justify-between pt-2 border-t border-slate-200 text-base font-bold text-[#081B33]">
              <span>Total Payable</span>
              <span className="font-mono tabular-nums text-[#FF5500]">{formatBDT(summary.total, bnNumbers)}</span>
            </div>
          </div>

          {formError && (
            <div
              ref={errorBannerRef}
              role="alert"
              className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-11 px-4 rounded-lg bg-[#FF5500] text-white text-sm font-semibold hover:bg-[#E04800] disabled:opacity-50 transition-colors cursor-pointer"
          >
            {submitting ? 'Confirming Order...' : `Confirm Order · ${formatBDT(summary.total, bnNumbers)}`}
          </button>

          <p className="text-[11px] text-slate-500 flex items-center justify-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
            <span>Verified pricing &amp; encrypted checkout</span>
          </p>
        </aside>
      </form>
    </div>
  );
}
