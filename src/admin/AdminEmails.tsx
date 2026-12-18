import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Mail,
  Monitor,
  Send,
  Settings as SettingsIcon,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { collection, getDocs, limit, query } from 'firebase/firestore';
import { useAuth } from '../hooks/useAuth';
import { useStoreSettings } from '../hooks/useSettings';
import { recordAuditLog } from '../hooks/useStoreExtras';
import {
  buildCustomManualEmailPayload,
  getEmailTemplateCatalog,
  isDeliverableCustomerEmail,
  renderBrevoEmailContent,
  sendTransactionalEmail,
  type TransactionalEmailType,
} from '../lib/email';
import { getBrevoEnvConfig, getBrevoKeyDiagnostics, normalizeBrevoSenderEmail } from '../lib/env';
import { db } from '../lib/firebase';
import { isSafeEmbeddedHref } from '../lib/sanitizeHtml';
import { useToastStore } from '../store/toastStore';
import type { UserProfile } from '../types/store';

type EmailHubTab = 'compose' | 'templates';
type PreviewWidth = 'desktop' | 'mobile';

const MANUAL_PRESETS = [
  {
    id: 'hold',
    label: 'On Hold Follow-up',
    badge: 'ON HOLD',
    subject: 'Action Needed: Your Order is Temporarily On Hold',
    headline: 'Quick Confirmation Needed Before Dispatch',
    message:
      'Your order is currently placed on hold while our team verifies payment or delivery details.\n\nPlease reply to this email or confirm your active phone number and TrxID so we can ship your parcel right away.',
  },
  {
    id: 'cancel',
    label: 'Cancelled Notice',
    badge: 'CANCELLED',
    subject: 'Update Regarding Your Cancelled Order',
    headline: 'Order Cancellation Confirmation',
    message:
      'As discussed or due to item unavailability, your order has been cancelled.\n\nIf you already paid via Send Money (bKash, Nagad, Rocket, or Upay), our team will verify and refund your payment within 24–48 hours.',
  },
  {
    id: 'payment',
    label: 'TrxID Verification',
    badge: 'PAYMENT CHECK',
    subject: 'Please Confirm Your Send Money Transaction ID',
    headline: 'Send Money Transaction ID Verification',
    message:
      'We could not match the Transaction ID (TrxID) entered on your order.\n\nPlease reply with a screenshot or the exact TrxID and sender wallet number so we can approve your order immediately.',
  },
  {
    id: 'general',
    label: 'Custom Update',
    badge: 'STORE UPDATE',
    subject: 'Important Update from RODROW',
    headline: 'Hello from RODROW Bangladesh',
    message:
      'Thank you for shopping with RODROW.\n\nWe wanted to reach out with an update regarding your order and delivery timeline.',
  },
] as const;

export default function AdminEmails() {
  const { user, isAdmin } = useAuth();
  const { data: settings } = useStoreSettings();
  const pushToast = useToastStore((s) => s.push);
  const [searchParams] = useSearchParams();

  const brevoEnv = getBrevoEnvConfig();
  const brevoKeyDiag = getBrevoKeyDiagnostics(brevoEnv.apiKey);
  const effectiveSenderEmail = normalizeBrevoSenderEmail(settings?.brevoSenderEmail || brevoEnv.senderEmail || '');
  const effectiveSenderName = (settings?.brevoSenderName || brevoEnv.senderName || 'RODROW').trim() || 'RODROW';
  const brevoKeyInvalid = brevoKeyDiag.format === 'smtp_key' || brevoKeyDiag.format === 'masked';
  const brevoReady = Boolean(brevoEnv.apiKey && effectiveSenderEmail && !brevoKeyInvalid);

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

  const [tab, setTab] = useState<EmailHubTab>('compose');
  const [previewWidth, setPreviewWidth] = useState<PreviewWidth>('desktop');

  // Manual Email Composer State
  const [toEmail, setToEmail] = useState(() => searchParams.get('to') || '');
  const [toName, setToName] = useState(() => searchParams.get('name') || '');
  const [orderNumber, setOrderNumber] = useState(() => searchParams.get('order') || '');
  const [subject, setSubject] = useState('Update Regarding Your RODROW Order');
  const [badgeText, setBadgeText] = useState('STORE UPDATE');
  const [headline, setHeadline] = useState('Update from RODROW Support');
  const [message, setMessage] = useState(
    'We wanted to share an update regarding your recent RODROW order.\n\nIf you have any questions, reply to this email or contact our Dhaka support desk.',
  );
  const [ctaLabel, setCtaLabel] = useState('Track Order');
  const [ctaUrl, setCtaUrl] = useState('');
  const [sendingManual, setSendingManual] = useState(false);
  const [manualFeedback, setManualFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    const qTo = searchParams.get('to');
    const qName = searchParams.get('name');
    const qOrder = searchParams.get('order');
    if (qTo) setToEmail(qTo);
    if (qName) setToName(qName);
    if (qOrder) setOrderNumber(qOrder);
  }, [searchParams]);

  // Template Preview & Tester State
  const templateCatalog = useMemo(() => getEmailTemplateCatalog(), []);
  const [selectedTemplate, setSelectedTemplate] = useState<TransactionalEmailType>('order_on_hold');
  const [testRecipient, setTestRecipient] = useState('');
  const [testRecipientName, setTestRecipientName] = useState('RODROW Tester');
  const [testOrderNum, setTestOrderNum] = useState('RDR-104281');
  const [testReasonNote, setTestReasonNote] = useState(
    'Please verify your bKash TrxID or alternative contact number so we can dispatch immediately.',
  );
  const [testCourier, setTestCourier] = useState('Pathao');
  const [testTrackingCode, setTestTrackingCode] = useState('PT-998812');
  const [sendingTemplateTest, setSendingTemplateTest] = useState(false);
  const [templateFeedback, setTemplateFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!testRecipient && user?.email) {
      setTestRecipient(user.email);
    }
  }, [user?.email, testRecipient]);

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
    () => renderBrevoEmailContent(manualPayload, effectiveSenderName),
    [manualPayload, effectiveSenderName],
  );

  const activeTemplateMeta = useMemo(
    () => templateCatalog.find((t) => t.type === selectedTemplate) || templateCatalog[0],
    [templateCatalog, selectedTemplate],
  );

  const activeTemplatePayload = useMemo(
    () =>
      activeTemplateMeta.createSamplePayload({
        toEmail: testRecipient.trim() || user?.email || 'preview@rodrow.com',
        toName: testRecipientName.trim() || 'Tanvir Ahmed',
        orderNumber: testOrderNum.trim() || 'RDR-104281',
        note: testReasonNote.trim(),
        courierProvider: testCourier,
        trackingCode: testTrackingCode.trim(),
        triggeredBy: user?.email || 'Admin Email Center',
      }),
    [
      activeTemplateMeta,
      testRecipient,
      testRecipientName,
      testOrderNum,
      testReasonNote,
      testCourier,
      testTrackingCode,
      user?.email,
    ],
  );

  const activeTemplatePreview = useMemo(
    () => renderBrevoEmailContent(activeTemplatePayload, effectiveSenderName),
    [activeTemplatePayload, effectiveSenderName],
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
    if (!brevoEnv.apiKey || !effectiveSenderEmail) {
      setManualFeedback({
        kind: 'error',
        text: 'Configure VITE_BREVO_API_KEY and a verified Brevo Sender Email in Store Settings first.',
      });
      return;
    }

    setSendingManual(true);
    try {
      const result = await sendTransactionalEmail(
        {
          enabled: true,
          apiKey: brevoEnv.apiKey,
          senderEmail: effectiveSenderEmail,
          senderName: effectiveSenderName,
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
      setTemplateFeedback({ kind: 'error', text: 'Enter a valid test recipient email address.' });
      return;
    }
    if (!brevoEnv.apiKey || !effectiveSenderEmail) {
      setTemplateFeedback({
        kind: 'error',
        text: 'Configure VITE_BREVO_API_KEY and a verified Brevo Sender Email in Store Settings to send live test emails.',
      });
      return;
    }

    setSendingTemplateTest(true);
    try {
      const result = await sendTransactionalEmail(
        {
          enabled: true,
          apiKey: brevoEnv.apiKey,
          senderEmail: effectiveSenderEmail,
          senderName: effectiveSenderName,
        },
        activeTemplatePayload,
      );

      if (result.sent) {
        setTemplateFeedback({
          kind: 'success',
          text: `"${activeTemplateMeta.label}" test email sent to ${recipient}.`,
        });
        pushToast(`Sent "${activeTemplateMeta.label}" test to ${recipient}`, 'success');
      } else {
        setTemplateFeedback({
          kind: 'error',
          text: result.reason || 'Failed to send test email via Brevo.',
        });
      }
    } catch (err) {
      setTemplateFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Network error sending test email.',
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
            Send manual customer emails, preview every RODROW HTML template safely, and run live Brevo test sends.
          </p>
        </div>

        <div className="inline-flex rounded-lg bg-slate-200/70 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab('compose')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md cursor-pointer transition-colors ${
              tab === 'compose' ? 'bg-white text-[#081B33] shadow-xs' : 'text-slate-600 hover:text-[#081B33]'
            }`}
          >
            <Mail className="w-3.5 h-3.5 text-[#FF5500]" />
            <span>Manual Email</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('templates')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md cursor-pointer transition-colors ${
              tab === 'templates' ? 'bg-white text-[#081B33] shadow-xs' : 'text-slate-600 hover:text-[#081B33]'
            }`}
          >
            <Eye className="w-3.5 h-3.5 text-[#FF5500]" />
            <span>Test Templates</span>
          </button>
        </div>
      </div>

      {/* Brevo Status Bar */}
      <div
        className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
          brevoReady
            ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
            : 'bg-amber-50 border-amber-200 text-amber-900'
        }`}
      >
        <div className="flex items-center gap-2">
          {brevoReady ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          )}
          <span>
            {brevoReady ? (
              <>
                Brevo {brevoKeyDiag.format === 'v3_api' ? 'ready' : 'configured (verify key starts with xkeysib-)'} · Sender:{' '}
                <strong className="font-mono">{effectiveSenderName} &lt;{effectiveSenderEmail}&gt;</strong>
              </>
            ) : brevoKeyDiag.format === 'smtp_key' ? (
              'VITE_BREVO_API_KEY is an SMTP key (xsmtpsib-...). Replace it with an API v3 key (xkeysib-...) from Brevo → SMTP & API → API Keys.'
            ) : brevoKeyDiag.format === 'masked' ? (
              'VITE_BREVO_API_KEY appears masked. Paste the full unmasked xkeysib-... key from Brevo → SMTP & API → API Keys.'
            ) : (
              'Brevo API key or verified Sender Email is missing. You can still preview all templates below.'
            )}
          </span>
        </div>
        <Link
          to="/admin/settings"
          className="inline-flex items-center gap-1 font-semibold underline hover:opacity-80"
        >
          <SettingsIcon className="w-3.5 h-3.5" />
          <span>Brevo Settings</span>
        </Link>
      </div>

      {/* TAB 1: MANUAL EMAIL COMPOSER */}
      {tab === 'compose' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSendManualEmail}
            className="xl:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <h2 className="text-sm font-bold text-[#081B33]">Compose Customer Email</h2>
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

      {/* TAB 2: TEST ALL TEMPLATES */}
      {tab === 'templates' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-5 space-y-4">
            <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <h2 className="text-sm font-bold text-[#081B33]">1. Choose Any Template</h2>
              <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-1">
                {templateCatalog.map((tpl) => {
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
                          ? 'border-[#FF5500] bg-orange-50/60'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#081B33]">{tpl.label}</span>
                        <span className="text-[10px] font-mono text-slate-500">{tpl.category}</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">{tpl.description}</p>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <h2 className="text-sm font-bold text-[#081B33]">2. Test Parameters &amp; Send</h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label htmlFor="tpl-test-email" className="block text-xs font-medium text-slate-700">
                    Test Recipient Email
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
                    Sample Customer Name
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
                    Sample Order #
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
                    </select>
                    <input
                      type="text"
                      value={testTrackingCode}
                      onChange={(e) => setTestTrackingCode(e.target.value)}
                      aria-label="Sample tracking code"
                      className="w-full h-9 px-2 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="tpl-test-note" className="block text-xs font-medium text-slate-700">
                  Sample Hold / Cancel / Custom Reason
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
                  {sendingTemplateTest ? 'Sending Test Email...' : `Send "${activeTemplateMeta.label}" Test`}
                </span>
              </button>
            </section>
          </div>

          {/* Template Sandboxed Preview */}
          <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] text-slate-500">
                  {activeTemplateMeta.category} Template · Subject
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
                } h-[600px]`}
              />
            </div>

            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 text-[11px] text-slate-600">
              <span className="font-semibold text-[#081B33]">Plain-text fallback: </span>
              {activeTemplatePreview.textContent}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
