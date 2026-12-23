import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Eye,
  Mail,
  PackageCheck,
  PauseCircle,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { doc, getDoc, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import { useAdminOrders } from '../hooks/useOrders';
import { useAuth } from '../hooks/useAuth';
import { useStoreSettings } from '../hooks/useSettings';
import { createCustomerNotification, recordAuditLog } from '../hooks/useStoreExtras';
import {
  buildCustomManualEmailPayload,
  buildOrderCancelledEmailPayload,
  buildOrderConfirmationEmailPayload,
  buildOrderDeliveredEmailPayload,
  buildOrderInTransitEmailPayload,
  buildOrderOnHoldEmailPayload,
  isDeliverableCustomerEmail,
} from '../lib/email';
import { sendOrderEmailViaServer } from '../lib/emailClient';
import { db } from '../lib/firebase';
import { formatBDT, formatShortDate } from '../lib/format';
import {
  calculatePathaoCollectAmount,
  getPathaoPublicTrackingUrl,
  isValidPathaoPhone,
  normalizePathaoPhone,
  suggestPathaoCityId,
  type PathaoArea,
  type PathaoCity,
  type PathaoStore,
  type PathaoZone,
} from '../lib/pathao';
import {
  bookPathaoBulkParcels,
  bookPathaoParcel,
  calculatePathaoPrice,
  fetchPathaoAreas,
  fetchPathaoCities,
  fetchPathaoOrderInfo,
  fetchPathaoStatus,
  fetchPathaoStores,
  fetchPathaoZones,
  type PathaoBookInput,
  type PathaoOrderInfoResult,
  type PathaoPriceEstimateResult,
  type PathaoServerStatus,
} from '../lib/pathaoClient';
import { printPage } from '../lib/platform';
import { normalizeBdPhone } from '../lib/pricing';
import { buildPhoneRiskMap, getRiskBadgeClass } from '../lib/orderRisk';
import { OrderQrCode } from '../components/OrderQrCode';
import { useToastStore } from '../store/toastStore';
import type { CourierProvider, Order, OrderStatus, PaymentStatus } from '../types/store';

const STATUS_FILTERS: Array<'all' | 'returns' | OrderStatus> = [
  'all',
  'pending',
  'on_hold',
  'confirmed',
  'packed',
  'shipped',
  'out_for_delivery',
  'delivered',
  'cancelled',
  'returns',
];

function getStatusBadgeClasses(status: OrderStatus): string {
  switch (status) {
    case 'delivered':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'cancelled':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'on_hold':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'shipped':
    case 'out_for_delivery':
      return 'bg-sky-50 text-sky-800 border-sky-200';
    case 'confirmed':
    case 'packed':
      return 'bg-indigo-50 text-indigo-700 border-indigo-200';
    default:
      return 'bg-orange-50 text-[#C2410C] border-orange-200';
  }
}

export default function AdminOrders() {
  const { user, isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const { data: orders = [], isLoading } = useAdminOrders(isAdmin);
  const { data: settings } = useStoreSettings();
  const pushToast = useToastStore((s) => s.push);

  const [filter, setFilter] = useState<'all' | 'returns' | OrderStatus>('all');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState<OrderStatus>('confirmed');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [inspectedCustomerEmail, setInspectedCustomerEmail] = useState<string>('');
  const [courierInput, setCourierInput] = useState<CourierProvider>('Pathao');
  const [trackingInput, setTrackingInput] = useState('');
  const [reasonInput, setReasonInput] = useState('');
  const [cancelAsAdmin, setCancelAsAdmin] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [sendingQuickEmail, setSendingQuickEmail] = useState(false);

  // Manual Pathao Courier API Booking State (NEVER triggers on checkout)
  const [showPathaoBooker, setShowPathaoBooker] = useState(false);
  const [pathaoStatus, setPathaoStatus] = useState<PathaoServerStatus | null>(null);
  const [pathaoLoadingMeta, setPathaoLoadingMeta] = useState(false);
  const [pathaoStores, setPathaoStores] = useState<PathaoStore[]>([]);
  const [pathaoCities, setPathaoCities] = useState<PathaoCity[]>([]);
  const [pathaoZones, setPathaoZones] = useState<PathaoZone[]>([]);
  const [pathaoAreas, setPathaoAreas] = useState<PathaoArea[]>([]);
  const [pathaoStoreId, setPathaoStoreId] = useState<number>(0);
  const [pathaoCityId, setPathaoCityId] = useState<number>(0);
  const [pathaoZoneId, setPathaoZoneId] = useState<number>(0);
  const [pathaoAreaId, setPathaoAreaId] = useState<number>(0);
  const [pathaoRecipientName, setPathaoRecipientName] = useState('');
  const [pathaoRecipientPhone, setPathaoRecipientPhone] = useState('');
  const [pathaoRecipientAddress, setPathaoRecipientAddress] = useState('');
  const [pathaoAmountToCollect, setPathaoAmountToCollect] = useState<number>(0);
  const [pathaoWeight, setPathaoWeight] = useState<string>('0.5');
  const [pathaoDeliveryType, setPathaoDeliveryType] = useState<48 | 12>(48);
  const [pathaoInstruction, setPathaoInstruction] = useState('');
  const [bookingPathao, setBookingPathao] = useState(false);
  const [bulkBookingPathao, setBulkBookingPathao] = useState(false);
  const [pathaoError, setPathaoError] = useState('');
  const [pathaoLiveInfo, setPathaoLiveInfo] = useState<PathaoOrderInfoResult | null>(null);
  const [checkingPathaoInfo, setCheckingPathaoInfo] = useState(false);
  const [pathaoPriceEstimate, setPathaoPriceEstimate] = useState<PathaoPriceEstimateResult | null>(null);
  const [calculatingPathaoPrice, setCalculatingPathaoPrice] = useState(false);

  // Load initial Pathao connection status for Admin banner & bulk booking check
  useEffect(() => {
    if (!user?.uid) return;
    let active = true;
    void fetchPathaoStatus(false).then((st) => {
      if (active) setPathaoStatus(st);
    });
    return () => {
      active = false;
    };
  }, [user?.uid]);

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = { all: orders.length, returns: 0 };
    for (const o of orders) {
      counts[o.status] = (counts[o.status] || 0) + 1;
      if (o.returnStatus && o.returnStatus !== 'none') {
        counts.returns = (counts.returns || 0) + 1;
      }
    }
    return counts;
  }, [orders]);

  const phoneRiskMap = useMemo(() => buildPhoneRiskMap(orders), [orders]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (filter === 'returns') {
        if (!o.returnStatus || o.returnStatus === 'none') return false;
      } else if (filter !== 'all' && o.status !== filter) {
        return false;
      }
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.phone.toLowerCase().includes(q) ||
        (o.trxId || '').toLowerCase().includes(q)
      );
    });
  }, [orders, filter, search]);

  const inspectOrder = (order: Order, openPathaoImmediately = false) => {
    setSelectedOrder(order);
    setCourierInput(order.courierProvider || 'Pathao');
    setTrackingInput(order.trackingCode || '');
    setReasonInput(order.statusReason || '');
    setCancelAsAdmin(order.cancelFault === 'admin');
    setInspectedCustomerEmail('');
    setShowPathaoBooker(openPathaoImmediately);
    setPathaoError('');
    setPathaoLiveInfo(null);
    setPathaoPriceEstimate(null);
    setPathaoRecipientName(order.customerName);
    setPathaoRecipientPhone(normalizePathaoPhone(order.phone));
    const areaChunk = order.area && order.area !== order.upazila ? `, ${order.area}` : '';
    setPathaoRecipientAddress(
      `${order.address}${areaChunk}${order.upazila ? `, ${order.upazila}` : ''}${order.district ? `, ${order.district}` : ''}`,
    );
    setPathaoAmountToCollect(calculatePathaoCollectAmount(order));
    setPathaoWeight('0.5');
    setPathaoDeliveryType(48);
    setPathaoInstruction(order.note || '');
    setPathaoCityId(order.pathaoCityId || 0);
    setPathaoZoneId(order.pathaoZoneId || 0);
    setPathaoAreaId(order.pathaoAreaId || 0);
    setPathaoZones([]);
    setPathaoAreas([]);

    void (async () => {
      try {
        const snap = await getDoc(doc(db, 'users', order.uid));
        if (snap.exists()) {
          const email = (snap.data() as { email?: string }).email || '';
          if (isDeliverableCustomerEmail(email)) {
            setInspectedCustomerEmail(email);
          }
        }
      } catch {
        // optional lookup
      }
    })();
  };

  // Auto-fetch live Pathao server status whenever inspecting an order already booked with Pathao
  useEffect(() => {
    if (!selectedOrder || selectedOrder.courierProvider !== 'Pathao' || !selectedOrder.trackingCode) {
      setPathaoLiveInfo(null);
      return;
    }
    let active = true;
    setCheckingPathaoInfo(true);
    void fetchPathaoOrderInfo(selectedOrder.trackingCode)
      .then((info) => {
        if (active) setPathaoLiveInfo(info);
      })
      .finally(() => {
        if (active) setCheckingPathaoInfo(false);
      });
    return () => {
      active = false;
    };
  }, [selectedOrder?.id, selectedOrder?.courierProvider, selectedOrder?.trackingCode]);

  // Load Pathao stores & cities when admin opens the manual Pathao booking drawer
  useEffect(() => {
    if (!showPathaoBooker || !selectedOrder) return;
    let active = true;
    setPathaoLoadingMeta(true);
    setPathaoError('');

    void (async () => {
      try {
        const st = await fetchPathaoStatus(false);
        if (!active) return;
        setPathaoStatus(st);
        if (!st.configured) {
          setPathaoError(
            st.error ||
              'Pathao API env vars (PATHAO_CLIENT_ID, PATHAO_CLIENT_SECRET, PATHAO_USERNAME, PATHAO_PASSWORD) are not set on the server yet.',
          );
          return;
        }

        const [storesRes, citiesRes] = await Promise.all([fetchPathaoStores(), fetchPathaoCities()]);
        if (!active) return;

        if (storesRes.error) {
          setPathaoError(storesRes.error);
        } else {
          setPathaoStores(storesRes.stores);
          const defaultStore =
            storesRes.stores.find((s) => s.is_default_store) ||
            storesRes.stores.find((s) => s.store_id === st.defaultStoreId) ||
            storesRes.stores[0];
          if (defaultStore) {
            setPathaoStoreId(defaultStore.store_id);
          } else if (st.defaultStoreId) {
            setPathaoStoreId(st.defaultStoreId);
          }
        }

        if (!citiesRes.error) {
          setPathaoCities(citiesRes.cities);
          if (selectedOrder.pathaoCityId) {
            setPathaoCityId(selectedOrder.pathaoCityId);
          } else {
            const matchedCityId = suggestPathaoCityId(selectedOrder.district, citiesRes.cities);
            if (matchedCityId) {
              setPathaoCityId(matchedCityId);
            }
          }
        }
      } finally {
        if (active) setPathaoLoadingMeta(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [showPathaoBooker, selectedOrder]);

  // Load Zones when Pathao City changes (preserves checkout pathaoZoneId if it matches)
  useEffect(() => {
    if (!showPathaoBooker || !pathaoCityId) {
      setPathaoZones([]);
      setPathaoAreas([]);
      return;
    }
    let active = true;
    void fetchPathaoZones(pathaoCityId).then((res) => {
      if (!active) return;
      setPathaoZones(res.zones);
      const preferredZoneId =
        selectedOrder?.pathaoCityId === pathaoCityId ? selectedOrder.pathaoZoneId || 0 : 0;
      const hasPreferred = preferredZoneId > 0 && res.zones.some((z) => z.zone_id === preferredZoneId);
      setPathaoZoneId((prev) => {
        if (hasPreferred) return preferredZoneId;
        if (prev > 0 && res.zones.some((z) => z.zone_id === prev)) return prev;
        return 0;
      });
      if (!hasPreferred) {
        setPathaoAreas([]);
        setPathaoAreaId(0);
      }
    });
    return () => {
      active = false;
    };
  }, [showPathaoBooker, pathaoCityId, selectedOrder]);

  // Load Areas when Pathao Zone changes (preserves checkout pathaoAreaId if it matches)
  useEffect(() => {
    if (!showPathaoBooker || !pathaoZoneId) {
      setPathaoAreas([]);
      return;
    }
    let active = true;
    void fetchPathaoAreas(pathaoZoneId).then((res) => {
      if (!active) return;
      setPathaoAreas(res.areas);
      const preferredAreaId =
        selectedOrder?.pathaoZoneId === pathaoZoneId ? selectedOrder.pathaoAreaId || 0 : 0;
      const hasPreferred = preferredAreaId > 0 && res.areas.some((a) => a.area_id === preferredAreaId);
      setPathaoAreaId((prev) => {
        if (hasPreferred) return preferredAreaId;
        if (prev > 0 && res.areas.some((a) => a.area_id === prev)) return prev;
        return 0;
      });
    });
    return () => {
      active = false;
    };
  }, [showPathaoBooker, pathaoZoneId, selectedOrder]);

  // Live Pathao Price Calculation preview when Store + City + Zone are chosen
  useEffect(() => {
    if (!showPathaoBooker || !pathaoStatus?.configured || !pathaoStoreId || !pathaoCityId || !pathaoZoneId) {
      setPathaoPriceEstimate(null);
      return;
    }
    let active = true;
    setCalculatingPathaoPrice(true);
    void calculatePathaoPrice({
      storeId: pathaoStoreId,
      recipientCity: pathaoCityId,
      recipientZone: pathaoZoneId,
      itemWeight: Math.max(0.5, Number(pathaoWeight) || 0.5),
      deliveryType: pathaoDeliveryType,
      itemType: 2,
    })
      .then((res) => {
        if (active) setPathaoPriceEstimate(res);
      })
      .finally(() => {
        if (active) setCalculatingPathaoPrice(false);
      });
    return () => {
      active = false;
    };
  }, [
    showPathaoBooker,
    pathaoStatus?.configured,
    pathaoStoreId,
    pathaoCityId,
    pathaoZoneId,
    pathaoWeight,
    pathaoDeliveryType,
  ]);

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

  const triggerOrderStageEmail = (
    order: Order,
    nextStatus: OrderStatus,
    courier?: CourierProvider,
    trackingCode?: string,
    statusReason?: string,
    silentSuccess = false,
  ) => {
    const cleanTracking = trackingCode?.trim() || order.trackingCode || '';
    const effectiveCourier = courier || order.courierProvider;
    const courierChanged = Boolean(courier && courier !== order.courierProvider);
    const trackingChanged = Boolean(cleanTracking) && cleanTracking !== (order.trackingCode || '');
    const isTransitTransition =
      (nextStatus === 'shipped' || nextStatus === 'out_for_delivery') &&
      (order.status !== nextStatus || trackingChanged || courierChanged);
    const isDeliveredTransition = nextStatus === 'delivered' && order.status !== 'delivered';
    const isHoldTransition = nextStatus === 'on_hold' && order.status !== 'on_hold';
    const isCancelledTransition = nextStatus === 'cancelled' && order.status !== 'cancelled';

    if (!isTransitTransition && !isDeliveredTransition && !isHoldTransition && !isCancelledTransition) return;

    void (async () => {
      try {
        let customerEmail =
          selectedOrder?.id === order.id && isDeliverableCustomerEmail(inspectedCustomerEmail)
            ? inspectedCustomerEmail
            : undefined;
        if (!customerEmail) {
          const userSnap = await getDoc(doc(db, 'users', order.uid));
          customerEmail = userSnap.exists() ? (userSnap.data() as { email?: string }).email : undefined;
        }
        if (!customerEmail || !isDeliverableCustomerEmail(customerEmail)) {
          if (!silentSuccess) {
            pushToast(`Order ${order.orderNumber} saved (buyer has no email address — notification skipped).`, 'info');
          }
          return;
        }

        const brevoConfig = brevoSettingsPayload();
        let emailResult = { sent: false, skipped: true } as { sent: boolean; skipped?: boolean; reason?: string };

        if (isDeliveredTransition) {
          emailResult = await sendOrderEmailViaServer(
            brevoConfig,
            buildOrderDeliveredEmailPayload({
              toEmail: customerEmail,
              toName: order.customerName,
              orderNumber: order.orderNumber,
              district: order.district,
              subtotal: order.subtotal,
              deliveryCharge: order.deliveryCharge,
              codFee: order.codFee,
              discount: order.discount,
              couponCode: order.couponCode,
              total: order.total,
              paymentMethod: order.paymentMethod,
              items: order.items,
            }),
          );
        } else if (isHoldTransition) {
          emailResult = await sendOrderEmailViaServer(
            brevoConfig,
            buildOrderOnHoldEmailPayload({
              toEmail: customerEmail,
              toName: order.customerName,
              orderNumber: order.orderNumber,
              holdReason:
                statusReason?.trim() ||
                'We are temporarily holding your order to verify payment or delivery details.',
              total: order.total,
              paymentMethod: order.paymentMethod,
              supportPhone: settings?.supportPhone,
              supportEmail: settings?.supportEmail,
              items: order.items,
            }),
          );
        } else if (isCancelledTransition) {
          emailResult = await sendOrderEmailViaServer(
            brevoConfig,
            buildOrderCancelledEmailPayload({
              toEmail: customerEmail,
              toName: order.customerName,
              orderNumber: order.orderNumber,
              cancelReason:
                statusReason?.trim() ||
                'Cancelled by store administration or per customer request.',
              total: order.total,
              paymentMethod: order.paymentMethod,
              paymentStatus: order.paymentStatus,
              supportPhone: settings?.supportPhone,
              supportEmail: settings?.supportEmail,
              items: order.items,
            }),
          );
        } else {
          emailResult = await sendOrderEmailViaServer(
            brevoConfig,
            buildOrderInTransitEmailPayload({
              toEmail: customerEmail,
              toName: order.customerName,
              orderNumber: order.orderNumber,
              statusLabel: nextStatus === 'out_for_delivery' ? 'Out for Delivery' : 'Shipped',
              courierProvider: effectiveCourier,
              trackingCode: cleanTracking || undefined,
              district: order.district,
              address: order.address,
              subtotal: order.subtotal,
              deliveryCharge: order.deliveryCharge,
              codFee: order.codFee,
              discount: order.discount,
              couponCode: order.couponCode,
              total: order.total,
              paymentMethod: order.paymentMethod,
              items: order.items,
            }),
          );
        }

        if (emailResult.sent) {
          if (!silentSuccess) {
            pushToast(`Brevo email sent to ${customerEmail} for ${order.orderNumber}.`, 'success');
          }
        } else if (emailResult.skipped) {
          if (!silentSuccess) {
            pushToast(
              `Order saved, but Brevo email skipped: ${emailResult.reason || 'Configure server email settings.'}`,
              'info',
            );
          }
        } else if (emailResult.reason) {
          pushToast(`Order saved, but Brevo email failed: ${emailResult.reason}`, 'error');
        }
      } catch {
        // Never block fulfillment actions on optional Brevo email delivery
      }
    })();
  };

  const handleResendOrderEmail = async (
    order: Order,
    templateType: 'order_confirmation' | 'order_in_transit' | 'order_delivered',
  ) => {
    if (!inspectedCustomerEmail || !isDeliverableCustomerEmail(inspectedCustomerEmail)) {
      pushToast('This buyer account does not have a valid email address.', 'info');
      return;
    }
    setSendingQuickEmail(true);
    try {
      const payload =
        templateType === 'order_confirmation'
          ? buildOrderConfirmationEmailPayload({
              toEmail: inspectedCustomerEmail,
              toName: order.customerName,
              orderNumber: order.orderNumber,
              paymentMethod: order.paymentMethod,
              trxId: order.trxId,
              subtotal: order.subtotal,
              deliveryCharge: order.deliveryCharge,
              codFee: order.codFee ?? 0,
              discount: order.discount,
              couponCode: order.couponCode,
              total: order.total,
              district: order.district,
              address: order.address,
              phone: order.phone,
              items: order.items,
            })
          : templateType === 'order_delivered'
            ? buildOrderDeliveredEmailPayload({
                toEmail: inspectedCustomerEmail,
                toName: order.customerName,
                orderNumber: order.orderNumber,
                district: order.district,
                subtotal: order.subtotal,
                deliveryCharge: order.deliveryCharge,
                codFee: order.codFee,
                discount: order.discount,
                couponCode: order.couponCode,
                total: order.total,
                paymentMethod: order.paymentMethod,
                items: order.items,
              })
            : buildOrderInTransitEmailPayload({
                toEmail: inspectedCustomerEmail,
                toName: order.customerName,
                orderNumber: order.orderNumber,
                statusLabel: order.status === 'out_for_delivery' ? 'Out for Delivery' : 'Shipped',
                courierProvider: order.courierProvider || courierInput,
                trackingCode: order.trackingCode || trackingInput.trim() || undefined,
                district: order.district,
                address: order.address,
                subtotal: order.subtotal,
                deliveryCharge: order.deliveryCharge,
                codFee: order.codFee,
                discount: order.discount,
                couponCode: order.couponCode,
                total: order.total,
                paymentMethod: order.paymentMethod,
                items: order.items,
              });

      const result = await sendOrderEmailViaServer(brevoSettingsPayload(), payload);
      if (result.sent) {
        pushToast(`Sent ${templateType.replace(/_/g, ' ')} email to ${inspectedCustomerEmail}.`, 'success');
      } else {
        pushToast(result.reason || 'Brevo declined to send the email.', 'error');
      }
    } finally {
      setSendingQuickEmail(false);
    }
  };

  const handleUpdateOrder = async (
    order: Order,
    nextStatus: OrderStatus,
    nextPaymentStatus: PaymentStatus,
    courier?: CourierProvider,
    trackingCode?: string,
    statusReason?: string,
    cancelFaultOverride?: 'customer' | 'admin',
  ) => {
    setUpdating(true);
    try {
      const cleanReason = (statusReason !== undefined ? statusReason : reasonInput).trim().slice(0, 300);
      const effectiveCancelFault: 'customer' | 'admin' | undefined =
        nextStatus === 'cancelled'
          ? cancelFaultOverride || (cancelAsAdmin ? 'admin' : 'customer')
          : undefined;
      const batch = writeBatch(db);
      const orderPatch: Record<string, unknown> = {
        status: nextStatus,
        paymentStatus: nextPaymentStatus,
        updatedAt: serverTimestamp(),
      };
      const trackPatch: Record<string, unknown> = {
        status: nextStatus,
        paymentStatus: nextPaymentStatus,
        updatedAt: serverTimestamp(),
      };
      if (courier) {
        orderPatch.courierProvider = courier;
        trackPatch.courierProvider = courier;
      }
      if (trackingCode !== undefined && trackingCode.trim()) {
        orderPatch.trackingCode = trackingCode.trim();
        trackPatch.trackingCode = trackingCode.trim();
      }
      if (nextStatus === 'on_hold' || nextStatus === 'cancelled' || cleanReason) {
        orderPatch.statusReason = cleanReason;
        trackPatch.statusReason = cleanReason;
      }
      if (effectiveCancelFault) {
        orderPatch.cancelFault = effectiveCancelFault;
      }

      batch.update(doc(db, 'orders', order.id), orderPatch);
      batch.update(doc(db, 'orderTracking', order.orderNumber), trackPatch);
      await batch.commit();

      // Trigger buyer notification email immediately after Firestore commit
      triggerOrderStageEmail(order, nextStatus, courier, trackingCode, cleanReason);

      const notifBody =
        nextStatus === 'on_hold'
          ? cleanReason
            ? `Order placed on hold: ${cleanReason}`
            : 'Order placed on hold for payment or address confirmation.'
          : nextStatus === 'cancelled'
            ? cleanReason
              ? `Order cancelled: ${cleanReason}`
              : 'Order was cancelled by RODROW support.'
            : trackingCode?.trim()
              ? `Dispatched via ${courier || order.courierProvider || 'Courier'} (Tracking: ${trackingCode.trim()}).`
              : `Order status updated to ${nextStatus.replace(/_/g, ' ')}.`;

      await createCustomerNotification({
        uid: order.uid,
        orderNumber: order.orderNumber,
        title: `Order ${order.orderNumber} is ${nextStatus.replace(/_/g, ' ')}`,
        body: notifBody,
      });
      await recordAuditLog({
        actorUid: user?.uid || 'admin',
        actorEmail: user?.email || 'admin',
        action: 'ORDER_UPDATE',
        target: order.orderNumber,
        details: `status=${nextStatus}, payment=${nextPaymentStatus}${cleanReason ? `, reason=${cleanReason}` : ''}`,
      });

      await queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      setSelectedOrder((prev) =>
        prev && prev.id === order.id
          ? {
              ...prev,
              status: nextStatus,
              paymentStatus: nextPaymentStatus,
              ...(courier ? { courierProvider: courier } : {}),
              ...(trackingCode?.trim() ? { trackingCode: trackingCode.trim() } : {}),
              ...(nextStatus === 'on_hold' || nextStatus === 'cancelled' || cleanReason
                ? { statusReason: cleanReason }
                : {}),
              ...(effectiveCancelFault ? { cancelFault: effectiveCancelFault } : {}),
            }
          : prev,
      );
      pushToast(`Order ${order.orderNumber} updated to ${nextStatus.replace(/_/g, ' ')}`, 'success');
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Failed to update order status. Please check permissions and retry.',
        'error',
      );
    } finally {
      setUpdating(false);
    }
  };

  const handleReturnDecision = async (order: Order, nextReturnStatus: 'approved' | 'rejected') => {
    setUpdating(true);
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        returnStatus: nextReturnStatus,
        updatedAt: serverTimestamp(),
      });
      await createCustomerNotification({
        uid: order.uid,
        orderNumber: order.orderNumber,
        title: `Return ${nextReturnStatus} for ${order.orderNumber}`,
        body:
          nextReturnStatus === 'approved'
            ? 'Our Dhaka fulfillment desk approved your return/exchange request and will contact you shortly.'
            : 'Your return/exchange request could not be approved under our return policy. Contact support if needed.',
      });
      if (inspectedCustomerEmail && isDeliverableCustomerEmail(inspectedCustomerEmail)) {
        void sendOrderEmailViaServer(
          brevoSettingsPayload(),
          buildCustomManualEmailPayload({
            toEmail: inspectedCustomerEmail,
            toName: order.customerName,
            subject: `Return request ${nextReturnStatus}: ${order.orderNumber} | RODROW`,
            badgeText: 'Return & Exchange Update',
            headline: `Your return request is ${nextReturnStatus}.`,
            message:
              nextReturnStatus === 'approved'
                ? `Hi ${order.customerName},\n\nYour return/exchange request for order #${order.orderNumber} has been approved. Our team will coordinate pickup or replacement within 24–48 hours.`
                : `Hi ${order.customerName},\n\nAfter reviewing your return/exchange request for order #${order.orderNumber}, we are unable to approve it at this time. Please reach out to our support team if you have questions.`,
            ctaLabel: 'View My Orders',
            ctaUrl: 'https://rodrowstore.vercel.app/account',
          }),
        );
      }
      await queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      setSelectedOrder((prev) =>
        prev && prev.id === order.id ? { ...prev, returnStatus: nextReturnStatus } : prev,
      );
      pushToast(`Return request ${nextReturnStatus} for ${order.orderNumber}`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to update return status.', 'error');
    } finally {
      setUpdating(false);
    }
  };

  const handleBookPathaoParcel = async () => {
    if (!selectedOrder) return;
    setPathaoError('');
    setBookingPathao(true);
    try {
      const totalQty = Math.max(
        1,
        selectedOrder.items.reduce((sum, it) => sum + (Number(it.quantity) || 1), 0),
      );
      const itemSummary = selectedOrder.items
        .map((it) => `${it.name} x${it.quantity}${it.variant ? ` (${it.variant})` : ''}`)
        .join(', ')
        .slice(0, 190);

      const res = await bookPathaoParcel({
        storeId: pathaoStoreId || undefined,
        merchantOrderId: selectedOrder.orderNumber,
        recipientName: pathaoRecipientName,
        recipientPhone: pathaoRecipientPhone,
        recipientAddress: pathaoRecipientAddress,
        recipientCity: pathaoCityId || undefined,
        recipientZone: pathaoZoneId || undefined,
        recipientArea: pathaoAreaId || undefined,
        deliveryType: pathaoDeliveryType,
        itemType: 2,
        itemQuantity: totalQty,
        itemWeight: Number(pathaoWeight) || 0.5,
        itemDescription: itemSummary,
        specialInstruction: pathaoInstruction,
        amountToCollect: Math.max(0, Math.round(Number(pathaoAmountToCollect) || 0)),
      });

      if (!res.booked || !res.consignmentId) {
        setPathaoError(res.error || 'Pathao API did not return a consignment ID.');
        return;
      }

      const cid = res.consignmentId;
      setCourierInput('Pathao');
      setTrackingInput(cid);
      setShowPathaoBooker(false);

      await handleUpdateOrder(
        selectedOrder,
        'shipped',
        selectedOrder.paymentStatus,
        'Pathao',
        cid,
      );

      await recordAuditLog({
        actorUid: user?.uid || 'admin',
        actorEmail: user?.email || 'admin',
        action: 'PATHAO_PARCEL_BOOKED',
        target: selectedOrder.orderNumber,
        details: `consignmentId=${cid}, collect=${pathaoAmountToCollect}`,
      });

      pushToast(`Pathao booked! Consignment: ${cid}`, 'success');
    } catch (err) {
      setPathaoError(err instanceof Error ? err.message : 'Unable to book parcel via Pathao.');
    } finally {
      setBookingPathao(false);
    }
  };

  const handleCheckPathaoStatus = async (consignmentId: string) => {
    setCheckingPathaoInfo(true);
    try {
      const info = await fetchPathaoOrderInfo(consignmentId);
      setPathaoLiveInfo(info);
      if (!info.ok) {
        pushToast(info.error || 'Could not fetch live Pathao status.', 'error');
      }
    } finally {
      setCheckingPathaoInfo(false);
    }
  };

  const handleBulkUpdate = async () => {
    if (selectedIds.length === 0) return;
    setUpdating(true);
    try {
      const batch = writeBatch(db);
      const updatedOrders: Order[] = [];
      for (const id of selectedIds) {
        const ord = orders.find((o) => o.id === id);
        if (!ord) continue;
        batch.update(doc(db, 'orders', ord.id), { status: bulkStatus, updatedAt: serverTimestamp() });
        batch.update(doc(db, 'orderTracking', ord.orderNumber), { status: bulkStatus, updatedAt: serverTimestamp() });
        updatedOrders.push(ord);
      }
      await batch.commit();
      for (const ord of updatedOrders) {
        triggerOrderStageEmail(ord, bulkStatus, undefined, undefined, undefined, true);
      }
      await queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      pushToast(`Updated ${selectedIds.length} orders to ${bulkStatus.replace(/_/g, ' ')}`, 'success');
      setSelectedIds([]);
    } catch {
      pushToast('Bulk status update failed.', 'error');
    } finally {
      setUpdating(false);
    }
  };

  const handleBulkPathaoBook = async () => {
    if (selectedIds.length === 0) return;
    if (!pathaoStatus?.configured) {
      pushToast('Configure Pathao server env vars in Hosting Secrets before bulk booking.', 'error');
      return;
    }
    setBulkBookingPathao(true);
    try {
      const selectedOrders = selectedIds
        .map((id) => orders.find((o) => o.id === id))
        .filter((o): o is Order => Boolean(o))
        .filter((o) => o.status !== 'cancelled' && o.status !== 'delivered' && o.courierProvider !== 'Pathao');

      if (selectedOrders.length === 0) {
        pushToast('No eligible unshipped orders selected for Pathao bulk booking.', 'info');
        return;
      }

      let effectiveStoreId = pathaoStatus.defaultStoreId || 0;
      if (!effectiveStoreId) {
        const storesRes = await fetchPathaoStores();
        const firstStore = storesRes.stores.find((s) => s.is_default_store) || storesRes.stores[0];
        effectiveStoreId = firstStore?.store_id || 0;
      }
      if (!effectiveStoreId) {
        pushToast('No Pathao pickup Store ID found. Set PATHAO_STORE_ID or create a pickup store in Settings.', 'error');
        return;
      }

      const payloadList: PathaoBookInput[] = [];
      for (const ord of selectedOrders.slice(0, 50)) {
        const fullAddr = `${ord.address}${ord.upazila ? `, ${ord.upazila}` : ''}${ord.district ? `, ${ord.district}` : ''}`;
        if (!isValidPathaoPhone(ord.phone)) {
          pushToast(`Order ${ord.orderNumber}: invalid phone "${ord.phone}" for Pathao.`, 'error');
          return;
        }
        if (fullAddr.trim().length < 10) {
          pushToast(`Order ${ord.orderNumber}: delivery address must be at least 10 characters.`, 'error');
          return;
        }
        payloadList.push({
          storeId: effectiveStoreId,
          merchantOrderId: ord.orderNumber,
          recipientName: ord.customerName,
          recipientPhone: normalizePathaoPhone(ord.phone),
          recipientAddress: fullAddr,
          recipientCity: ord.pathaoCityId || undefined,
          recipientZone: ord.pathaoZoneId || undefined,
          recipientArea: ord.pathaoAreaId || undefined,
          deliveryType: 48,
          itemType: 2,
          itemQuantity: Math.max(1, ord.items.reduce((s, it) => s + (Number(it.quantity) || 1), 0)),
          itemWeight: 0.5,
          itemDescription: ord.items.map((it) => `${it.name} x${it.quantity}`).join(', ').slice(0, 190),
          specialInstruction: ord.note || undefined,
          amountToCollect: calculatePathaoCollectAmount(ord),
        });
      }

      const bulkRes = await bookPathaoBulkParcels(payloadList);
      if (!bulkRes.accepted) {
        pushToast(bulkRes.error || 'Pathao rejected the bulk order request.', 'error');
        return;
      }

      const batch = writeBatch(db);
      for (const ord of selectedOrders.slice(0, 50)) {
        batch.update(doc(db, 'orders', ord.id), {
          status: 'shipped',
          courierProvider: 'Pathao',
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'orderTracking', ord.orderNumber), {
          status: 'shipped',
          courierProvider: 'Pathao',
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();

      for (const ord of selectedOrders.slice(0, 50)) {
        triggerOrderStageEmail(ord, 'shipped', 'Pathao', undefined, undefined, true);
      }

      await recordAuditLog({
        actorUid: user?.uid || 'admin',
        actorEmail: user?.email || 'admin',
        action: 'PATHAO_BULK_BOOKED',
        target: `${payloadList.length} orders`,
        details: payloadList.map((p) => p.merchantOrderId).join(', '),
      });

      await queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      setSelectedIds([]);
      pushToast(bulkRes.message || `Submitted ${payloadList.length} orders to Pathao!`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Bulk Pathao booking failed.', 'error');
    } finally {
      setBulkBookingPathao(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-[#081B33]">Orders &amp; Fulfillment</h1>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800">
              <ShieldCheck className="w-3 h-3" />
              <span>Manual Review Required · Auto-Booking OFF</span>
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Inspect phone, address &amp; TrxID first, then click <strong>Pathao Book</strong> on any order row or bulk book selected orders.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order #, name, phone, TrxID"
            className="w-full h-9 pl-8 pr-3 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#FF5500]"
          />
        </div>
      </div>

      {/* Clear Pathao Courier Readiness Bar */}
      {pathaoStatus && (
        <div
          className={`print:hidden rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
            pathaoStatus.configured
              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}
        >
          <div className="flex items-center gap-2">
            <Truck className={`w-4 h-4 shrink-0 ${pathaoStatus.configured ? 'text-emerald-700' : 'text-amber-700'}`} />
            {pathaoStatus.configured ? (
              <span>
                <strong>Pathao Merchant API Ready</strong> ({pathaoStatus.mode}) · Click{' '}
                <strong>Pathao Book</strong> on any order row to verify details &amp; dispatch.
              </span>
            ) : !pathaoStatus.apiReachable ? (
              <span>
                <strong>Pathao Courier API unreachable</strong> —{' '}
                {pathaoStatus.error || 'Backend /api endpoint is not responding on this host.'}
              </span>
            ) : (
              <span>
                <strong>Pathao Courier API awaiting server env vars</strong> — Add{' '}
                <code className="font-mono">PATHAO_CLIENT_ID</code>,{' '}
                <code className="font-mono">PATHAO_CLIENT_SECRET</code>,{' '}
                <code className="font-mono">PATHAO_USERNAME</code>, <code className="font-mono">PATHAO_PASSWORD</code>{' '}
                in Secrets to enable one-click parcel booking.
              </span>
            )}
          </div>
          <Link
            to="/admin/settings"
            className="text-[11px] font-semibold text-[#081B33] underline shrink-0"
          >
            {pathaoStatus.configured ? 'Manage Pathao Stores →' : 'Setup Pathao in Settings →'}
          </Link>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {STATUS_FILTERS.map((s) => {
            const count = statusCounts[s] || 0;
            return (
              <button
                key={s}
                type="button"
                onClick={() => setFilter(s)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  filter === s
                    ? 'bg-[#081B33] text-white'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span>{s.replace(/_/g, ' ')}</span>
                <span
                  className={`text-[10px] font-mono tabular-nums px-1.5 py-0.2 rounded ${
                    filter === s ? 'bg-white/15 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 bg-orange-50 border border-orange-200 px-3 py-1.5 rounded-lg">
            <span className="text-xs font-semibold text-[#081B33]">{selectedIds.length} selected</span>
            <select
              value={bulkStatus}
              onChange={(e) => setBulkStatus(e.target.value as OrderStatus)}
              className="h-7 px-2 text-xs border border-slate-300 rounded bg-white"
            >
              <option value="on_hold">On Hold</option>
              <option value="confirmed">Confirmed</option>
              <option value="packed">Packed</option>
              <option value="shipped">Shipped</option>
              <option value="out_for_delivery">Out for delivery</option>
              <option value="delivered">Delivered</option>
              <option value="cancelled">Cancelled</option>
            </select>
            <button
              type="button"
              disabled={updating || bulkBookingPathao}
              onClick={() => void handleBulkUpdate()}
              className="h-7 px-2.5 rounded bg-[#081B33] text-white text-xs font-semibold cursor-pointer"
            >
              Apply
            </button>
            <button
              type="button"
              disabled={updating || bulkBookingPathao}
              onClick={() => void handleBulkPathaoBook()}
              className="inline-flex items-center gap-1 h-7 px-2.5 rounded bg-[#FF5500] text-white text-xs font-semibold hover:bg-[#E04800] disabled:opacity-50 cursor-pointer"
            >
              <Truck className="w-3.5 h-3.5" />
              <span>{bulkBookingPathao ? 'Booking...' : 'Pathao Bulk Book'}</span>
            </button>
          </div>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden print:hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase">
                <th className="py-3 px-3 w-8">
                  <input
                    type="checkbox"
                    checked={filtered.length > 0 && selectedIds.length === filtered.length}
                    onChange={(e) => setSelectedIds(e.target.checked ? filtered.map((o) => o.id) : [])}
                    aria-label="Select all orders"
                  />
                </th>
                <th className="py-3 px-3">Order</th>
                <th className="py-3 px-3">Customer</th>
                <th className="py-3 px-3">Payment</th>
                <th className="py-3 px-3">Status / Courier</th>
                <th className="py-3 px-3 text-right">Total</th>
                <th className="py-3 px-3 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {isLoading ? (
                <tr><td colSpan={7} className="py-8 text-center text-slate-500">Loading orders...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={7} className="py-8 text-center text-slate-500">No matching orders found.</td></tr>
              ) : (
                filtered.map((order) => (
                  <tr key={order.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(order.id)}
                        onChange={(e) =>
                          setSelectedIds((prev) =>
                            e.target.checked ? [...prev, order.id] : prev.filter((x) => x !== order.id),
                          )
                        }
                        aria-label={`Select order ${order.orderNumber}`}
                      />
                    </td>
                    <td className="py-3 px-3">
                      <p className="font-mono font-bold text-[#081B33]">{order.orderNumber}</p>
                      <p className="text-[11px] text-slate-500">{formatShortDate(order.createdAt)}</p>
                    </td>
                    <td className="py-3 px-3">
                      <p className="font-medium text-[#081B33]">{order.customerName}</p>
                      <p className="text-[11px] font-mono text-slate-500">{order.phone} · {order.district}</p>
                      {(() => {
                        const risk = phoneRiskMap.get(normalizeBdPhone(order.phone));
                        if (!risk || risk.level === 'new') return null;
                        return (
                          <span
                            title={risk.reasons.join(' · ') || `${risk.deliveredCount} delivered / ${risk.cancelledCount} cancelled`}
                            className={`mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9.5px] font-semibold ${getRiskBadgeClass(risk.level)}`}
                          >
                            {risk.level === 'high' && <AlertTriangle className="w-2.5 h-2.5" />}
                            <span>
                              {risk.label}
                              {risk.totalOrders > 1 ? ` (${risk.deliveredCount}✓/${risk.cancelledCount}✕)` : ''}
                            </span>
                          </span>
                        );
                      })()}
                    </td>
                    <td className="py-3 px-3">
                      <p className="font-semibold uppercase text-[#081B33]">{order.paymentMethod}</p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        {order.trxId ? `Trx: ${order.trxId}` : order.paymentStatus}
                      </p>
                    </td>
                    <td className="py-3 px-3 space-y-1">
                      <span
                        className={`inline-block capitalize font-semibold text-[11px] px-2 py-0.5 rounded-md border ${getStatusBadgeClasses(order.status)}`}
                      >
                        {order.status.replace(/_/g, ' ')}
                      </span>
                      {order.courierProvider && (
                        <p className="text-[10px] text-slate-500">{order.courierProvider} {order.trackingCode ? `(${order.trackingCode})` : ''}</p>
                      )}
                      {order.returnStatus && order.returnStatus !== 'none' && (
                        <p className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                          <RotateCcw className="w-2.5 h-2.5" />
                          <span>Return: {order.returnStatus}</span>
                        </p>
                      )}
                      {order.statusReason && (order.status === 'on_hold' || order.status === 'cancelled') && (
                        <p className="text-[10px] text-slate-500 max-w-[180px] truncate" title={order.statusReason}>
                          {order.statusReason}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-[#081B33]">
                      {formatBDT(order.total)}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {order.status !== 'shipped' &&
                          order.status !== 'out_for_delivery' &&
                          order.status !== 'delivered' &&
                          order.status !== 'cancelled' && (
                            <button
                              type="button"
                              onClick={() => inspectOrder(order, true)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-orange-50 border border-orange-200 text-xs font-semibold text-[#C2410C] hover:bg-orange-100 cursor-pointer whitespace-nowrap"
                            >
                              <Truck className="w-3.5 h-3.5" />
                              <span>Pathao Book</span>
                            </button>
                          )}
                        <button
                          type="button"
                          onClick={() => inspectOrder(order, false)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-[#081B33] hover:bg-slate-100 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Manage</span>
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

      {/* Order Detail, Manual Pathao Booking & Printable Packing Slip Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 print:static print:bg-white print:p-0" role="dialog" aria-modal="true">
          <div className="bg-white rounded-xl border border-slate-200 max-w-2xl w-full max-h-[90vh] overflow-y-auto p-5 space-y-4 print:border-0 print:max-h-none">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">RODROW Packing Slip / Order Review</p>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold font-mono text-[#081B33]">{selectedOrder.orderNumber}</h2>
                  <span
                    className={`capitalize font-semibold text-[10px] px-2 py-0.5 rounded border ${getStatusBadgeClasses(selectedOrder.status)}`}
                  >
                    {selectedOrder.status.replace(/_/g, ' ')}
                  </span>
                </div>
                <p className="text-xs text-slate-500">{formatShortDate(selectedOrder.createdAt)}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 print:hidden">
                {inspectedCustomerEmail && (
                  <Link
                    to={`/admin/emails?tab=templates&template=order_confirmation&to=${encodeURIComponent(inspectedCustomerEmail)}&name=${encodeURIComponent(selectedOrder.customerName)}&order=${encodeURIComponent(selectedOrder.orderNumber)}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-orange-200 bg-orange-50 text-xs font-semibold text-[#C2410C] hover:bg-orange-100"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Email Templates</span>
                  </Link>
                )}
                <button
                  type="button"
                  onClick={printPage}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-[#081B33] hover:bg-slate-50 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
                <button type="button" onClick={() => setSelectedOrder(null)} aria-label="Close order details" className="p-1 text-slate-400 cursor-pointer">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-start justify-between gap-4 text-xs bg-slate-50 p-3.5 rounded-lg border border-slate-200">
              <div className="space-y-1 flex-1 min-w-[200px]">
                <p className="font-semibold text-[#081B33]">
                  {selectedOrder.customerName} · <span className="font-mono">{selectedOrder.phone}</span>
                  {inspectedCustomerEmail ? ` · ${inspectedCustomerEmail}` : ''}
                </p>
                <p className="text-slate-600">
                  {selectedOrder.address}, {selectedOrder.upazila ? `${selectedOrder.upazila}, ` : ''}{selectedOrder.district}
                </p>
                {selectedOrder.trxId && (
                  <p className="text-slate-700 font-mono">
                    {selectedOrder.paymentMethod.toUpperCase()} TrxID: <strong>{selectedOrder.trxId}</strong>
                    {selectedOrder.senderPhone ? ` (Sender: ${selectedOrder.senderPhone})` : ''}
                  </p>
                )}
                {selectedOrder.note && <p className="text-slate-500 italic">Customer note: {selectedOrder.note}</p>}
                {(() => {
                  const risk = phoneRiskMap.get(normalizeBdPhone(selectedOrder.phone));
                  if (!risk) return null;
                  return (
                    <div className={`mt-2 inline-flex flex-wrap items-center gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold print:hidden ${getRiskBadgeClass(risk.level)}`}>
                      {risk.level === 'high' && <AlertTriangle className="w-3.5 h-3.5" />}
                      <span>COD Risk: {risk.label}</span>
                      <span className="font-mono font-normal opacity-90">
                        {risk.totalOrders} total · {risk.deliveredCount} delivered · {risk.cancelledCount} customer-cancelled
                        {risk.returnCount > 0 ? ` · ${risk.returnCount} returned` : ''}
                        {risk.adminCancelledCount > 0 ? ` · ${risk.adminCancelledCount} admin-cancelled (ignored)` : ''}
                        {risk.successRatePct !== null ? ` (${risk.successRatePct}% success)` : ''}
                      </span>
                      {risk.duplicateActiveOrders >= 2 && (
                        <span className="underline">· {risk.duplicateActiveOrders} open orders</span>
                      )}
                    </div>
                  );
                })()}
              </div>
              <OrderQrCode
                value={`https://rodrowstore.vercel.app/track?order=${encodeURIComponent(selectedOrder.orderNumber)}`}
                size={76}
                label={`Track ${selectedOrder.orderNumber}`}
              />
            </div>

            {selectedOrder.returnStatus && selectedOrder.returnStatus !== 'none' && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs print:hidden">
                <div className="space-y-0.5">
                  <p className="font-bold text-amber-900 flex items-center gap-1.5">
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Return / Exchange Request ({selectedOrder.returnStatus})</span>
                  </p>
                  {selectedOrder.returnReason && (
                    <p className="text-amber-800">Reason: {selectedOrder.returnReason}</p>
                  )}
                </div>
                {selectedOrder.returnStatus === 'requested' && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={updating}
                      onClick={() => void handleReturnDecision(selectedOrder, 'approved')}
                      className="h-8 px-3 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
                    >
                      Approve Return
                    </button>
                    <button
                      type="button"
                      disabled={updating}
                      onClick={() => void handleReturnDecision(selectedOrder, 'rejected')}
                      className="h-8 px-3 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-700 cursor-pointer disabled:opacity-50"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-2 text-xs border-b border-slate-200 pb-3">
              {selectedOrder.items.map((item, i) => (
                <div key={i} className="flex justify-between">
                  <span>{item.name} × {item.quantity} {item.variant ? `(${item.variant})` : ''}</span>
                  <span className="font-mono tabular-nums font-semibold">{formatBDT(item.lineTotal)}</span>
                </div>
              ))}
              <div className="flex justify-between text-slate-500 pt-1">
                <span>Delivery</span>
                <span className="font-mono tabular-nums">{formatBDT(selectedOrder.deliveryCharge)}</span>
              </div>
              {typeof selectedOrder.codFee === 'number' && selectedOrder.codFee > 0 && (
                <div className="flex justify-between text-slate-500">
                  <span>Cash on Delivery Fee</span>
                  <span className="font-mono tabular-nums">+{formatBDT(selectedOrder.codFee)}</span>
                </div>
              )}
              {selectedOrder.discount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount ({selectedOrder.couponCode})</span>
                  <span className="font-mono tabular-nums">-{formatBDT(selectedOrder.discount)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-bold text-[#081B33] pt-1 border-t border-slate-100">
                <span>Total</span>
                <span className="font-mono tabular-nums text-[#FF5500]">{formatBDT(selectedOrder.total)}</span>
              </div>
            </div>

            {/* Quick Resend Order Emails */}
            {inspectedCustomerEmail && (
              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-[11px] print:hidden">
                <span className="font-semibold text-[#081B33]">Quick Brevo Resend ({inspectedCustomerEmail}):</span>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={sendingQuickEmail}
                    onClick={() => void handleResendOrderEmail(selectedOrder, 'order_confirmation')}
                    className="px-2.5 py-1 rounded-md border border-slate-300 bg-white font-semibold text-[#081B33] hover:border-[#FF5500] hover:text-[#FF5500] disabled:opacity-50 cursor-pointer"
                  >
                    Confirmation
                  </button>
                  <button
                    type="button"
                    disabled={sendingQuickEmail}
                    onClick={() => void handleResendOrderEmail(selectedOrder, 'order_in_transit')}
                    className="px-2.5 py-1 rounded-md border border-slate-300 bg-white font-semibold text-[#081B33] hover:border-[#FF5500] hover:text-[#FF5500] disabled:opacity-50 cursor-pointer"
                  >
                    Shipped + Track
                  </button>
                  <button
                    type="button"
                    disabled={sendingQuickEmail}
                    onClick={() => void handleResendOrderEmail(selectedOrder, 'order_delivered')}
                    className="px-2.5 py-1 rounded-md border border-slate-300 bg-white font-semibold text-[#081B33] hover:border-[#FF5500] hover:text-[#FF5500] disabled:opacity-50 cursor-pointer"
                  >
                    Delivered
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 print:hidden">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">Order Status</label>
                <select
                  disabled={updating}
                  value={selectedOrder.status}
                  onChange={(e) =>
                    void handleUpdateOrder(
                      selectedOrder,
                      e.target.value as OrderStatus,
                      selectedOrder.paymentStatus,
                    )
                  }
                  className="w-full px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
                >
                  <option value="pending">Pending</option>
                  <option value="on_hold">On Hold</option>
                  <option value="confirmed">Confirmed</option>
                  <option value="packed">Packed</option>
                  <option value="shipped">Shipped</option>
                  <option value="out_for_delivery">Out for delivery</option>
                  <option value="delivered">Delivered</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">Payment / Refund Status</label>
                <select
                  disabled={updating}
                  value={selectedOrder.paymentStatus}
                  onChange={(e) =>
                    void handleUpdateOrder(
                      selectedOrder,
                      selectedOrder.status,
                      e.target.value as PaymentStatus,
                    )
                  }
                  className="w-full px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
                >
                  <option value="pending">Pending Verification</option>
                  <option value="verified">Verified</option>
                  <option value="cod_due">COD Due</option>
                  <option value="failed">Failed / Invalid TrxID</option>
                  <option value="refunded">Refunded</option>
                </select>
              </div>
            </div>

            {/* Hold / Cancel Notification Controls */}
            <div className="bg-amber-50/60 border border-amber-200 rounded-xl p-3.5 space-y-2.5 print:hidden">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#081B33]">Hold / Cancellation Reason &amp; Email Alert</p>
                <span className="text-[11px] text-slate-500">Saved on order &amp; emailed via Brevo</span>
              </div>
              <input
                type="text"
                value={reasonInput}
                onChange={(e) => setReasonInput(e.target.value)}
                maxLength={300}
                placeholder="e.g. bKash TrxID unverified, please confirm / Out of stock / Customer requested"
                className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#FF5500]"
              />
              <label className="flex items-start gap-2 rounded-lg bg-white border border-amber-200 px-3 py-2 text-[11px] text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={cancelAsAdmin}
                  onChange={(e) => setCancelAsAdmin(e.target.checked)}
                  className="mt-0.5 accent-[#FF5500]"
                />
                <span>
                  <strong className="text-[#081B33]">Cancelled by Admin (do NOT affect customer risk score)</strong>
                  <span className="block text-slate-500">
                    Check this when you cancel on your own (stock out, test order, etc.). Leave unchecked if the customer cancelled or asked to cancel.
                  </span>
                </span>
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={updating}
                  onClick={() =>
                    void handleUpdateOrder(
                      selectedOrder,
                      'on_hold',
                      selectedOrder.paymentStatus,
                      undefined,
                      undefined,
                      reasonInput,
                    )
                  }
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 disabled:opacity-60 cursor-pointer"
                >
                  <PauseCircle className="w-3.5 h-3.5" />
                  <span>Put On Hold &amp; Email</span>
                </button>
                <button
                  type="button"
                  disabled={updating}
                  onClick={() =>
                    void handleUpdateOrder(
                      selectedOrder,
                      'cancelled',
                      selectedOrder.paymentStatus === 'verified' ? 'refunded' : selectedOrder.paymentStatus,
                      undefined,
                      undefined,
                      reasonInput,
                      cancelAsAdmin ? 'admin' : 'customer',
                    )
                  }
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-60 cursor-pointer"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>{cancelAsAdmin ? 'Cancel (Admin) & Email' : 'Cancel Order & Email'}</span>
                </button>
                {selectedOrder.status === 'cancelled' && (
                  <button
                    type="button"
                    disabled={updating}
                    onClick={async () => {
                      const nextFault = selectedOrder.cancelFault === 'admin' ? 'customer' : 'admin';
                      setUpdating(true);
                      try {
                        await updateDoc(doc(db, 'orders', selectedOrder.id), {
                          cancelFault: nextFault,
                          updatedAt: serverTimestamp(),
                        });
                        setCancelAsAdmin(nextFault === 'admin');
                        setSelectedOrder((prev) =>
                          prev && prev.id === selectedOrder.id ? { ...prev, cancelFault: nextFault } : prev,
                        );
                        await queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
                        pushToast(
                          nextFault === 'admin'
                            ? 'Marked as Admin Cancel — removed from customer risk score!'
                            : 'Marked as Customer Fault — counted in customer risk score.',
                          'success',
                        );
                      } catch {
                        pushToast('Could not update cancel attribution.', 'error');
                      } finally {
                        setUpdating(false);
                      }
                    }}
                    className="h-8 px-3 rounded-lg border border-slate-300 bg-white text-[11px] font-semibold text-[#081B33] hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                  >
                    {selectedOrder.cancelFault === 'admin'
                      ? 'Currently Exempt (Switch to Customer Fault)'
                      : 'Exempt Past Cancel from Risk Score'}
                  </button>
                )}
              </div>
            </div>

            {/* Courier Assignment + Manual Pathao API Parcel Booking */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3 print:hidden">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#081B33]">
                  <Truck className="w-3.5 h-3.5 text-[#FF5500]" />
                  <span>Courier Dispatch (Manual After Admin Review)</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPathaoBooker((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FF5500] text-white text-[11px] font-semibold hover:bg-[#E04800] cursor-pointer"
                >
                  <PackageCheck className="w-3.5 h-3.5" />
                  <span>{showPathaoBooker ? 'Close Pathao API Form' : 'Book via Pathao API'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={courierInput}
                  onChange={(e) => setCourierInput(e.target.value as CourierProvider)}
                  className="h-8 px-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Pathao">Pathao</option>
                  <option value="Steadfast">Steadfast</option>
                  <option value="RedX">RedX</option>
                  <option value="Own Rider">Own Rider</option>
                </select>
                <input
                  type="text"
                  value={trackingInput}
                  onChange={(e) => setTrackingInput(e.target.value)}
                  placeholder="Consignment ID"
                  className="h-8 px-2.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                />
                <button
                  type="button"
                  disabled={updating}
                  onClick={() => {
                    const shouldPromoteToShipped =
                      selectedOrder.status === 'pending' ||
                      selectedOrder.status === 'on_hold' ||
                      selectedOrder.status === 'confirmed' ||
                      selectedOrder.status === 'packed';
                    void handleUpdateOrder(
                      selectedOrder,
                      shouldPromoteToShipped ? 'shipped' : selectedOrder.status,
                      selectedOrder.paymentStatus,
                      courierInput,
                      trackingInput,
                    );
                  }}
                  className="h-8 px-3 rounded-lg bg-[#081B33] text-white text-xs font-semibold cursor-pointer"
                >
                  Assign &amp; Notify
                </button>
              </div>

              {/* Live Pathao Tracking Status Check + Store Sync if already booked */}
              {selectedOrder.courierProvider === 'Pathao' && selectedOrder.trackingCode ? (
                <div className="pt-2 border-t border-slate-200 space-y-2 text-[11px]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-slate-600">
                      Pathao Consignment:{' '}
                      <span className="font-mono font-bold text-[#081B33]">{selectedOrder.trackingCode}</span>
                      {pathaoLiveInfo?.ok && (
                        <span className="ml-2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-800 font-semibold">
                          Live: {pathaoLiveInfo.orderStatus || pathaoLiveInfo.orderStatusSlug || 'Active'}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={checkingPathaoInfo}
                        onClick={() => void handleCheckPathaoStatus(selectedOrder.trackingCode || '')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 bg-white text-[#081B33] font-semibold hover:bg-slate-100 disabled:opacity-60 cursor-pointer"
                      >
                        <RefreshCw className={`w-3 h-3 ${checkingPathaoInfo ? 'animate-spin' : ''}`} />
                        <span>{checkingPathaoInfo ? 'Checking...' : 'Refresh Pathao Status'}</span>
                      </button>
                      <a
                        href={getPathaoPublicTrackingUrl(selectedOrder.trackingCode)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#FF5500]/40 bg-white text-[#FF5500] font-semibold hover:bg-orange-50"
                      >
                        <span>Track via Pathao</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>

                  {pathaoLiveInfo?.ok && pathaoLiveInfo.mapped && (
                    <div className="p-2.5 rounded-lg bg-white border border-sky-200 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-[#081B33]">{pathaoLiveInfo.mapped.label}</p>
                        <p className="text-[10.5px] text-slate-600">{pathaoLiveInfo.mapped.subtitle}</p>
                      </div>
                      {pathaoLiveInfo.mapped.mappedOrderStatus !== selectedOrder.status && (
                        <button
                          type="button"
                          disabled={updating}
                          onClick={() => {
                            const nextOrdStatus = pathaoLiveInfo.mapped!.mappedOrderStatus;
                            const nextPayStatus =
                              nextOrdStatus === 'delivered' && selectedOrder.paymentMethod === 'cod'
                                ? 'verified'
                                : selectedOrder.paymentStatus;
                            void handleUpdateOrder(
                              selectedOrder,
                              nextOrdStatus,
                              nextPayStatus,
                              'Pathao',
                              selectedOrder.trackingCode,
                              pathaoLiveInfo.mapped!.alertKind
                                ? `${pathaoLiveInfo.mapped!.label}: ${pathaoLiveInfo.mapped!.subtitle}`
                                : undefined,
                            );
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#081B33] text-white font-semibold hover:bg-[#102A4C] disabled:opacity-50 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>
                            Sync Store to &ldquo;{pathaoLiveInfo.mapped.mappedOrderStatus.replace(/_/g, ' ')}&rdquo; &amp; Email
                          </span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-[11px] text-slate-600 bg-white border border-slate-200 rounded-lg px-2.5 py-2">
                  <strong>Workflow after Packed:</strong> Mark order as <strong>Packed</strong>, then click{' '}
                  <strong>Book via Pathao API</strong> above. Once booked, Pathao&apos;s server statuses (
                  <span className="font-mono text-[10.5px]">
                    Pickup Requested → Picked → Sorting Hub → In Transit → Last Mile Hub → Out for Delivery → Delivered
                  </span>
                  ) sync directly onto the customer&apos;s Track Order timeline.
                </p>
              )}

              {/* Expandable Manual Pathao API Booking Form */}
              {showPathaoBooker && (
                <div className="mt-2 p-3.5 rounded-xl bg-white border border-orange-200 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                    <div>
                      <p className="text-xs font-bold text-[#081B33]">
                        Pathao Parcel Booking ({pathaoStatus?.mode === 'sandbox' ? 'Sandbox' : 'Production'})
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Verify customer details &amp; COD collect amount below before confirming dispatch.
                      </p>
                    </div>
                    {selectedOrder.paymentMethod !== 'cod' && selectedOrder.paymentStatus !== 'verified' && (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-50 border border-amber-200 text-[10.5px] font-semibold text-amber-800">
                        <AlertTriangle className="w-3 h-3" />
                        <span>TrxID unverified — check payment first!</span>
                      </span>
                    )}
                  </div>

                  {pathaoLoadingMeta ? (
                    <p className="text-xs text-slate-500 py-2">Loading Pathao stores &amp; delivery zones...</p>
                  ) : (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <label className="block text-[11px] font-medium text-slate-700">Pickup Store *</label>
                          <select
                            value={pathaoStoreId || ''}
                            onChange={(e) => setPathaoStoreId(Number(e.target.value))}
                            className="w-full h-8 px-2 text-xs border border-slate-300 rounded-lg bg-white"
                          >
                            {pathaoStores.length === 0 ? (
                              <option value={pathaoStatus?.defaultStoreId || 0}>
                                {pathaoStatus?.defaultStoreId
                                  ? `Env Store #${pathaoStatus.defaultStoreId}`
                                  : 'No pickup store loaded'}
                              </option>
                            ) : (
                              pathaoStores.map((st) => (
                                <option key={st.store_id} value={st.store_id}>
                                  {st.store_name} (#{st.store_id})
                                </option>
                              ))
                            )}
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label className="block text-[11px] font-medium text-slate-700">
                            Cash to Collect (COD ৳) *
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={pathaoAmountToCollect}
                            onChange={(e) => setPathaoAmountToCollect(Math.max(0, Number(e.target.value) || 0))}
                            className="w-full h-8 px-2.5 text-xs font-mono border border-slate-300 rounded-lg"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="block text-[11px] font-medium text-slate-700">Recipient Name *</label>
                          <input
                            type="text"
                            value={pathaoRecipientName}
                            onChange={(e) => setPathaoRecipientName(e.target.value)}
                            className="w-full h-8 px-2.5 text-xs border border-slate-300 rounded-lg"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="block text-[11px] font-medium text-slate-700">Recipient Phone (01...) *</label>
                          <input
                            type="tel"
                            value={pathaoRecipientPhone}
                            onChange={(e) => setPathaoRecipientPhone(e.target.value)}
                            className="w-full h-8 px-2.5 text-xs font-mono border border-slate-300 rounded-lg"
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label className="block text-[11px] font-medium text-slate-700">
                          Full Delivery Address (min 10 chars) *
                        </label>
                        <input
                          type="text"
                          value={pathaoRecipientAddress}
                          onChange={(e) => setPathaoRecipientAddress(e.target.value)}
                          className="w-full h-8 px-2.5 text-xs border border-slate-300 rounded-lg"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] font-semibold text-[#081B33]">
                          Pathao Delivery Location (City → Zone → Area)
                        </span>
                        {selectedOrder.pathaoCityId ? (
                          <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[10.5px] font-semibold text-emerald-800">
                            Customer selected at Checkout
                          </span>
                        ) : (
                          <span className="text-[10.5px] text-slate-500">Matched from district</span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div className="space-y-1">
                          <label className="block text-[11px] font-medium text-slate-700">Pathao City</label>
                          <select
                            value={pathaoCityId || ''}
                            onChange={(e) => {
                              setPathaoCityId(Number(e.target.value) || 0);
                              setPathaoZoneId(0);
                              setPathaoAreaId(0);
                            }}
                            className="w-full h-8 px-2 text-xs border border-slate-300 rounded-lg bg-white"
                          >
                            <option value="">Auto-detect from address</option>
                            {pathaoCities.map((c) => (
                              <option key={c.city_id} value={c.city_id}>
                                {c.city_name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label className="block text-[11px] font-medium text-slate-700">Pathao Zone</label>
                          <select
                            value={pathaoZoneId || ''}
                            disabled={!pathaoCityId || pathaoZones.length === 0}
                            onChange={(e) => {
                              setPathaoZoneId(Number(e.target.value) || 0);
                              setPathaoAreaId(0);
                            }}
                            className="w-full h-8 px-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-50"
                          >
                            <option value="">Auto / Optional</option>
                            {pathaoZones.map((z) => (
                              <option key={z.zone_id} value={z.zone_id}>
                                {z.zone_name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label className="block text-[11px] font-medium text-slate-700">Pathao Area</label>
                          <select
                            value={pathaoAreaId || ''}
                            disabled={!pathaoZoneId || pathaoAreas.length === 0}
                            onChange={(e) => setPathaoAreaId(Number(e.target.value) || 0)}
                            className="w-full h-8 px-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-50"
                          >
                            <option value="">Auto / Optional</option>
                            {pathaoAreas.map((a) => (
                              <option key={a.area_id} value={a.area_id}>
                                {a.area_name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div className="space-y-1">
                          <label className="block text-[11px] font-medium text-slate-700">Weight (kg)</label>
                          <input
                            type="number"
                            step="0.1"
                            min="0.5"
                            max="10"
                            value={pathaoWeight}
                            onChange={(e) => setPathaoWeight(e.target.value)}
                            className="w-full h-8 px-2.5 text-xs font-mono border border-slate-300 rounded-lg"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="block text-[11px] font-medium text-slate-700">Service Type</label>
                          <select
                            value={pathaoDeliveryType}
                            onChange={(e) => setPathaoDeliveryType(Number(e.target.value) === 12 ? 12 : 48)}
                            className="w-full h-8 px-2 text-xs border border-slate-300 rounded-lg bg-white"
                          >
                            <option value={48}>Normal Delivery (48h)</option>
                            <option value={12}>On-Demand / Same-Day</option>
                          </select>
                        </div>
                        <div className="space-y-1">
                          <label className="block text-[11px] font-medium text-slate-700">Special Instruction</label>
                          <input
                            type="text"
                            value={pathaoInstruction}
                            onChange={(e) => setPathaoInstruction(e.target.value)}
                            placeholder="Call before delivery"
                            className="w-full h-8 px-2.5 text-xs border border-slate-300 rounded-lg"
                          />
                        </div>
                      </div>

                      {/* Live Pathao Courier Fee Estimate */}
                      <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-[#081B33]">Pathao Courier Fee Estimate:</span>
                        {calculatingPathaoPrice ? (
                          <span className="text-slate-500">Calculating via Pathao API...</span>
                        ) : pathaoPriceEstimate?.ok ? (
                          <span className="font-mono font-bold text-emerald-700">
                            ৳{Math.round(pathaoPriceEstimate.finalPrice ?? pathaoPriceEstimate.price ?? 0)}
                            {pathaoPriceEstimate.codPercentage ? ` (+${pathaoPriceEstimate.codPercentage}% COD)` : ''}
                          </span>
                        ) : (
                          <span className="text-slate-500">
                            {pathaoPriceEstimate?.error || 'Select Pickup Store, City & Zone to preview fee'}
                          </span>
                        )}
                      </div>
                    </>
                  )}

                  {pathaoError && (
                    <div role="alert" className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-800">
                      {pathaoError}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <p className="text-[11px] text-slate-500 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Updates order to Shipped &amp; emails Tracking ID via Brevo</span>
                    </p>
                    <button
                      type="button"
                      disabled={bookingPathao || pathaoLoadingMeta || !pathaoStatus?.configured}
                      onClick={() => void handleBookPathaoParcel()}
                      className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-[#FF5500] text-white text-xs font-semibold hover:bg-[#E04800] disabled:opacity-50 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{bookingPathao ? 'Booking on Pathao...' : 'Confirm & Book Pathao Parcel'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
