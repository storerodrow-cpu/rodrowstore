import DOMPurify from 'dompurify';

const ALLOWED_TAGS = [
  'p',
  'br',
  'div',
  'span',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'strike',
  'sub',
  'sup',
  'mark',
  'code',
  'pre',
  'h1',
  'h2',
  'h3',
  'h4',
  'ul',
  'ol',
  'li',
  'blockquote',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'caption',
  'a',
  'hr',
  'font',
];

const ALLOWED_ATTR = [
  'href',
  'target',
  'rel',
  'style',
  'color',
  'size',
  'face',
  'align',
  'colspan',
  'rowspan',
  'border',
  'cellpadding',
  'cellspacing',
];

const ALLOWED_CSS_PROPS = new Set([
  'color',
  'background',
  'background-color',
  'font-size',
  'font-family',
  'font-weight',
  'font-style',
  'text-decoration',
  'text-decoration-line',
  'text-decoration-color',
  'text-align',
  'line-height',
  'letter-spacing',
  'margin',
  'margin-left',
  'margin-right',
  'margin-top',
  'margin-bottom',
  'padding',
  'padding-left',
  'padding-right',
  'padding-top',
  'padding-bottom',
  'border',
  'border-color',
  'border-collapse',
  'width',
  'list-style-type',
]);

const SAFE_URI_REGEX = /^(?:(?:https?|mailto|tel):|\/(?!\/))/i;

export function isSafeEmbeddedHref(href: string | null | undefined): boolean {
  if (!href) return false;
  const trimmed = href.trim();
  if (!trimmed) return false;
  return SAFE_URI_REGEX.test(trimmed);
}

export function normalizeEmbeddedHref(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (SAFE_URI_REGEX.test(trimmed)) return trimmed;
  if (/^[a-zA-Z0-9][a-zA-Z0-9.-]*\.[a-zA-Z]{2,}/.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return null;
}

export function sanitizeSafeCssStyle(rawStyle: string): string {
  if (!rawStyle) return '';
  const cleanedDeclarations: string[] = [];

  for (const part of rawStyle.split(';')) {
    const colonIdx = part.indexOf(':');
    if (colonIdx === -1) continue;
    const prop = part.slice(0, colonIdx).trim().toLowerCase();
    const val = part.slice(colonIdx + 1).trim();
    if (!ALLOWED_CSS_PROPS.has(prop)) continue;
    if (!val || val.length > 160) continue;
    if (/(url\s*\(|expression\s*\(|javascript:|data:|@import|<|>)/i.test(val)) continue;
    cleanedDeclarations.push(`${prop}: ${val}`);
  }

  return cleanedDeclarations.join('; ');
}

let hooksRegistered = false;

function ensureDomPurifyHooks() {
  if (hooksRegistered || typeof window === 'undefined') return;
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A') {
      const href = node.getAttribute('href') || '';
      if (!isSafeEmbeddedHref(href)) {
        node.removeAttribute('href');
        node.removeAttribute('target');
        node.removeAttribute('rel');
      } else {
        if (href.startsWith('http://') || href.startsWith('https://')) {
          node.setAttribute('target', '_blank');
          node.setAttribute('rel', 'noopener noreferrer nofollow');
        }
      }
    }

    if (node.hasAttribute('align')) {
      const alignVal = (node.getAttribute('align') || '').trim().toLowerCase();
      if (!['left', 'center', 'right', 'justify'].includes(alignVal)) {
        node.removeAttribute('align');
      }
    }

    if (node.hasAttribute('style')) {
      const safeStyle = sanitizeSafeCssStyle(node.getAttribute('style') || '');
      if (safeStyle) {
        node.setAttribute('style', safeStyle);
      } else {
        node.removeAttribute('style');
      }
    }
  });
  hooksRegistered = true;
}

function escapePlainHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Cleans rich Word/HTML product descriptions while preserving formatting, tables, alignment, colors, and lists.
 * Plain-text descriptions with newlines are converted cleanly into paragraphs so formatting never collapses.
 */
export function sanitizeRichDescriptionHtml(rawHtml: string | null | undefined): string {
  const input = String(rawHtml || '').trim();
  if (!input) return '';

  const hasHtmlTags = /<[a-z][\s\S]*>/i.test(input);
  const prepared = hasHtmlTags
    ? input
    : input
        .split(/\r?\n\r?\n+/)
        .map((block) => `<p>${escapePlainHtml(block).replace(/\r?\n/g, '<br />')}</p>`)
        .join('');

  if (typeof window === 'undefined') {
    return prepared.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '');
  }

  ensureDomPurifyHooks();
  const clean = DOMPurify.sanitize(prepared, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOWED_URI_REGEXP: SAFE_URI_REGEX,
    ALLOW_DATA_ATTR: false,
  });

  return clean.trim();
}

export function stripHtmlToText(rawHtml: string | null | undefined): string {
  const input = String(rawHtml || '');
  if (!input) return '';
  return input
    .replace(/<\/(p|div|h1|h2|h3|h4|li|blockquote|tr|td|th)>/gi, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}
