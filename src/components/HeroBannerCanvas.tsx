import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { FallbackImage } from './FallbackImage';
import type { BannerSlide, BannerTemplateId } from '../types/store';

export interface BannerTemplatePreset {
  id: BannerTemplateId;
  name: string;
  description: string;
  defaults: Partial<BannerSlide>;
}

export const BANNER_TEMPLATE_PRESETS: BannerTemplatePreset[] = [
  {
    id: 'editorial_left',
    name: 'Editorial Left',
    description: 'Left headline with smooth dark scrim over right-aligned photo.',
    defaults: {
      template: 'editorial_left',
      textAlign: 'left',
      verticalAlign: 'center',
      imagePosition: 'right',
      overlayColor: '#0B0F17',
      overlayOpacity: 82,
      badgeColor: '#FF7A00',
      titleColor: '#FFFFFF',
      subtitleColor: '#E2E8F0',
      ctaBgColor: '#FF4500',
      ctaTextColor: '#FFFFFF',
      secondaryCtaColor: '#FFFFFF',
    },
  },
  {
    id: 'centered_spotlight',
    name: 'Centered Spotlight',
    description: 'Bold centered headline & buttons for flagship launches.',
    defaults: {
      template: 'centered_spotlight',
      textAlign: 'center',
      verticalAlign: 'center',
      imagePosition: 'center',
      overlayColor: '#081B33',
      overlayOpacity: 62,
      badgeColor: '#FFB703',
      titleColor: '#FFFFFF',
      subtitleColor: '#F1F5F9',
      ctaBgColor: '#FF4500',
      ctaTextColor: '#FFFFFF',
      secondaryCtaColor: '#FFFFFF',
    },
  },
  {
    id: 'editorial_right',
    name: 'Editorial Right',
    description: 'Right-aligned text with product hero visible on the left.',
    defaults: {
      template: 'editorial_right',
      textAlign: 'right',
      verticalAlign: 'center',
      imagePosition: 'left',
      overlayColor: '#0B0F17',
      overlayOpacity: 82,
      badgeColor: '#FF7A00',
      titleColor: '#FFFFFF',
      subtitleColor: '#E2E8F0',
      ctaBgColor: '#FF4500',
      ctaTextColor: '#FFFFFF',
      secondaryCtaColor: '#FFFFFF',
    },
  },
  {
    id: 'minimal_bottom',
    name: 'Minimal Bottom',
    description: 'Magazine-style lower caption that lets photography shine.',
    defaults: {
      template: 'minimal_bottom',
      textAlign: 'left',
      verticalAlign: 'bottom',
      imagePosition: 'center',
      overlayColor: '#0B0F17',
      overlayOpacity: 78,
      badgeColor: '#38BDF8',
      titleColor: '#FFFFFF',
      subtitleColor: '#E2E8F0',
      ctaBgColor: '#FFFFFF',
      ctaTextColor: '#081B33',
      secondaryCtaColor: '#FFFFFF',
    },
  },
  {
    id: 'split_card',
    name: 'Glass Card',
    description: 'Floating translucent text card for light or busy photos.',
    defaults: {
      template: 'split_card',
      textAlign: 'left',
      verticalAlign: 'center',
      imagePosition: 'right',
      overlayColor: '#081B33',
      overlayOpacity: 40,
      badgeColor: '#FF7A00',
      titleColor: '#FFFFFF',
      subtitleColor: '#E2E8F0',
      ctaBgColor: '#FF4500',
      ctaTextColor: '#FFFFFF',
      secondaryCtaColor: '#FFFFFF',
    },
  },
];

function sanitizeHex(raw: string | undefined, fallback: string): string {
  const clean = (raw || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(clean) || /^#[0-9a-fA-F]{3}$/.test(clean)) return clean;
  return fallback;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = sanitizeHex(hex, '#0B0F17').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(2)})`;
}

function isSafeLink(link: string | undefined): string {
  const clean = (link || '/shop').trim();
  if (!clean) return '/shop';
  if (clean.startsWith('/') && !clean.startsWith('//')) return clean;
  if (/^https?:\/\//i.test(clean)) return clean;
  return '/shop';
}

export interface HeroBannerCanvasProps {
  slide: Partial<BannerSlide> & { title: string; image: string };
  previewMode?: 'auto' | 'mobile' | 'desktop';
  interactive?: boolean;
  loading?: 'eager' | 'lazy';
  asHeading?: 'h1' | 'h2';
  children?: ReactNode;
}

export function HeroBannerCanvas({
  slide,
  previewMode = 'auto',
  interactive = true,
  loading = 'eager',
  asHeading = 'h1',
  children,
}: HeroBannerCanvasProps) {
  const template: BannerTemplateId = slide.template || 'editorial_left';
  const textAlign =
    slide.textAlign ||
    (template === 'centered_spotlight'
      ? 'center'
      : template === 'editorial_right'
        ? 'right'
        : 'left');
  const verticalAlign =
    slide.verticalAlign || (template === 'minimal_bottom' ? 'bottom' : 'center');
  const imagePosition =
    slide.imagePosition ||
    (template === 'editorial_right'
      ? 'left'
      : template === 'centered_spotlight' || template === 'minimal_bottom'
        ? 'center'
        : 'right');

  const overlayColor = sanitizeHex(slide.overlayColor, '#0B0F17');
  const overlayOpacity =
    typeof slide.overlayOpacity === 'number'
      ? Math.max(0, Math.min(95, slide.overlayOpacity)) / 100
      : template === 'centered_spotlight'
        ? 0.6
        : template === 'split_card'
          ? 0.35
          : 0.84;

  const badgeColor = sanitizeHex(slide.badgeColor, '#FF7A00');
  const titleColor = sanitizeHex(slide.titleColor, '#FFFFFF');
  const subtitleColor = sanitizeHex(slide.subtitleColor, '#E2E8F0');
  const ctaBgColor = sanitizeHex(slide.ctaBgColor, '#FF4500');
  const ctaTextColor = sanitizeHex(slide.ctaTextColor, '#FFFFFF');
  const secondaryCtaColor = sanitizeHex(slide.secondaryCtaColor, '#FFFFFF');

  const showPrimary = slide.showPrimaryButton !== false;
  const primaryText = (slide.ctaText ?? 'Explore Collection').trim();
  const primaryLink = isSafeLink(slide.link);

  const showSecondary = Boolean(slide.showSecondaryButton && (slide.secondaryCtaText || '').trim());
  const secondaryText = (slide.secondaryCtaText || '').trim();
  const secondaryLink = isSafeLink(slide.secondaryCtaLink || '/track');

  const isMobilePreview = previewMode === 'mobile';
  const isDesktopPreview = previewMode === 'desktop';

  const heightClass = isMobilePreview
    ? 'aspect-[16/10] min-h-[200px]'
    : slide.heightStyle === 'compact'
      ? isDesktopPreview
        ? 'aspect-[24/9] max-h-[340px]'
        : 'aspect-[16/9] sm:aspect-[24/9] lg:max-h-[360px]'
      : slide.heightStyle === 'tall'
        ? isDesktopPreview
          ? 'aspect-[19/9] max-h-[540px]'
          : 'aspect-[4/3] sm:aspect-[19/9] lg:max-h-[540px]'
        : isDesktopPreview
          ? 'aspect-[21/9] max-h-[450px]'
          : 'aspect-[16/9] sm:aspect-[21/9] lg:max-h-[460px]';

  const vertClass =
    verticalAlign === 'top'
      ? 'items-start'
      : verticalAlign === 'bottom'
        ? 'items-end'
        : 'items-center';

  const horizWrapClass =
    textAlign === 'center'
      ? 'justify-center text-center'
      : textAlign === 'right'
        ? 'justify-end text-right'
        : 'justify-start text-left';

  const btnJustifyClass =
    textAlign === 'center'
      ? 'justify-center'
      : textAlign === 'right'
        ? 'justify-end'
        : 'justify-start';

  const objectPosClass =
    imagePosition === 'left'
      ? 'object-left'
      : imagePosition === 'center'
        ? 'object-center'
        : 'object-right';

  let scrimStyle: CSSProperties;
  if (template === 'centered_spotlight') {
    scrimStyle = {
      background: hexToRgba(overlayColor, overlayOpacity),
    };
  } else if (template === 'editorial_right') {
    scrimStyle = {
      background: `linear-gradient(to left, ${hexToRgba(overlayColor, Math.min(0.98, overlayOpacity + 0.08))} 0%, ${hexToRgba(overlayColor, overlayOpacity * 0.78)} 50%, ${hexToRgba(overlayColor, overlayOpacity * 0.16)} 100%)`,
    };
  } else if (template === 'minimal_bottom') {
    scrimStyle = {
      background: `linear-gradient(to top, ${hexToRgba(overlayColor, Math.min(0.98, overlayOpacity + 0.12))} 0%, ${hexToRgba(overlayColor, overlayOpacity * 0.55)} 50%, ${hexToRgba(overlayColor, overlayOpacity * 0.08)} 100%)`,
    };
  } else if (template === 'split_card') {
    scrimStyle = {
      background: hexToRgba(overlayColor, overlayOpacity * 0.45),
    };
  } else {
    scrimStyle = {
      background: `linear-gradient(to right, ${hexToRgba(overlayColor, Math.min(0.98, overlayOpacity + 0.08))} 0%, ${hexToRgba(overlayColor, overlayOpacity * 0.78)} 50%, ${hexToRgba(overlayColor, overlayOpacity * 0.16)} 100%)`,
    };
  }

  const cardStyle: CSSProperties | undefined =
    template === 'split_card'
      ? {
          backgroundColor: hexToRgba(overlayColor, Math.max(0.45, overlayOpacity + 0.2)),
          backdropFilter: 'blur(12px)',
          WebkitBackdropFilter: 'blur(12px)',
        }
      : undefined;

  const headingClass = isMobilePreview
    ? 'font-display font-bold text-lg leading-[1.1] tracking-[-0.02em] line-clamp-2'
    : isDesktopPreview
      ? 'font-display font-bold text-3xl lg:text-4xl leading-[1.08] tracking-[-0.02em] line-clamp-3'
      : 'font-display font-bold text-lg sm:text-4xl lg:text-5xl leading-[1.08] tracking-[-0.02em] line-clamp-3';

  const subtitleClass = isMobilePreview
    ? 'text-[11px] leading-snug line-clamp-2'
    : isDesktopPreview
      ? 'text-sm leading-relaxed line-clamp-2'
      : 'hidden sm:block text-sm lg:text-base leading-relaxed line-clamp-2';

  const renderBtn = (
    label: string,
    href: string,
    style: CSSProperties,
    className: string,
    withArrow: boolean,
  ) => {
    const content = (
      <>
        <span>{label}</span>
        {withArrow && <ArrowRight className="w-3.5 h-3.5 shrink-0" />}
      </>
    );
    if (!interactive) {
      return (
        <span style={style} className={className}>
          {content}
        </span>
      );
    }
    if (/^https?:\/\//i.test(href)) {
      return (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          style={style}
          className={className}
        >
          {content}
        </a>
      );
    }
    return (
      <Link to={href} style={style} className={className}>
        {content}
      </Link>
    );
  };

  const HeadingTag = asHeading;

  return (
    <div
      className={`relative w-full ${heightClass} rounded-2xl bg-[#0B0F17] overflow-hidden flex ${vertClass}`}
    >
      <FallbackImage
        src={slide.image}
        alt={slide.title || 'Campaign banner'}
        loading={loading}
        className={`absolute inset-0 w-full h-full object-cover ${objectPosClass}`}
      />

      <div aria-hidden="true" className="absolute inset-0" style={scrimStyle} />

      <div
        className={`relative z-10 w-full flex ${horizWrapClass} ${
          isMobilePreview ? 'px-4 py-4' : 'px-4 sm:px-8 lg:px-12 py-4 sm:py-8 lg:py-10'
        }`}
      >
        <div
          style={cardStyle}
          className={`${
            template === 'split_card'
              ? `${isMobilePreview ? 'p-3.5 max-w-[88%]' : 'p-4 sm:p-7 max-w-[86%] sm:max-w-lg'} rounded-2xl border border-white/15`
              : `${isMobilePreview ? 'max-w-[86%]' : 'max-w-[84%] sm:max-w-xl'}`
          } space-y-1.5 sm:space-y-3.5`}
        >
          {slide.badge?.trim() && (
            <p
              style={{ color: badgeColor }}
              className={`${
                isMobilePreview ? 'text-[9px]' : 'text-[10px] sm:text-xs'
              } font-semibold uppercase tracking-[0.14em]`}
            >
              {slide.badge.trim()}
            </p>
          )}

          <HeadingTag style={{ color: titleColor }} className={headingClass}>
            {slide.title || 'Your Banner Headline'}
          </HeadingTag>

          {slide.subtitle?.trim() && (
            <p style={{ color: subtitleColor }} className={subtitleClass}>
              {slide.subtitle.trim()}
            </p>
          )}

          {((showPrimary && primaryText) || showSecondary) && (
            <div className={`flex flex-wrap items-center gap-2 sm:gap-2.5 pt-1 sm:pt-2 ${btnJustifyClass}`}>
              {showPrimary &&
                primaryText &&
                renderBtn(
                  primaryText,
                  primaryLink,
                  { backgroundColor: ctaBgColor, color: ctaTextColor },
                  `inline-flex items-center gap-1.5 ${
                    isMobilePreview ? 'h-8 px-3 text-[10px]' : 'h-8 sm:h-11 px-3.5 sm:px-6 text-[11px] sm:text-xs'
                  } rounded-lg font-semibold transition-opacity hover:opacity-90 whitespace-nowrap shrink-0`,
                  true,
                )}

              {showSecondary &&
                renderBtn(
                  secondaryText,
                  secondaryLink,
                  {
                    color: secondaryCtaColor,
                    borderColor: hexToRgba(secondaryCtaColor, 0.45),
                  },
                  `inline-flex items-center ${
                    isMobilePreview ? 'h-8 px-3 text-[10px]' : 'h-8 sm:h-11 px-3.5 sm:px-5 text-[11px] sm:text-xs'
                  } rounded-lg border bg-black/15 font-semibold transition-colors hover:bg-white/15 whitespace-nowrap shrink-0`,
                  false,
                )}
            </div>
          )}
        </div>
      </div>

      {children}
    </div>
  );
}
