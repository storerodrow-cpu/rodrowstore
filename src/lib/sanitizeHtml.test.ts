import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  isSafeEmbeddedHref,
  normalizeEmbeddedHref,
  sanitizeSafeCssStyle,
  stripHtmlToText,
} from './sanitizeHtml.ts';

describe('Rich Text Sanitization Helpers', () => {
  it('validates and normalizes safe embedded links while blocking javascript/data schemes', () => {
    assert.equal(isSafeEmbeddedHref('https://rodrow.com/guide'), true);
    assert.equal(isSafeEmbeddedHref('mailto:support@rodrow.com'), true);
    assert.equal(isSafeEmbeddedHref('/shop'), true);
    assert.equal(isSafeEmbeddedHref('javascript:alert(1)'), false);
    assert.equal(isSafeEmbeddedHref('data:text/html,<script>alert(1)</script>'), false);

    assert.equal(normalizeEmbeddedHref('rodrow.com/warranty'), 'https://rodrow.com/warranty');
    assert.equal(normalizeEmbeddedHref('javascript:alert(1)'), null);
  });

  it('scrubs inline CSS to allow safe Word-style typography and reject unsafe rules', () => {
    assert.equal(
      sanitizeSafeCssStyle('color: #FF5500; font-size: 20px; position: fixed; background-image: url(https://evil.test/x);'),
      'color: #FF5500; font-size: 20px',
    );
    assert.equal(
      sanitizeSafeCssStyle('background-color: #FEF08A; text-align: center; font-family: Georgia, serif; margin-left: 24px;'),
      'background-color: #FEF08A; text-align: center; font-family: Georgia, serif; margin-left: 24px',
    );
    assert.equal(sanitizeSafeCssStyle('color: expression(alert(1))'), '');
  });

  it('strips rich HTML formatting cleanly to plain text for SEO and summaries', () => {
    const plain = stripHtmlToText('<h2>Key Features</h2><ul><li>Water-resistant &amp; durable</li><li><strong>1 Year</strong> Warranty</li></ul>');
    assert.equal(plain, 'Key Features Water-resistant & durable 1 Year Warranty');
  });
});
