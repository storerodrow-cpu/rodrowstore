import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Mail,
  Monitor,
  Package,
  RefreshCw,
  Search,
  Send,
  Settings as SettingsIcon,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { useAuth } from '../hooks/useAuth';
import { useStoreSettings } from '../hooks/useSettings';
import { recordAuditLog } from '../hooks/useStoreExtras';
import {
  buildCustomManualEmailPayload,
  buildOrderCancelledEmailPayload,
  buildOrderConfirmationEmailPayload,
  buildOrderDeliveredEmailPayload,
  buildOrderInTransitEmailPayload,
  buildOrderOnHoldEmailPayload,
  getEmailTemplateCatalog,
  isDeliverableCustomerEmail,
  renderBrevoEmailContent,
  type EmailTemplateMeta,
  type TransactionalEmailPayload,
  type TransactionalEmailType,
} from '../lib/email';
import {
  fetchServerEmailStatus,
  sendAdminEmailViaServer,
  verifyServerEmailConnection,
  type BrevoVerifyResult,
  type ServerEmailStatus,
} from '../lib/emailClient';
import { normalizeBrevoSenderEmail } from '../lib/env';
import { formatBDT } from '../lib/format';
import { db } from '../lib/firebase';
import { isSafeEmbeddedHref } from '../lib/sanitizeHtml';
import { useToastStore } from '../store/toastStore';
import type { Order, UserProfile } from '../types/store';

type EmailHubTab = 'templates' | 'compose';
type PreviewWidth = 'desktop' | 'mobile';
type TemplateCategoryFilter = 'All' | EmailTemplateMeta['category'];

const MANUAL_PRESETS = [
  {
    id: 'hold',
    label: 'On Hold Follow-up',
    badge: 'ON HOLD',
    subject: 'Quick check needed on your order',
    headline: 'A quick pause before we ship',
    message:
      'We paused your order briefly while we verify payment or delivery details.\n\nReply here or drop your TrxID and active phone number on WhatsApp so we can dispatch your parcel right away.',
  },
  {
    id: 'cancel',
    label: 'Cancelled Notice',
    badge: 'CANCELLED',
    subject: 'Update on your cancelled order',
    headline: 'Your order has been closed',
    message:
      'As requested or due to item availability, your order has been cancelled.\n\nIf you already paid via bKash, Nagad, Rocket, or Upay, our team will verify and return any eligible amount within 24–48 hours.',
  },
  {
    id: 'payment',
    label: 'TrxID Verification',
    badge: 'PAYMENT CHECK',
    subject: 'Please confirm your TrxID',
    headline: 'Send Money reference check',
    message:
      'We could not match the Transaction ID (TrxID) attached to your order yet.\n\nReply with the exact TrxID and sender wallet number so we can confirm payment and ship immediately.',
  },
  {
    id: 'general',
    label: 'Customer Note',
    badge: 'NOTE',
    subject: 'A quick note about your order',
    headline: 'Checking in on your order',
    message:
      'We wanted to share a quick update regarding your recent order.\n\nReply anytime if you have questions or need to adjust your delivery details.',
  },
] as const;

export default function AdminEmails() {
  const { user, isAdmin } = useAuth();
  const { data: settings } = useStoreSettings();
  const pushToast = useToastStore((s) => s.push);
  const [searchParams] = useSearchParams();

  const [serverStatus, setServerStatus] = useState<ServerEmailStatus | null>(null);
  const [liveCheck, setLiveCheck] = useState<BrevoVerifyResult | null>(null);
  const [checkingLive, setCheckingLive] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchServerEmailStatus(true).then((st) => {
      if (active) setServerStatus(st);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleRunLiveCheck = async () => {
    setCheckingLive(true);
    try {
      const result = await verifyServerEmailConnection(
        normalizeBrevoSenderEmail(settings?.brevoSenderEmail || '') || undefined,
      );
      setLiveCheck(result);
    } finally {
      setCheckingLive(false);
    }
  };

  const effectiveSenderEmail = normalizeBrevoSenderEmail(settings?.brevoSenderEmail || '');
  const effectiveSenderName = (settings?.brevoSenderName || serverStatus?.senderName || 'RODROW').trim() || 'RODROW';
  const brevoKeyInvalid = serverStatus?.keyFormat === 'smtp_key' || serverStatus?.keyFormat === 'masked';
  const hasServerApiKey = Boolean(serverStatus?.apiReachable && serverStatus?.hasApiKey);
  const hasSenderEmail = Boolean(serverStatus?.senderConfigured || effectiveSenderEmail);
  const brevoReady = Boolean(hasServerApiKey && !brevoKeyInvalid && hasSenderEmail);
  const displaySenderLabel = effectiveSenderEmail || serverStatus?.senderEmailMasked || 'server default';

  const { data: customers = [] } = useQuery<UserProfile[]>({
    queryKey: ['admin-email-customers', isAdmin],
    enabled: isAdmin,
    queryFn: async () => {
      const snap = await getDocs(query(collection(db, 'users'), limit(120)));
      return snap.docs
        .map((d) => d.data() as UserProfile)
        .filter((u) => isDeliverableCustomerEmail(u.email));
    },
  });

  const { data: recentOrders = [] } = useQuery<Order[]>({
    queryKey: ['admin-email-recent-orders', isAdmin],
    enabled: isAdmin,
    queryFn: async () => {
      const snap = await getDocs(query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(40)));
      return snap.docs.map((d) => ({ ...(d.data() as Order), id: d.id }));
    },
  });

  const templateCatalog = useMemo(() => getEmailTemplateCatalog(), []);

  const initialTabParam = searchParams.get('tab');
  const initialTemplateParam = searchParams.get('template') as TransactionalEmailType | null;
  const validInitialTemplate =
    initialTemplateParam && templateCatalog.some((t) => t.type === initialTemplateParam)
      ? initialTemplateParam
      : 'order_confirmation';

  const [tab, setTab] = useState<EmailHubTab>(() =>
    initialTabParam === 'compose' ? 'compose' : 'templates',
  );
  const [previewWidth, setPreviewWidth] = useState<PreviewWidth>('desktop');

  const emailBranding = useMemo(
    () => ({
      siteUrl: typeof window !== 'undefined' ? window.location.origin : 'https://rodrowstore.vercel.app',
      cdnBase: settings?.cloudflareCdnBase || undefined,
      supportPhone: settings?.supportPhone,
      supportEmail: settings?.supportEmail,
      supportAddress: settings?.supportAddress,
    }),
    [settings?.cloudflareCdnBase, settings?.supportPhone, settings?.supportEmail, settings?.supportAddress],
  );

  // Manual Email Composer State
  const [toEmail, setToEmail] = useState(() => searchParams.get('to') || '');
  const [toName, setToName] = useState(() => searchParams.get('name') || '');
  const [orderNumber, setOrderNumber] = useState(() => searchParams.get('order') || '');
  const [subject, setSubject] = useState('A quick note about your order');
  const [badgeText, setBadgeText] = useState('NOTE');
  const [headline, setHeadline] = useState('Checking in on your order');
  const [message, setMessage] = useState(
    'We wanted to share a quick update regarding your recent order.\n\nReply anytime if you need help with sizing, timing, or delivery details.',
  );
  const [ctaLabel, setCtaLabel] = useState('Track Order');
  const [ctaUrl, setCtaUrl] = useState('');
  const [sendingManual, setSendingManual] = useState(false);
  const [manualFeedback, setManualFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  // All 13 Templates Explorer & Sender State
  const [categoryFilter, setCategoryFilter] = useState<TemplateCategoryFilter>('All');
  const [templateSearch, setTemplateSearch] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<TransactionalEmailType>(validInitialTemplate);
  const [selectedOrderNumber, setSelectedOrderNumber] = useState(() => searchParams.get('order') || '');
  const [testRecipient, setTestRecipient] = useState(() => searchParams.get('to') || '');
  const [testRecipientName, setTestRecipientName] = useState(() => searchParams.get('name') || 'RODROW Shopper');
  const [testOrderNum, setTestOrderNum] = useState(() => searchParams.get('order') || 'RDR-104281');
  const [testReasonNote, setTestReasonNote] = useState(
    'Please verify your bKash TrxID or alternative contact number so we can dispatch immediately.',
  );
  const [testCourier, setTestCourier] = useState('Pathao');
  const [testTrackingCode, setTestTrackingCode] = useState('PT-998812');
  const [sendingTemplateTest, setSendingTemplateTest] = useState(false);
  const [templateFeedback, setTemplateFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    const qTab = searchParams.get('tab');
    const qTpl = searchParams.get('template') as TransactionalEmailType | null;
    const qTo = searchParams.get('to');
    const qName = searchParams.get('name');
    const qOrder = searchParams.get('order');

    if (qTab === 'compose' || qTab === 'templates') setTab(qTab);
    if (qTpl && templateCatalog.some((t) => t.type === qTpl)) {
      setSelectedTemplate(qTpl);
    }
    if (qTo) {
      setToEmail(qTo);
      setTestRecipient(qTo);
    }
    if (qName) {
      setToName(qName);
      setTestRecipientName(qName);
    }
    if (qOrder) {
      setOrderNumber(qOrder);
      setTestOrderNum(qOrder);
      setSelectedOrderNumber(qOrder);
    }
  }, [searchParams, templateCatalog]);

  useEffect(() => {
    if (!testRecipient && user?.email) {
      setTestRecipient(user.email);
    }
  }, [user?.email, testRecipient]);

  const linkedOrder = useMemo(
    () => recentOrders.find((o) => o.orderNumber === selectedOrderNumber) || null,
    [recentOrders, selectedOrderNumber],
  );

  // Sync recipient / courier details when picking a real order from the dropdown
  const handleSelectRealOrder = (ordNum: string) => {
    setSelectedOrderNumber(ordNum);
    setTemplateFeedback(null);
    const ord = recentOrders.find((o) => o.orderNumber === ordNum);
    if (!ord) return;
    setTestOrderNum(ord.orderNumber);
    setTestRecipientName(ord.customerName || 'Valued Customer');
    if (ord.courierProvider) setTestCourier(ord.courierProvider);
    if (ord.trackingCode) setTestTrackingCode(ord.trackingCode);
    if (ord.statusReason) setTestReasonNote(ord.statusReason);
    const buyer = customers.find((c) => c.uid === ord.uid);
    if (buyer?.email && isDeliverableCustomerEmail(buyer.email)) {
      setTestRecipient(buyer.email);
    }
  };

  const categoryCounts = useMemo(() => {
    const counts: Record<TemplateCategoryFilter, number> = {
      All: templateCatalog.length,
      Orders: 0,
      Account: 0,
      Admin: 0,
    };
    for (const t of templateCatalog) {
      counts[t.category] = (counts[t.category] || 0) + 1;
    }
    return counts;
  }, [templateCatalog]);

  const filteredTemplates = useMemo(() => {
    const q = templateSearch.trim().toLowerCase();
    return templateCatalog.filter((t) => {
      if (categoryFilter !== 'All' && t.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        t.label.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      );
    });
  }, [templateCatalog, categoryFilter, templateSearch]);

  const manualPayload = useMemo(
    () =>
      buildCustomManualEmailPayload({
        toEmail: toEmail || 'customer@example.com',
        toName: toName || 'Valued Customer',
        subject,
        badgeText,
        headline,
        message,
        orderNumber,
        ctaLabel: ctaUrl.trim() && isSafeEmbeddedHref(ctaUrl) ? ctaLabel : undefined,
        ctaUrl: ctaUrl.trim() && isSafeEmbeddedHref(ctaUrl) ? ctaUrl.trim() : undefined,
      }),
    [toEmail, toName, subject, badgeText, headline, message, orderNumber, ctaLabel, ctaUrl],
  );

  const manualPreview = useMemo(
    () => renderBrevoEmailContent(manualPayload, effectiveSenderName, emailBranding),
    [manualPayload, effectiveSenderName, emailBranding],
  );

  const activeTemplateMeta = useMemo(
    () => templateCatalog.find((t) => t.type === selectedTemplate) || templateCatalog[0],
    [templateCatalog, selectedTemplate],
  );

  const activeTemplatePayload = useMemo((): TransactionalEmailPayload => {
    const recipientEmail = testRecipient.trim() || user?.email || 'preview@rodrow.com';
    const recipientName = testRecipientName.trim() || linkedOrder?.customerName || 'Tanvir Ahmed';

    if (linkedOrder) {
      if (activeTemplateMeta.type === 'order_confirmation') {
        return buildOrderConfirmationEmailPayload({
          toEmail: recipientEmail,
          toName: recipientName,
          orderNumber: linkedOrder.orderNumber,
          paymentMethod: linkedOrder.paymentMethod,
          trxId: linkedOrder.trxId,
          subtotal: linkedOrder.subtotal,
          deliveryCharge: linkedOrder.deliveryCharge,
          codFee: linkedOrder.codFee ?? 0,
          discount: linkedOrder.discount,
          couponCode: linkedOrder.couponCode,
          total: linkedOrder.total,
          district: linkedOrder.district,
          address: linkedOrder.address,
          phone: linkedOrder.phone,
          items: linkedOrder.items,
        });
      }
      if (activeTemplateMeta.type === 'order_in_transit') {
        return buildOrderInTransitEmailPayload({
          toEmail: recipientEmail,
          toName: recipientName,
          orderNumber: linkedOrder.orderNumber,
          statusLabel: linkedOrder.status === 'out_for_delivery' ? 'Out for Delivery' : 'Shipped',
          courierProvider: testCourier || linkedOrder.courierProvider || 'Pathao',
          trackingCode: testTrackingCode.trim() || linkedOrder.trackingCode || undefined,
          district: linkedOrder.district,
          address: linkedOrder.address,
          subtotal: linkedOrder.subtotal,
          deliveryCharge: linkedOrder.deliveryCharge,
          codFee: linkedOrder.codFee,
          discount: linkedOrder.discount,
          couponCode: linkedOrder.couponCode,
          total: linkedOrder.total,
          paymentMethod: linkedOrder.paymentMethod,
          items: linkedOrder.items,
        });
      }
      if (activeTemplateMeta.type === 'order_delivered') {
        return buildOrderDeliveredEmailPayload({
          toEmail: recipientEmail,
          toName: recipientName,
          orderNumber: linkedOrder.orderNumber,
          district: linkedOrder.district,
          subtotal: linkedOrder.subtotal,
          deliveryCharge: linkedOrder.deliveryCharge,
          codFee: linkedOrder.codFee,
          discount: linkedOrder.discount,
          couponCode: linkedOrder.couponCode,
          total: linkedOrder.total,
          paymentMethod: linkedOrder.paymentMethod,
          items: linkedOrder.items,
        });
      }
      if (activeTemplateMeta.type === 'order_on_hold') {
        return buildOrderOnHoldEmailPayload({
          toEmail: recipientEmail,
          toName: recipientName,
          orderNumber: linkedOrder.orderNumber,
          holdReason:
            testReasonNote.trim() ||
            linkedOrder.statusReason ||
            'Please confirm your TrxID or delivery number so we can dispatch your parcel.',
          total: linkedOrder.total,
          paymentMethod: linkedOrder.paymentMethod,
          supportPhone: settings?.supportPhone,
          supportEmail: settings?.supportEmail,
          items: linkedOrder.items,
        });
      }
      if (activeTemplateMeta.type === 'order_cancelled') {
        return buildOrderCancelledEmailPayload({
          toEmail: recipientEmail,
          toName: recipientName,
          orderNumber: linkedOrder.orderNumber,
          cancelReason:
            testReasonNote.trim() ||
            linkedOrder.statusReason ||
            'Cancelled by store administration or per customer request.',
          total: linkedOrder.total,
          paymentMethod: linkedOrder.paymentMethod,
          paymentStatus: linkedOrder.paymentStatus,
          supportPhone: settings?.supportPhone,
          supportEmail: settings?.supportEmail,
          items: linkedOrder.items,
        });
      }
    }

    return activeTemplateMeta.createSamplePayload({
      toEmail: recipientEmail,
      toName: recipientName,
      orderNumber: testOrderNum.trim() || 'RDR-104281',
      note: testReasonNote.trim(),
      courierProvider: testCourier,
      trackingCode: testTrackingCode.trim(),
      triggeredBy: user?.email || 'Admin Email Center',
    });
  }, [
    activeTemplateMeta,
    linkedOrder,
    testRecipient,
    testRecipientName,
    testOrderNum,
    testReasonNote,
    testCourier,
    testTrackingCode,
    settings?.supportPhone,
    settings?.supportEmail,
    user?.email,
  ]);

  const activeTemplatePreview = useMemo(
    () => renderBrevoEmailContent(activeTemplatePayload, effectiveSenderName, emailBranding),
    [activeTemplatePayload, effectiveSenderName, emailBranding],
  );

  const handleSendManualEmail = async (e: FormEvent) => {
    e.preventDefault();
    setManualFeedback(null);

    if (!isDeliverableCustomerEmail(toEmail)) {
      setManualFeedback({ kind: 'error', text: 'Enter a valid deliverable recipient email address.' });
      return;
    }
    if (!subject.trim() || !message.trim()) {
      setManualFeedback({ kind: 'error', text: 'Subject and message body are both required.' });
      return;
    }
    if (ctaUrl.trim() && !/^https?:\/\//i.test(ctaUrl.trim())) {
      setManualFeedback({ kind: 'error', text: 'Optional button URL must start with https:// or http://' });
      return;
    }
    let latestStatus = serverStatus;
    if (!latestStatus?.apiReachable) {
      latestStatus = await fetchServerEmailStatus(true);
      setServerStatus(latestStatus);
    }
    const latestReady = Boolean(
      latestStatus?.apiReachable &&
        latestStatus?.hasApiKey &&
        latestStatus?.keyFormat !== 'smtp_key' &&
        latestStatus?.keyFormat !== 'masked' &&
        (latestStatus?.senderConfigured || effectiveSenderEmail),
    );
    if (!latestReady) {
      setManualFeedback({
        kind: 'error',
        text: !latestStatus?.apiReachable
          ? latestStatus?.httpStatus && latestStatus.httpStatus >= 500
            ? `Email backend returned HTTP ${latestStatus.httpStatus}${latestStatus.serverError ? `: ${latestStatus.serverError}` : '. Check Vercel Function Logs and redeploy.'}`
            : 'Email backend (/api/email/send) is not reachable on this published site. Deploy with the full-stack Node server (npm run build && npm start), not static files alone.'
          : !latestStatus.hasApiKey
            ? 'BREVO_API_KEY is not set in this published server environment. Add BREVO_API_KEY and BREVO_SENDER_EMAIL in your Publish / hosting environment variables and redeploy.'
            : 'Set BREVO_SENDER_EMAIL on the server or fill in Sender Email Override under Store Settings.',
      });
      return;
    }

    setSendingManual(true);
    try {
      const result = await sendAdminEmailViaServer(
        {
          enabled: true,
          senderEmail: effectiveSenderEmail || undefined,
          senderName: effectiveSenderName,
          ...emailBranding,
        },
        manualPayload,
      );

      if (result.sent) {
        await recordAuditLog({
          actorUid: user?.uid || 'admin',
          actorEmail: user?.email || 'admin',
          action: 'MANUAL_EMAIL_SENT',
          target: toEmail.trim(),
          details: `subject="${subject.trim()}"${orderNumber.trim() ? `, order=${orderNumber.trim()}` : ''}`,
        });
        setManualFeedback({
          kind: 'success',
          text: `Email delivered to ${toEmail.trim()} via Brevo.`,
        });
        pushToast(`Email sent to ${toEmail.trim()}`, 'success');
      } else {
        setManualFeedback({
          kind: 'error',
          text: result.reason || 'Brevo declined the email request.',
        });
      }
    } catch (err) {
      setManualFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to send email.',
      });
    } finally {
      setSendingManual(false);
    }
  };

  const handleSendTemplateTest = async () => {
    setTemplateFeedback(null);
    const recipient = (testRecipient || user?.email || '').trim();
    if (!isDeliverableCustomerEmail(recipient)) {
      setTemplateFeedback({ kind: 'error', text: 'Enter a valid recipient email address.' });
      return;
    }
    let latestStatus = serverStatus;
    if (!latestStatus?.apiReachable) {
      latestStatus = await fetchServerEmailStatus(true);
      setServerStatus(latestStatus);
    }
    const latestReady = Boolean(
      latestStatus?.apiReachable &&
        latestStatus?.hasApiKey &&
        latestStatus?.keyFormat !== 'smtp_key' &&
        latestStatus?.keyFormat !== 'masked' &&
        (latestStatus?.senderConfigured || effectiveSenderEmail),
    );
    if (!latestReady) {
      setTemplateFeedback({
        kind: 'error',
        text: !latestStatus?.apiReachable
          ? latestStatus?.httpStatus && latestStatus.httpStatus >= 500
            ? `Email backend returned HTTP ${latestStatus.httpStatus}${latestStatus.serverError ? `: ${latestStatus.serverError}` : '. Check Vercel Function Logs and redeploy.'}`
            : 'Email backend (/api/email/send) is not reachable on this published site. Deploy as a full-stack Node server (npm run build && npm start).'
          : !latestStatus.hasApiKey
            ? 'BREVO_API_KEY is missing in this published server environment. Add BREVO_API_KEY & BREVO_SENDER_EMAIL in your Publish / hosting environment variables and republish.'
            : 'Set BREVO_SENDER_EMAIL on the server or fill in Sender Email Override under Store Settings.',
      });
      return;
    }

    setSendingTemplateTest(true);
    try {
      const result = await sendAdminEmailViaServer(
        {
          enabled: true,
          senderEmail: effectiveSenderEmail || undefined,
          senderName: effectiveSenderName,
          ...emailBranding,
        },
        activeTemplatePayload,
      );

      if (result.sent) {
        await recordAuditLog({
          actorUid: user?.uid || 'admin',
          actorEmail: user?.email || 'admin',
          action: 'TEMPLATE_EMAIL_SENT',
          target: recipient,
          details: `template=${activeTemplateMeta.type}${linkedOrder ? `, order=${linkedOrder.orderNumber}` : ''}`,
        });
        setTemplateFeedback({
          kind: 'success',
          text: `"${activeTemplateMeta.label}" email sent to ${recipient} via Brevo.`,
        });
        pushToast(`Sent "${activeTemplateMeta.label}" to ${recipient}`, 'success');
      } else {
        setTemplateFeedback({
          kind: 'error',
          text: result.reason || 'Failed to send email via Brevo.',
        });
      }
    } catch (err) {
      setTemplateFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Network error sending email.',
      });
    } finally {
      setSendingTemplateTest(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#081B33]">Emails &amp; Templates</h1>
          <p className="text-xs text-slate-500">
            Browse all {templateCatalog.length} RODROW Brevo templates, load real order data, or compose custom customer notices.
          </p>
        </div>

        <div className="inline-flex rounded-lg bg-slate-200/70 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab('templates')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md cursor-pointer transition-colors ${
              tab === 'templates' ? 'bg-white text-[#081B33] shadow-xs' : 'text-slate-600 hover:text-[#081B33]'
            }`}
          >
            <Eye className="w-3.5 h-3.5 text-[#FF5500]" />
            <span>All Templates ({templateCatalog.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('compose')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md cursor-pointer transition-colors ${
              tab === 'compose' ? 'bg-white text-[#081B33] shadow-xs' : 'text-slate-600 hover:text-[#081B33]'
            }`}
          >
            <Mail className="w-3.5 h-3.5 text-[#FF5500]" />
            <span>Manual Composer</span>
          </button>
        </div>
      </div>

      {/* Server-side Brevo Status Bar */}
      <div className="space-y-2.5">
        <div
          className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
            liveCheck
              ? liveCheck.ok
                ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
              : serverStatus?.live
                ? serverStatus.live.ok
                  ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
                : brevoReady
                  ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          <div className="flex items-start gap-2 min-w-0 flex-1">
            {(liveCheck?.ok ?? serverStatus?.live?.ok ?? brevoReady) ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            )}
            <div className="space-y-0.5 min-w-0">
              <p>
                {!serverStatus ? (
                  'Checking server-side Brevo status...'
                ) : !serverStatus.apiReachable ? (
                  serverStatus.httpStatus && serverStatus.httpStatus >= 500 ? (
                    <>
                      <strong>Server Email API returned HTTP {serverStatus.httpStatus}</strong>
                      {serverStatus.serverError ? `: ${serverStatus.serverError}` : ' — check your Vercel Function Logs or redeploy the latest code.'}
                    </>
                  ) : (
                    <>
                      <strong>Email API unreachable on this published host</strong>
                      {serverStatus.httpStatus ? ` (HTTP ${serverStatus.httpStatus})` : ''}. Your published site is serving static files without the Node backend (<code className="font-mono">server.ts</code>). Redeploy as a full-stack Node server (<code className="font-mono">npm run build &amp;&amp; npm start</code>).
                    </>
                  )
                ) : liveCheck ? (
                  liveCheck.ok ? (
                    <>
                      Live Brevo OK · Sender:{' '}
                      <strong className="font-mono">{effectiveSenderName} &lt;{displaySenderLabel}&gt;</strong>
                      {typeof liveCheck.creditsRemaining === 'number' && ` · Credits: ${liveCheck.creditsRemaining}`}
                    </>
                  ) : (
                    <>
                      <strong>Brevo live check failed ({liveCheck.code}):</strong> {liveCheck.message}
                      {liveCheck.outboundIp ? ` (Server IPv4: ${liveCheck.outboundIp})` : ''}
                    </>
                  )
                ) : serverStatus.live && !serverStatus.live.ok && !(effectiveSenderEmail && serverStatus.live.code === 'missing_sender') ? (
                  <>
                    <strong>Brevo rejected connection ({serverStatus.live.code}):</strong> {serverStatus.live.message}
                    {serverStatus.live.outboundIp ? ` (Server IPv4: ${serverStatus.live.outboundIp})` : ''}
                  </>
                ) : brevoReady ? (
                  <>
                    Server-side Brevo connected · Sender:{' '}
                    <strong className="font-mono">{effectiveSenderName} &lt;{displaySenderLabel}&gt;</strong>
                  </>
                ) : serverStatus.keyFormat === 'smtp_key' ? (
                  'Server BREVO_API_KEY is an SMTP key (xsmtpsib-...). Replace it with an API v3 key (xkeysib-...) from Brevo → SMTP & API → API Keys.'
                ) : serverStatus.keyFormat === 'masked' ? (
                  'Server BREVO_API_KEY appears masked. Paste the full unmasked xkeysib-... key into your server environment.'
                ) : hasServerApiKey && !hasSenderEmail ? (
                  'Server BREVO_API_KEY is active, but sender email is missing. Set BREVO_SENDER_EMAIL in env or enter Sender Email Override in Store Settings.'
                ) : (
                  <>
                    <strong>BREVO_API_KEY is missing in this published server&apos;s environment.</strong> Add <code className="font-mono">BREVO_API_KEY</code> &amp; <code className="font-mono">BREVO_SENDER_EMAIL</code> to your Publish / hosting environment variables and republish.
                  </>
                )}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              disabled={checkingLive}
              onClick={() => void handleRunLiveCheck()}
              className="inline-flex items-center gap-1 font-semibold px-2.5 py-1 rounded-md border border-current/25 hover:bg-black/5 disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${checkingLive ? 'animate-spin' : ''}`} />
              <span>{checkingLive ? 'Checking...' : 'Verify Live'}</span>
            </button>
            <Link
              to="/admin/settings"
              className="inline-flex items-center gap-1 font-semibold underline hover:opacity-80"
            >
              <SettingsIcon className="w-3.5 h-3.5" />
              <span>Email Settings</span>
            </Link>
          </div>
        </div>

        {(liveCheck?.freeWebmailSender ?? serverStatus?.live?.freeWebmailSender) && (
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-[11px] text-amber-900 leading-relaxed">
            <strong>Spam-folder warning (free webmail sender):</strong> Sending through Brevo from a free{' '}
            <code className="font-mono">@gmail.com</code> / <code className="font-mono">@yahoo.com</code> address fails strict DMARC alignment on Gmail/Yahoo inboxes and may land in Spam. For reliable primary-inbox delivery, add and verify a custom domain (e.g.{' '}
            <code className="font-mono">orders@yourdomain.com</code>) with DKIM &amp; DMARC in{' '}
            <strong>Brevo → Senders, Domains &amp; Dedicated IPs → Domains</strong>.
          </div>
        )}
      </div>

      {/* TAB 1: ALL 13 TEMPLATES GALLERY + LIVE ORDER PREVIEW & SEND */}
      {tab === 'templates' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-5 space-y-4">
            <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#081B33]">
                  1. All Web Email Templates ({filteredTemplates.length}/{templateCatalog.length})
                </h2>
                <button
                  type="button"
                  onClick={() => setTab('compose')}
                  className="text-[11px] font-semibold text-[#FF5500] hover:underline cursor-pointer"
                >
                  Open Custom Composer →
                </button>
              </div>

              {/* Category Filter Pills + Search */}
              <div className="flex flex-wrap gap-1.5">
                {(['All', 'Orders', 'Account', 'Admin'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                      categoryFilter === cat
                        ? 'bg-[#081B33] text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {cat} ({categoryCounts[cat]})
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={templateSearch}
                  onChange={(e) => setTemplateSearch(e.target.value)}
                  placeholder="Filter templates (e.g. shipped, welcome, hold, verify)..."
                  className="w-full h-8 pl-8 pr-3 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-[#FF5500]"
                />
              </div>

              {/* Full Un-cramped Template Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-2">
                {filteredTemplates.map((tpl) => {
                  const active = tpl.type === selectedTemplate;
                  return (
                    <button
                      key={tpl.type}
                      type="button"
                      onClick={() => {
                        setSelectedTemplate(tpl.type);
                        setTemplateFeedback(null);
                      }}
                      className={`w-full text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? 'border-[#FF5500] bg-orange-50/70 ring-1 ring-[#FF5500]/30'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#081B33]">{tpl.label}</span>
                        <span
                          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                            tpl.category === 'Orders'
                              ? 'bg-orange-100 text-[#C2410C]'
                              : tpl.category === 'Account'
                                ? 'bg-sky-100 text-sky-800'
                                : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {tpl.category}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 leading-snug">{tpl.description}</p>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#081B33]">2. Fill Parameters or Real Order &amp; Send</h2>
                {linkedOrder && (
                  <button
                    type="button"
                    onClick={() => setSelectedOrderNumber('')}
                    className="text-[11px] font-semibold text-slate-500 hover:text-rose-600 cursor-pointer"
                  >
                    Clear order
                  </button>
                )}
              </div>

              {recentOrders.length > 0 && activeTemplateMeta.category === 'Orders' && (
                <div className="space-y-1 p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <label htmlFor="tpl-real-order" className="flex items-center gap-1.5 text-[11px] font-semibold text-[#081B33]">
                    <Package className="w-3.5 h-3.5 text-[#FF5500]" />
                    <span>Load Real Store Order (optional)</span>
                  </label>
                  <select
                    id="tpl-real-order"
                    value={selectedOrderNumber}
                    onChange={(e) => handleSelectRealOrder(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Use sample Daraz-style order items...</option>
                    {recentOrders.map((ord) => (
                      <option key={ord.id} value={ord.orderNumber}>
                        {ord.orderNumber} — {ord.customerName} ({formatBDT(ord.total)}) [{ord.status}]
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label htmlFor="tpl-test-email" className="block text-xs font-medium text-slate-700">
                    Recipient Email
                  </label>
                  <input
                    id="tpl-test-email"
                    type="email"
                    value={testRecipient}
                    onChange={(e) => setTestRecipient(e.target.value)}
                    placeholder={user?.email || 'storerodrow@gmail.com'}
                    className="w-full h-9 px-3 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="tpl-test-name" className="block text-xs font-medium text-slate-700">
                    Customer Name
                  </label>
                  <input
                    id="tpl-test-name"
                    type="text"
                    value={testRecipientName}
                    onChange={(e) => setTestRecipientName(e.target.value)}
                    className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="tpl-test-order" className="block text-xs font-medium text-slate-700">
                    Order #
                  </label>
                  <input
                    id="tpl-test-order"
                    type="text"
                    value={testOrderNum}
                    onChange={(e) => setTestOrderNum(e.target.value)}
                    className="w-full h-9 px-3 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="tpl-test-courier" className="block text-xs font-medium text-slate-700">
                    Courier / Tracking
                  </label>
                  <div className="flex gap-1.5">
                    <select
                      id="tpl-test-courier"
                      value={testCourier}
                      onChange={(e) => setTestCourier(e.target.value)}
                      className="h-9 px-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Pathao">Pathao</option>
                      <option value="Steadfast">Steadfast</option>
                      <option value="RedX">RedX</option>
                      <option value="Own Rider">Own Rider</option>
                    </select>
                    <input
                      type="text"
                      value={testTrackingCode}
                      onChange={(e) => setTestTrackingCode(e.target.value)}
                      aria-label="Tracking code"
                      className="w-full h-9 px-2 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="tpl-test-note" className="block text-xs font-medium text-slate-700">
                  Hold / Cancel / Custom Reason
                </label>
                <textarea
                  id="tpl-test-note"
                  rows={2}
                  value={testReasonNote}
                  onChange={(e) => setTestReasonNote(e.target.value)}
                  className="w-full p-2.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>

              {templateFeedback && (
                <div
                  role="status"
                  className={`p-3 rounded-lg text-xs border ${
                    templateFeedback.kind === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  {templateFeedback.text}
                </div>
              )}

              <button
                type="button"
                disabled={sendingTemplateTest}
                onClick={() => void handleSendTemplateTest()}
                className="w-full h-10 rounded-lg bg-[#081B33] text-white text-xs font-semibold hover:bg-[#102A4C] disabled:opacity-60 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5 text-[#FF5500]" />
                <span>
                  {sendingTemplateTest
                    ? 'Sending via Brevo...'
                    : linkedOrder
                      ? `Send "${activeTemplateMeta.label}" for ${linkedOrder.orderNumber}`
                      : `Send "${activeTemplateMeta.label}" Email`}
                </span>
              </button>
            </section>
          </div>

          {/* Template Sandboxed Preview */}
          <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden xl:sticky xl:top-20">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] text-slate-500">
                  {activeTemplateMeta.category} Template{linkedOrder ? ` · Using Order ${linkedOrder.orderNumber}` : ''} · Subject
                </p>
                <p className="text-xs font-bold text-[#081B33] truncate">{activeTemplatePreview.subject}</p>
              </div>
              <div className="inline-flex rounded-md border border-slate-200 bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => setPreviewWidth('desktop')}
                  aria-label="Desktop template preview"
                  className={`p-1.5 rounded cursor-pointer ${previewWidth === 'desktop' ? 'bg-[#081B33] text-white' : 'text-slate-500'}`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewWidth('mobile')}
                  aria-label="Mobile template preview"
                  className={`p-1.5 rounded cursor-pointer ${previewWidth === 'mobile' ? 'bg-[#081B33] text-white' : 'text-slate-500'}`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="bg-slate-100 p-4 flex justify-center">
              <iframe
                title={`Preview of ${activeTemplateMeta.label}`}
                sandbox=""
                srcDoc={activeTemplatePreview.htmlContent}
                className={`bg-white border border-slate-200 rounded-lg transition-all ${
                  previewWidth === 'mobile' ? 'w-[375px]' : 'w-full'
                } h-[640px]`}
              />
            </div>

            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 text-[11px] text-slate-600">
              <span className="font-semibold text-[#081B33]">Plain-text fallback: </span>
              {activeTemplatePreview.textContent}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: MANUAL EMAIL COMPOSER */}
      {tab === 'compose' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSendManualEmail}
            className="xl:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <h2 className="text-sm font-bold text-[#081B33]">Compose Custom Customer Email</h2>
              <div className="flex flex-wrap items-center gap-1.5">
                {MANUAL_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setBadgeText(preset.badge);
                      setSubject(preset.subject);
                      setHeadline(preset.headline);
                      setMessage(preset.message);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 bg-slate-50 text-[11px] font-medium text-[#081B33] hover:border-[#FF5500] hover:text-[#FF5500] cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3 text-[#FF5500]" />
                    <span>{preset.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {customers.length > 0 && (
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">Quick-Pick Registered Customer</label>
                <select
                  value=""
                  onChange={(e) => {
                    const picked = customers.find((c) => c.uid === e.target.value);
                    if (picked) {
                      setToEmail(picked.email);
                      setToName(picked.name || '');
                    }
                  }}
                  className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Select a customer to fill email &amp; name...</option>
                  {customers.map((c) => (
                    <option key={c.uid} value={c.uid}>
                      {c.name} — {c.email}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="manual-email-to" className="block text-xs font-medium text-slate-700">
                  Recipient Email *
                </label>
                <input
                  id="manual-email-to"
                  type="email"
                  required
                  value={toEmail}
                  onChange={(e) => setToEmail(e.target.value)}
                  placeholder="customer@example.com"
                  className="w-full h-9 px-3 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="manual-email-name" className="block text-xs font-medium text-slate-700">
                  Recipient Name
                </label>
                <input
                  id="manual-email-name"
                  type="text"
                  value={toName}
                  onChange={(e) => setToName(e.target.value)}
                  placeholder="Customer Name"
                  className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2 space-y-1">
                <label htmlFor="manual-email-subject" className="block text-xs font-medium text-slate-700">
                  Email Subject *
                </label>
                <input
                  id="manual-email-subject"
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="manual-email-order" className="block text-xs font-medium text-slate-700">
                  Order # (Optional)
                </label>
                <input
                  id="manual-email-order"
                  type="text"
                  value={orderNumber}
                  onChange={(e) => setOrderNumber(e.target.value)}
                  placeholder="RDR-104281"
                  className="w-full h-9 px-3 text-xs font-mono uppercase border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2 space-y-1">
                <label htmlFor="manual-email-headline" className="block text-xs font-medium text-slate-700">
                  Email Headline
                </label>
                <input
                  id="manual-email-headline"
                  type="text"
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="manual-email-badge" className="block text-xs font-medium text-slate-700">
                  Header Tag
                </label>
                <input
                  id="manual-email-badge"
                  type="text"
                  maxLength={24}
                  value={badgeText}
                  onChange={(e) => setBadgeText(e.target.value)}
                  className="w-full h-9 px-3 text-xs font-mono uppercase border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="manual-email-body" className="block text-xs font-medium text-slate-700">
                Message Body *
              </label>
              <textarea
                id="manual-email-body"
                required
                rows={6}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Write your message. Blank lines create separate paragraphs."
                className="w-full p-3 text-xs border border-slate-300 rounded-lg leading-relaxed"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-slate-100">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">CTA Button Label (Optional)</label>
                <input
                  type="text"
                  value={ctaLabel}
                  onChange={(e) => setCtaLabel(e.target.value)}
                  placeholder="Track Order"
                  className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">CTA Link URL (https://...)</label>
                <input
                  type="url"
                  value={ctaUrl}
                  onChange={(e) => setCtaUrl(e.target.value)}
                  placeholder="https://rodrow.com/track"
                  className="w-full h-9 px-3 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            {manualFeedback && (
              <div
                role="status"
                className={`p-3 rounded-lg text-xs border ${
                  manualFeedback.kind === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                {manualFeedback.text}
              </div>
            )}

            <button
              type="submit"
              disabled={sendingManual}
              className="w-full h-10 rounded-lg bg-[#FF5500] text-white text-xs font-semibold hover:bg-[#E04800] disabled:opacity-60 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sendingManual ? 'Sending via Brevo...' : 'Send Email Now'}</span>
            </button>
          </form>

          {/* Live Email Preview */}
          <div className="xl:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] text-slate-500">Live Subject Preview</p>
                <p className="text-xs font-bold text-[#081B33] truncate">{manualPreview.subject}</p>
              </div>
              <div className="inline-flex rounded-md border border-slate-200 bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => setPreviewWidth('desktop')}
                  aria-label="Desktop email preview"
                  className={`p-1.5 rounded cursor-pointer ${previewWidth === 'desktop' ? 'bg-[#081B33] text-white' : 'text-slate-500'}`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewWidth('mobile')}
                  aria-label="Mobile email preview"
                  className={`p-1.5 rounded cursor-pointer ${previewWidth === 'mobile' ? 'bg-[#081B33] text-white' : 'text-slate-500'}`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="bg-slate-100 p-4 flex justify-center">
              <iframe
                title="Manual email live preview"
                sandbox=""
                srcDoc={manualPreview.htmlContent}
                className={`bg-white border border-slate-200 rounded-lg transition-all ${
                  previewWidth === 'mobile' ? 'w-[375px]' : 'w-full'
                } h-[560px]`}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
