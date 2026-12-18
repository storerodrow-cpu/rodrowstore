import { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Eraser,
  Highlighter,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Palette,
  Quote,
  Redo2,
  Strikethrough,
  Underline,
  Undo2,
  Unlink,
} from 'lucide-react';
import { normalizeEmbeddedHref, sanitizeRichDescriptionHtml } from '../lib/sanitizeHtml';

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  maxLength?: number;
}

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

const FONT_SIZES = [
  { label: 'Small (12px)', px: '12px' },
  { label: 'Normal (14px)', px: '14px' },
  { label: 'Medium (16px)', px: '16px' },
  { label: 'Large (20px)', px: '20px' },
  { label: 'Heading (24px)', px: '24px' },
  { label: 'Hero (28px)', px: '28px' },
];

export function RichTextEditor({ value, onChange, maxLength = 25000 }: RichTextEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const lastHtmlRef = useRef<string>('');

  const [blockType, setBlockType] = useState('P');
  const [fontSize, setFontSize] = useState('14px');
  const [textColor, setTextColor] = useState('#081B33');
  const [highlightColor, setHighlightColor] = useState('#FEF08A');
  const [showColorMenu, setShowColorMenu] = useState<'text' | 'highlight' | 'link' | null>(null);
  const [linkUrl, setLinkUrl] = useState('https://');
  const [linkLabel, setLinkLabel] = useState('');
  const [linkError, setLinkError] = useState('');

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (value !== lastHtmlRef.current) {
      el.innerHTML = value || '';
      lastHtmlRef.current = value || '';
    }
  }, [value]);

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
    restoreSelection();
    document.execCommand(command, false, commandValue);
    saveSelection();
    emitChange();
  };

  const handleBlockChange = (tag: string) => {
    setBlockType(tag);
    exec('formatBlock', `<${tag}>`);
  };

  const handleFontSizeChange = (px: string) => {
    setFontSize(px);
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
      span.appendChild(document.createTextNode('\u200B'));
      const range = sel.getRangeAt(0);
      range.insertNode(span);
      range.setStart(span.firstChild!, 1);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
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

  return (
    <div className="border border-slate-300 rounded-xl overflow-hidden bg-white">
      {/* MS Word Style Ribbon Toolbar */}
      <div className="bg-slate-50 border-b border-slate-200 px-2.5 py-2 space-y-1.5">
        <div className="flex flex-wrap items-center gap-1">
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('undo')} title="Undo" className={btnClass}>
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('redo')} title="Redo" className={btnClass}>
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <span className="w-px h-5 bg-slate-300 mx-0.5" />

          <select
            aria-label="Text style"
            value={blockType}
            onMouseDown={saveSelection}
            onChange={(e) => handleBlockChange(e.target.value)}
            className="h-7 px-2 text-[11px] font-medium border border-slate-300 rounded bg-white text-[#081B33]"
          >
            <option value="P">Normal</option>
            <option value="H2">Heading 1</option>
            <option value="H3">Heading 2</option>
            <option value="H4">Subheading</option>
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

          <span className="w-px h-5 bg-slate-300 mx-0.5" />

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

          <span className="w-px h-5 bg-slate-300 mx-0.5" />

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

          <span className="w-px h-5 bg-slate-300 mx-0.5" />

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

          <span className="w-px h-5 bg-slate-300 mx-0.5" />

          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('insertUnorderedList')} title="Bullet List" className={btnClass}>
            <List className="w-3.5 h-3.5" />
          </button>
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('insertOrderedList')} title="Numbered List" className={btnClass}>
            <ListOrdered className="w-3.5 h-3.5" />
          </button>
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('formatBlock', '<BLOCKQUOTE>')} title="Callout Quote" className={btnClass}>
            <Quote className="w-3.5 h-3.5" />
          </button>

          <span className="w-px h-5 bg-slate-300 mx-0.5" />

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

      {/* Document Editable Canvas */}
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        onInput={emitChange}
        onBlur={() => {
          saveSelection();
          emitChange();
        }}
        onKeyUp={saveSelection}
        onMouseUp={saveSelection}
        className="rich-description min-h-[200px] max-h-[380px] overflow-y-auto px-4 py-3 text-sm text-[#081B33] leading-relaxed focus:outline-none"
        aria-label="Product rich description editor"
      />

      <div className="bg-slate-50 border-t border-slate-200 px-3 py-1.5 flex items-center justify-between text-[11px] text-slate-500">
        <span>Supports headings, bold/underline, font sizes, colors, lists, alignment &amp; links</span>
        <span className={`font-mono ${currentLength > maxLength ? 'text-red-600 font-semibold' : ''}`}>
          {currentLength.toLocaleString()} / {maxLength.toLocaleString()}
        </span>
      </div>
    </div>
  );
}
