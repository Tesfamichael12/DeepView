// Markdown for the documents Gemini puts in the panel (show_in_panel).
// marked turns it into HTML; DOMPurify then removes anything unsafe. Both are
// bundled under lib/vendor, because an extension may not load remote code.
//
// The model's text can carry wording from the page it read, so it is treated
// as untrusted: no images (an image URL is a way to leak data to a server the
// page chose), no forms, frames, media or inline styles, and links open in a
// new tab.

import { Marked } from './vendor/marked.esm.js';
import DOMPurify from './vendor/purify.es.js';

const escapeHtml = (text) =>
  String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Raw HTML in the Markdown is shown as text, never parsed: the model has no
// reason to write HTML, and this way an <img onerror=…> never even reaches
// the sanitizer (which would otherwise trip the panel's CSP while parsing it).
const marked = new Marked({
  gfm: true,
  breaks: false,
  renderer: {
    html: (token) => escapeHtml(token.text),
  },
});

const purify = DOMPurify(window);
purify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') {
    const href = node.getAttribute('href') || '';
    if (!/^(https?:\/\/|mailto:)/i.test(href)) {
      node.removeAttribute('href'); // relative or odd links lead nowhere useful from the panel
    } else {
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer');
    }
  }
});

const CONFIG = {
  USE_PROFILES: { html: true },
  FORBID_TAGS: ['img', 'picture', 'source', 'video', 'audio', 'iframe', 'form', 'input', 'button', 'select', 'textarea', 'style', 'link', 'meta'],
  FORBID_ATTR: ['style', 'class', 'id', 'srcset'],
};

export function renderMarkdown(markdown) {
  return purify.sanitize(marked.parse(String(markdown ?? '')), CONFIG);
}
