import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, FileText, RotateCcw, ShieldCheck, Truck } from 'lucide-react';
import { usePolicyDoc } from '../hooks/useStoreExtras';
import { useUiStore } from '../store/uiStore';
import { DEFAULT_POLICIES, isPolicySlug, POLICY_SLUGS } from '../lib/policies';
import { sanitizeRichDescriptionHtml } from '../lib/sanitizeHtml';
import { SeoHead } from '../components/SeoHead';
import { formatShortDate } from '../lib/format';
import type { PolicySlug } from '../types/store';

function getPolicyIcon(slug: PolicySlug) {
  switch (slug) {
    case 'privacy-policy':
      return <ShieldCheck className="w-4 h-4 text-[#FF5500]" />;
    case 'return-policy':
      return <RotateCcw className="w-4 h-4 text-[#FF5500]" />;
    case 'shipping-policy':
      return <Truck className="w-4 h-4 text-[#FF5500]" />;
    default:
      return <FileText className="w-4 h-4 text-[#FF5500]" />;
  }
}

export default function PolicyPage() {
  const { slug } = useParams<{ slug: string }>();
  const { language } = useUiStore();

  const resolvedSlug: PolicySlug = isPolicySlug(slug) ? slug : 'privacy-policy';
  const fallback = DEFAULT_POLICIES[resolvedSlug];
  const { data: liveDoc } = usePolicyDoc(resolvedSlug);

  const title =
    language === 'bn' && (liveDoc?.titleBn || fallback.titleBn)
      ? liveDoc?.titleBn || fallback.titleBn || fallback.title
      : liveDoc?.title || fallback.title;
  const contentHtml = sanitizeRichDescriptionHtml(liveDoc?.contentHtml || fallback.contentHtml);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-6">
      <SeoHead
        title={`${title} – RODROW Bangladesh`}
        description={`Read RODROW's official ${fallback.title.toLowerCase()} for orders, delivery, privacy, and returns across Bangladesh.`}
        canonicalPath={`/policies/${resolvedSlug}`}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 hover:text-[#081B33]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Store</span>
        </Link>

        <div className="flex flex-wrap items-center gap-1.5">
          {POLICY_SLUGS.map((key) => {
            const p = DEFAULT_POLICIES[key];
            const active = key === resolvedSlug;
            return (
              <Link
                key={key}
                to={`/policies/${key}`}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  active
                    ? 'bg-[#081B33] text-white border-[#081B33]'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-[#081B33]'
                }`}
              >
                {language === 'bn' && p.titleBn ? p.titleBn : p.title}
              </Link>
            );
          })}
        </div>
      </div>

      <article className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 space-y-5">
        <div className="flex items-start gap-3 border-b border-slate-100 pb-5">
          <div className="w-10 h-10 rounded-xl bg-orange-50 border border-orange-100 flex items-center justify-center shrink-0">
            {getPolicyIcon(resolvedSlug)}
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#081B33]">{title}</h1>
            <p className="text-xs text-slate-500 mt-1">
              {liveDoc?.updatedAt
                ? `Last updated: ${formatShortDate(liveDoc.updatedAt)}`
                : 'RODROW Official Store Policy'}
            </p>
          </div>
        </div>

        <div
          className="rich-description text-sm text-slate-700 leading-relaxed space-y-3"
          dangerouslySetInnerHTML={{ __html: contentHtml }}
        />

        <div className="pt-5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <span>Questions about this policy? Contact our support desk anytime.</span>
          <Link
            to="/track"
            className="font-semibold text-[#FF5500] hover:underline"
          >
            Track an Order →
          </Link>
        </div>
      </article>
    </div>
  );
}
