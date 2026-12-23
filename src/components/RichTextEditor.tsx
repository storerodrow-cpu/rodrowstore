import { useEffect, useMemo, useRef, useState, type ClipboardEvent } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Columns2,
  Eraser,
  Eye,
  FileText,
  Highlighter,
  Indent,
  Italic,
  LayoutTemplate,
  Link as LinkIcon,
  List,
  ListOrdered,
  Minus,
  Outdent,
  Palette,
  Quote,
  Redo2,
  Strikethrough,
  Subscript,
  Superscript,
  Table2,
  Underline,
  Undo2,
  Unlink,
} from 'lucide-react';
import { normalizeEmbeddedHref, sanitizeRichDescriptionHtml, stripHtmlToText } from '../lib/sanitizeHtml';

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  maxLength?: number;
}

type EditorViewMode = 'write' | 'split' | 'preview';

const TEXT_COLORS = [
  '#081B33',
  '#FF5500',
  '#DC2626',
  '#059669',
  '#2563EB',
  '#7C3AED',
  '#475569',
  '#000000',
];

const HIGHLIGHT_COLORS = [
  'transparent',
  '#FEF08A',
  '#FFEDD5',
  '#D1FAE5',
  '#DBEAFE',
  '#FCE7F3',
];

const FONT_FAMILIES = [
  { label: 'Default Sans', value: '"Plus Jakarta Sans", "Hind Siliguri", sans-serif' },
  { label: 'Display Bold', value: '"Outfit", "Hind Siliguri", sans-serif' },
  { label: 'বাংলা (Hind)', value: '"Hind Siliguri", "Plus Jakarta Sans", sans-serif' },
  { label: 'Classic Serif', value: 'Georgia, Cambria, serif' },
  { label: 'Monospace', value: '"JetBrains Mono", monospace' },
];

const FONT_SIZES = [
  { label: '12px · Small', px: '12px' },
  { label: '14px · Normal', px: '14px' },
  { label: '16px · Medium', px: '16px' },
  { label: '20px · Large', px: '20px' },
  { label: '24px · Title', px: '24px' },
  { label: '28px · Display', px: '28px' },
];

const STARTER_SPEC_TEMPLATE = `<h2>Key Product Highlights</h2>
<ul>
  <li><strong>Build &amp; Material:</strong> Premium everyday finish built for Bangladesh weather</li>
  <li><strong>Performance:</strong> Tested before dispatch for reliable daily use</li>
  <li><strong>In the Box:</strong> Main unit, warranty card, and user guide</li>
</ul>
<h3>Technical Specifications</h3>
<table>
  <thead>
    <tr>
      <th>Feature</th>
      <th>Specification</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>Model / Series</td>
      <td>RODROW Signature Edition</td>
    </tr>
    <tr>
      <td>Warranty</td>
      <td>7-day easy replacement</td>
    </tr>
  </tbody>
</table>`;

export function RichTextEditor({ value, onChange, maxLength = 25000 }: RichTextEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const lastHtmlRef = useRef<string>('');

  const [viewMode, setViewMode] = useState<EditorViewMode>('write');
  const [blockType, setBlockType] = useState('P');
  const [fontFamily, setFontFamily] = useState(FONT_FAMILIES[0].value);
  const [fontSize, setFontSize] = useState('14px');
  const [textColor, setTextColor] = useState('#081B33');
  const [highlightColor, setHighlightColor] = useState('#FEF08A');
  const [showColorMenu, setShowColorMenu] = useState<'text' | 'highlight' | 'link' | null>(null);
  const [linkUrl, setLinkUrl] = useState('https://');
  const [linkLabel, setLinkLabel] = useState('');
  const [linkError, setLinkError] = useState('');

  const normalizedHtml = useMemo(() => sanitizeRichDescriptionHtml(value), [value]);

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const targetHtml = normalizedHtml;
    if (targetHtml !== lastHtmlRef.current) {
      el.innerHTML = targetHtml;
      lastHtmlRef.current = targetHtml;
    }
  }, [normalizedHtml, viewMode]);

  const saveSelection = () => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (editorRef.current?.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange();
    }
  };

  const restoreSelection = () => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    const range = savedRangeRef.current;
    if (!range) return;
    const sel = window.getSelection();
    if (!sel) return;
    sel.removeAllRanges();
    sel.addRange(range);
  };

  const emitChange = () => {
    const el = editorRef.current;
    if (!el) return;
    const clean = sanitizeRichDescriptionHtml(el.innerHTML);
    lastHtmlRef.current = clean;
    onChange(clean);
  };

  const exec = (command: string, commandValue?: string) => {
    if (viewMode === 'preview') setViewMode('write');
    requestAnimationFrame(() => {
      restoreSelection();
      if (command === 'hiliteColor' || command === 'foreColor' || command === 'fontName') {
        document.execCommand('styleWithCSS', false, 'true');
      }
      document.execCommand(command, false, commandValue);
      saveSelection();
      emitChange();
    });
  };

  const handleBlockChange = (tag: string) => {
    setBlockType(tag);
    exec('formatBlock', `<${tag}>`);
  };

  const handleFontFamilyChange = (family: string) => {
    setFontFamily(family);
    exec('fontName', family);
  };

  const handleFontSizeChange = (px: string) => {
    setFontSize(px);
    if (viewMode === 'preview') setViewMode('write');
    restoreSelection();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;

    if (!sel.isCollapsed) {
      document.execCommand('fontSize', false, '7');
      const fonts = editorRef.current?.querySelectorAll('font[size="7"]');
      fonts?.forEach((fontNode) => {
        const span = document.createElement('span');
        span.style.fontSize = px;
        while (fontNode.firstChild) {
          span.appendChild(fontNode.firstChild);
        }
        fontNode.parentNode?.replaceChild(span, fontNode);
      });
    } else {
      const span = document.createElement('span');
      span.style.fontSize = px;
      span.textContent = 'Text';
      const range = sel.getRangeAt(0);
      range.insertNode(span);
      const nextRange = document.createRange();
      nextRange.selectNodeContents(span);
      sel.removeAllRanges();
      sel.addRange(nextRange);
    }
    saveSelection();
    emitChange();
  };

  const handleApplyTextColor = (color: string) => {
    setTextColor(color);
    exec('foreColor', color);
    setShowColorMenu(null);
  };

  const handleApplyHighlight = (color: string) => {
    setHighlightColor(color);
    exec('hiliteColor', color);
    setShowColorMenu(null);
  };

  const insertHtmlAtCursor = (htmlSnippet: string) => {
    if (viewMode === 'preview') setViewMode('write');
    requestAnimationFrame(() => {
      restoreSelection();
      document.execCommand('insertHTML', false, htmlSnippet);
      saveSelection();
      emitChange();
    });
  };

  const handleInsertTable = () => {
    insertHtmlAtCursor(
      `<table><thead><tr><th>Specification</th><th>Details</th></tr></thead><tbody><tr><td>Material</td><td>Premium Finish</td></tr><tr><td>Warranty</td><td>7 Days Replacement</td></tr></tbody></table><p><br /></p>`,
    );
  };

  const handleInsertTemplate = () => {
    if (value.trim() && stripHtmlToText(value).length > 0) {
      insertHtmlAtCursor(`<hr />${STARTER_SPEC_TEMPLATE}`);
      return;
    }
    const clean = sanitizeRichDescriptionHtml(STARTER_SPEC_TEMPLATE);
    lastHtmlRef.current = '';
    onChange(clean);
  };

  const handlePaste = (e: ClipboardEvent<HTMLDivElement>) => {
    const htmlData = e.clipboardData.getData('text/html');
    const plainData = e.clipboardData.getData('text/plain');
    if (htmlData) {
      e.preventDefault();
      // Strip Microsoft Word conditional comments and <style>/<xml> tags before sanitizing
      const strippedWordBloat = htmlData
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
        .replace(/<xml[\s\S]*?>[\s\S]*?<\/xml>/gi, '');
      const cleanPaste = sanitizeRichDescriptionHtml(strippedWordBloat);
      if (cleanPaste) {
        document.execCommand('insertHTML', false, cleanPaste);
        saveSelection();
        emitChange();
        return;
      }
    }
    if (plainData && plainData.includes('\n')) {
      e.preventDefault();
      const formattedPlain = sanitizeRichDescriptionHtml(plainData);
      document.execCommand('insertHTML', false, formattedPlain);
      saveSelection();
      emitChange();
    }
  };

  const openLinkPopover = () => {
    saveSelection();
    const selText = window.getSelection()?.toString().trim() || '';
    setLinkLabel(selText);
    setLinkUrl('https://');
    setLinkError('');
    setShowColorMenu((prev) => (prev === 'link' ? null : 'link'));
  };

  const handleInsertLink = () => {
    const safeHref = normalizeEmbeddedHref(linkUrl);
    if (!safeHref) {
      setLinkError('Enter a valid https://, http://, or mailto: link.');
      return;
    }

    restoreSelection();
    const sel = window.getSelection();
    const hasSelectedText = Boolean(sel && !sel.isCollapsed && sel.toString().trim());

    if (hasSelectedText && !linkLabel.trim()) {
      document.execCommand('createLink', false, safeHref);
    } else {
      const text = linkLabel.trim() || safeHref;
      const anchor = document.createElement('a');
      anchor.href = safeHref;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.textContent = text;

      if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        range.deleteContents();
        range.insertNode(anchor);
        range.setStartAfter(anchor);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
      } else {
        editorRef.current?.appendChild(anchor);
      }
    }

    setShowColorMenu(null);
    setLinkError('');
    saveSelection();
    emitChange();
  };

  const btnClass =
    'h-7 min-w-[28px] px-1.5 rounded border border-transparent hover:border-slate-300 hover:bg-white text-[#081B33] inline-flex items-center justify-center transition-colors cursor-pointer';

  const currentLength = value.length;
  const wordCount = useMemo(() => {
    const txt = stripHtmlToText(value);
    return txt ? txt.split(/\s+/).filter(Boolean).length : 0;
  }, [value]);

  return (
    <div className="border border-slate-300 rounded-xl overflow-hidden bg-white shadow-xs">
      {/* Document Top Bar (Word-Style Header + View Switcher) */}
      <div className="bg-[#081B33] text-white px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold">
          <FileText className="w-4 h-4 text-[#FF5500]" />
          <span>Product Document Studio</span>
          <span className="hidden sm:inline text-[11px] font-normal text-white/60">
            · What you style here matches customer view 1:1
          </span>
        </div>

        <div className="flex items-center gap-1 bg-white/10 p-0.5 rounded-lg text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => setViewMode('write')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
              viewMode === 'write' ? 'bg-white text-[#081B33]' : 'text-white/80 hover:text-white'
            }`}
          >
            <FileText className="w-3 h-3" />
            <span>Write</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('split')}
            className={`hidden md:inline-flex items-center gap-1 px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
              viewMode === 'split' ? 'bg-white text-[#081B33]' : 'text-white/80 hover:text-white'
            }`}
          >
            <Columns2 className="w-3 h-3" />
            <span>Split Preview</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('preview')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
              viewMode === 'preview' ? 'bg-[#FF5500] text-white' : 'text-white/80 hover:text-white'
            }`}
          >
            <Eye className="w-3 h-3" />
            <span>Customer View</span>
          </button>
        </div>
      </div>

      {/* MS Word Style Ribbon Toolbar */}
      {viewMode !== 'preview' && (
        <div className="bg-slate-50 border-b border-slate-200 px-2.5 py-2 space-y-2">
          <div className="flex flex-wrap items-center gap-1">
            {/* History */}
            <div className="inline-flex items-center gap-0.5 pr-1.5 border-r border-slate-200">
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('undo')} title="Undo" className={btnClass}>
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('redo')} title="Redo" className={btnClass}>
                <Redo2 className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Font & Size Controls */}
            <div className="inline-flex flex-wrap items-center gap-1 pr-1.5 border-r border-slate-200">
              <select
                aria-label="Text style"
                value={blockType}
                onMouseDown={saveSelection}
                onChange={(e) => handleBlockChange(e.target.value)}
                className="h-7 px-2 text-[11px] font-medium border border-slate-300 rounded bg-white text-[#081B33]"
              >
                <option value="P">Normal Text</option>
                <option value="H1">Title (H1)</option>
                <option value="H2">Heading 1 (H2)</option>
                <option value="H3">Heading 2 (H3)</option>
                <option value="H4">Subheading</option>
              </select>

              <select
                aria-label="Font family"
                value={fontFamily}
                onMouseDown={saveSelection}
                onChange={(e) => handleFontFamilyChange(e.target.value)}
                className="h-7 px-2 text-[11px] font-medium border border-slate-300 rounded bg-white text-[#081B33]"
              >
                {FONT_FAMILIES.map((ff) => (
                  <option key={ff.label} value={ff.value}>
                    {ff.label}
                  </option>
                ))}
              </select>

              <select
                aria-label="Font size"
                value={fontSize}
                onMouseDown={saveSelection}
                onChange={(e) => handleFontSizeChange(e.target.value)}
                className="h-7 px-2 text-[11px] font-medium border border-slate-300 rounded bg-white text-[#081B33]"
              >
                {FONT_SIZES.map((sz) => (
                  <option key={sz.px} value={sz.px}>
                    {sz.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Character Formatting */}
            <div className="inline-flex items-center gap-0.5 pr-1.5 border-r border-slate-200">
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('bold')} title="Bold" className={btnClass}>
                <Bold className="w-3.5 h-3.5" />
              </button>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('italic')} title="Italic" className={btnClass}>
                <Italic className="w-3.5 h-3.5" />
              </button>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('underline')} title="Underline" className={btnClass}>
                <Underline className="w-3.5 h-3.5" />
              </button>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('strikeThrough')} title="Strikethrough" className={btnClass}>
                <Strikethrough className="w-3.5 h-3.5" />
              </button>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('subscript')} title="Subscript" className={btnClass}>
                <Subscript className="w-3.5 h-3.5" />
              </button>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('superscript')} title="Superscript" className={btnClass}>
                <Superscript className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Colors */}
            <div className="inline-flex items-center gap-0.5 pr-1.5 border-r border-slate-200">
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  saveSelection();
                }}
                onClick={() => setShowColorMenu((prev) => (prev === 'text' ? null : 'text'))}
                title="Text Color"
                className={`${btnClass} gap-1`}
              >
                <Palette className="w-3.5 h-3.5" />
                <span className="w-2.5 h-2.5 rounded-xs border border-slate-300" style={{ backgroundColor: textColor }} />
              </button>

              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  saveSelection();
                }}
                onClick={() => setShowColorMenu((prev) => (prev === 'highlight' ? null : 'highlight'))}
                title="Highlight Color"
                className={`${btnClass} gap-1`}
              >
                <Highlighter className="w-3.5 h-3.5" />
                <span className="w-2.5 h-2.5 rounded-xs border border-slate-300" style={{ backgroundColor: highlightColor }} />
              </button>
            </div>

            {/* Alignment & Paragraph */}
            <div className="inline-flex items-center gap-0.5 pr-1.5 border-r border-slate-200">
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('justifyLeft')} title="Align Left" className={btnClass}>
                <AlignLeft className="w-3.5 h-3.5" />
              </button>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('justifyCenter')} title="Align Center" className={btnClass}>
                <AlignCenter className="w-3.5 h-3.5" />
              </button>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('justifyRight')} title="Align Right" className={btnClass}>
                <AlignRight className="w-3.5 h-3.5" />
              </button>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('justifyFull')} title="Justify" className={btnClass}>
                <AlignJustify className="w-3.5 h-3.5" />
              </button>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('insertUnorderedList')} title="Bullet List" className={btnClass}>
                <List className="w-3.5 h-3.5" />
              </button>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('insertOrderedList')} title="Numbered List" className={btnClass}>
                <ListOrdered className="w-3.5 h-3.5" />
              </button>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('outdent')} title="Decrease Indent" className={btnClass}>
                <Outdent className="w-3.5 h-3.5" />
              </button>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('indent')} title="Increase Indent" className={btnClass}>
                <Indent className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Insert & Cleanup */}
            <div className="inline-flex flex-wrap items-center gap-0.5">
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('formatBlock', '<BLOCKQUOTE>')} title="Callout Box" className={btnClass}>
                <Quote className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleInsertTable}
                title="Insert Specification Table"
                className={`${btnClass} gap-1 text-[11px] font-semibold px-2`}
              >
                <Table2 className="w-3.5 h-3.5 text-[#081B33]" />
                <span>Table</span>
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insertHtmlAtCursor('<hr /><p><br /></p>')}
                title="Insert Divider Line"
                className={btnClass}
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={openLinkPopover}
                title="Insert Embedded Link"
                className={`${btnClass} gap-1 text-[11px] font-semibold px-2`}
              >
                <LinkIcon className="w-3.5 h-3.5 text-[#FF5500]" />
                <span>Link</span>
              </button>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('unlink')} title="Remove Link" className={btnClass}>
                <Unlink className="w-3.5 h-3.5" />
              </button>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('removeFormat')} title="Clear Formatting" className={btnClass}>
                <Eraser className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleInsertTemplate}
                title="Insert Ready Product Spec Template"
                className="h-7 px-2 rounded border border-orange-200 bg-orange-50 hover:bg-orange-100 text-[#FF5500] inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
              >
                <LayoutTemplate className="w-3.5 h-3.5" />
                <span>Template</span>
              </button>
            </div>
          </div>

          {/* Inline Sub-panel for Text Color / Highlight / Embedded Link */}
          {showColorMenu === 'text' && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-slate-200 text-[11px]">
              <span className="font-semibold text-slate-600 mr-1">Text Color:</span>
              {TEXT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleApplyTextColor(c)}
                  className="w-5 h-5 rounded border border-slate-300 cursor-pointer"
                  style={{ backgroundColor: c }}
                  aria-label={`Set text color ${c}`}
                />
              ))}
              <label className="inline-flex items-center gap-1 ml-1 text-slate-600 cursor-pointer">
                <span>Custom</span>
                <input
                  type="color"
                  value={textColor}
                  onChange={(e) => handleApplyTextColor(e.target.value)}
                  className="w-6 h-6 p-0 border-0 bg-transparent cursor-pointer"
                />
              </label>
            </div>
          )}

          {showColorMenu === 'highlight' && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-slate-200 text-[11px]">
              <span className="font-semibold text-slate-600 mr-1">Highlight:</span>
              {HIGHLIGHT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleApplyHighlight(c)}
                  className="w-5 h-5 rounded border border-slate-300 cursor-pointer"
                  style={{ backgroundColor: c === 'transparent' ? '#ffffff' : c }}
                  aria-label={`Set highlight color ${c}`}
                >
                  {c === 'transparent' ? '×' : ''}
                </button>
              ))}
            </div>
          )}

          {showColorMenu === 'link' && (
            <div className="pt-1.5 border-t border-slate-200 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={linkLabel}
                  onChange={(e) => setLinkLabel(e.target.value)}
                  placeholder="Display text (optional)"
                  className="h-8 px-2.5 text-xs border border-slate-300 rounded bg-white flex-1 min-w-[140px]"
                />
                <input
                  type="url"
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  placeholder="https://example.com"
                  className="h-8 px-2.5 text-xs font-mono border border-slate-300 rounded bg-white flex-[2] min-w-[180px]"
                />
                <button
                  type="button"
                  onClick={handleInsertLink}
                  className="h-8 px-3 rounded bg-[#FF5500] text-white text-xs font-semibold cursor-pointer"
                >
                  Insert Link
                </button>
                <button
                  type="button"
                  onClick={() => setShowColorMenu(null)}
                  className="h-8 px-2.5 rounded border border-slate-300 text-xs text-slate-600 cursor-pointer"
                >
                  Close
                </button>
              </div>
              {linkError && <p className="text-[11px] text-red-600">{linkError}</p>}
            </div>
          )}
        </div>
      )}

      {/* Document Body: Write Sheet / Split View / Exact Customer Storefront Preview */}
      <div
        className={`bg-slate-100/75 p-3 sm:p-4 ${
          viewMode === 'split' ? 'grid grid-cols-1 md:grid-cols-2 gap-3' : ''
        }`}
      >
        {viewMode !== 'preview' && (
          <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden flex flex-col">
            <div className="px-3.5 py-1.5 border-b border-slate-100 bg-slate-50/70 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Document Editor (MS Word Style)
            </div>
            <div
              ref={editorRef}
              contentEditable
              suppressContentEditableWarning
              onInput={emitChange}
              onPaste={handlePaste}
              onBlur={() => {
                saveSelection();
                emitChange();
              }}
              onKeyUp={saveSelection}
              onMouseUp={saveSelection}
              className="rich-description min-h-[240px] max-h-[420px] overflow-y-auto px-4 sm:px-5 py-4 text-sm text-[#081B33] leading-relaxed focus:outline-none"
              aria-label="Product rich description editor"
            />
          </div>
        )}

        {(viewMode === 'preview' || viewMode === 'split') && (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
            <div className="px-4 py-2 border-b border-slate-100 bg-orange-50/50 flex items-center justify-between text-[11px]">
              <span className="font-bold text-[#081B33]">Customer Storefront Preview</span>
              <span className="text-[#FF5500] font-semibold">Exact Product Page Style</span>
            </div>
            {normalizedHtml ? (
              <div
                className="p-4 sm:p-6 rich-description text-sm text-[#081B33] leading-relaxed min-h-[240px] max-h-[420px] overflow-y-auto"
                dangerouslySetInnerHTML={{ __html: normalizedHtml }}
              />
            ) : (
              <div className="p-6 text-xs text-slate-400 min-h-[240px] flex items-center justify-center">
                Nothing written yet. Switch to Write or click Template to design your product details.
              </div>
            )}
          </div>
        )}
      </div>

      {/* Document Status Footer */}
      <div className="bg-slate-50 border-t border-slate-200 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <span>Supports MS Word paste, headings, fonts, tables, lists, colors &amp; exact storefront preview</span>
        <span className={`font-mono tabular-nums ${currentLength > maxLength ? 'text-red-600 font-semibold' : ''}`}>
          {wordCount} words · {currentLength.toLocaleString()} / {maxLength.toLocaleString()} chars
        </span>
      </div>
    </div>
  );
}
