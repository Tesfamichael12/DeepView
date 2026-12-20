// DeepView page agent.
//
// Injected on demand (never ahead of time) into every frame of the tab being
// read or controlled, in the extension's isolated world. It does two jobs:
//   1. snapshot(): turn the live DOM into a compact outline in which every
//      interactive element carries a numeric ref, e.g. `[12] button "Sign in"`.
//   2. act on a ref: click, type, select, press keys, scroll, highlight.
//
// Every string taken from the page is collapsed onto one line before it is
// emitted, so page text can never forge a line that looks like `[12] ...`.
(() => {
  if (globalThis.__deepview) return;

  const OVERLAY_ID = '__deepview_overlay__';
  const NAME_LIMIT = 100;
  const TEXT_LIMIT = 500;
  const MAX_LINES = 6000;
  const SKIP = Symbol('skip');

  const SKIP_TAGS = new Set([
    'script', 'style', 'noscript', 'template', 'head', 'meta', 'link', 'base', 'title',
    'svg', 'source', 'track', 'param', 'object', 'embed', 'datalist', 'colgroup', 'col',
    'wbr', 'map', 'area', 'option', 'optgroup',
  ]);
  const ROLE_KINDS = new Set([
    'button', 'link', 'checkbox', 'radio', 'tab', 'menuitem', 'menuitemcheckbox',
    'menuitemradio', 'option', 'switch', 'combobox', 'textbox', 'searchbox', 'slider',
    'spinbutton', 'treeitem',
  ]);
  const CONTAINER_TAGS = {
    nav: 'nav', main: 'main', header: 'header', footer: 'footer', aside: 'aside',
    form: 'form', dialog: 'dialog', fieldset: 'group', table: 'table', ul: 'list',
    ol: 'list', menu: 'list',
  };
  const CONTAINER_ROLES = new Set([
    'dialog', 'alertdialog', 'navigation', 'menu', 'menubar', 'tablist', 'listbox',
    'toolbar', 'search', 'banner', 'main', 'form', 'radiogroup', 'tree', 'grid',
    'region', 'group', 'alert', 'status',
  ]);
  const INTERACTIVE_SELECTOR =
    'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],' +
    '[role=link],[role=checkbox],[role=radio],[role=tab],[role=menuitem],[role=option],' +
    '[role=switch],[role=combobox],[role=textbox],[onclick],[contenteditable=""],' +
    '[contenteditable=true]';

  const collapse = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
  const quote = (s) => '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---- refs -------------------------------------------------------------
  // An element keeps its ref for as long as it lives, so refs from an earlier
  // snapshot stay valid until the element is removed or the page navigates.
  // A new document numbers its refs from where the panel's previous pages
  // left off (refStart), so a ref from before a navigation or reload is
  // unknown here instead of meaning whichever element now has that number.
  let nextRef = 1;
  const refByEl = new WeakMap();
  const elByRef = new Map();

  function refFor(el) {
    let id = refByEl.get(el);
    if (!id) {
      id = nextRef++;
      refByEl.set(el, id);
      elByRef.set(id, new WeakRef(el));
    }
    return id;
  }

  function resolve(ref) {
    const id = Number(ref);
    const el = elByRef.get(id)?.deref();
    if (!el) {
      throw new Error(
        `No element with ref ${ref} on this page. The page may have changed; take a new snapshot.`
      );
    }
    if (!el.isConnected) {
      throw new Error(`Element ${ref} was removed from the page. Take a new snapshot.`);
    }
    return el;
  }

  function pruneRefs() {
    for (const [id, weak] of elByRef) if (!weak.deref()) elByRef.delete(id);
  }

  // ---- reading helpers --------------------------------------------------
  function shadowRootOf(el) {
    if (el.shadowRoot) return el.shadowRoot;
    if (!el.localName.includes('-')) return null;
    try {
      return globalThis.chrome?.dom?.openOrClosedShadowRoot?.(el) || null;
    } catch {
      return null;
    }
  }

  // Visible-ish text of a subtree, without the contents of nested controls.
  function textOf(root, limit = 160) {
    let out = '';
    let lastParent = null;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode(node) {
        if (node.nodeType !== 1) return NodeFilter.FILTER_ACCEPT;
        const tag = node.localName;
        return tag === 'script' || tag === 'style' || tag === 'select' || tag === 'textarea' ||
          tag === 'noscript' || tag === 'template'
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_SKIP;
      },
    });
    while (out.length < limit * 2 && walker.nextNode()) {
      const node = walker.currentNode;
      if (lastParent && node.parentNode !== lastParent) out += ' ';
      out += node.nodeValue;
      lastParent = node.parentNode;
    }
    return collapse(out);
  }

  function isSecretField(el) {
    const type = (el.getAttribute('type') || '').toLowerCase();
    const autocomplete = (el.getAttribute('autocomplete') || '').toLowerCase();
    const hay = [el.getAttribute('name'), el.id, el.getAttribute('placeholder'),
      el.getAttribute('aria-label'), autocomplete].filter(Boolean).join(' ').toLowerCase();
    const password = type === 'password' || /password|one-time-code/.test(autocomplete);
    const payment = /(^|\s)cc-/.test(autocomplete) ||
      /card.?(number|num|no)\b|cardnumber|\bcvv|\bcvc|\bcsc\b|security.?code|\biban\b|routing|account.?num|\bssn\b|social.?sec/.test(hay);
    return { password, payment };
  }

  function accName(el, tag, kind) {
    let name = el.getAttribute('aria-label') || '';
    if (!name) {
      const ids = el.getAttribute('aria-labelledby');
      if (ids) {
        const root = el.getRootNode();
        name = ids.split(/\s+/).map((id) => root.getElementById?.(id)?.textContent || '').join(' ');
      }
    }
    const isField = tag === 'input' || tag === 'select' || tag === 'textarea';
    if (!collapse(name) && isField) {
      if (kind === 'button') name = el.value || '';
      if (!name && el.labels?.length) name = [...el.labels].map((l) => textOf(l)).join(' ');
      if (!collapse(name)) {
        name = el.getAttribute('placeholder') || el.getAttribute('title') ||
          el.getAttribute('name') || '';
      }
    }
    if (!collapse(name) && !isField && kind !== 'editable') {
      name = textOf(el);
      if (!name) {
        const sr = shadowRootOf(el);
        if (sr) name = textOf(sr);
      }
    }
    if (!collapse(name)) {
      name = el.querySelector?.('img[alt]:not([alt=""])')?.getAttribute('alt') ||
        el.querySelector?.('svg title')?.textContent ||
        el.querySelector?.('[aria-label]')?.getAttribute('aria-label') ||
        el.getAttribute('title') ||
        el.querySelector?.('[title]')?.getAttribute('title') || '';
    }
    return clip(collapse(name), NAME_LIMIT);
  }

  function hasClickSignal(el) {
    if (el.hasAttribute('onclick')) return true;
    const jsaction = el.getAttribute('jsaction');
    if (jsaction && jsaction.includes('click')) return true;
    const tabindex = el.getAttribute('tabindex');
    return tabindex !== null && Number(tabindex) >= 0;
  }

  // Returns null (not interactive), SKIP (ignore the element), or
  // { kind, weak }. "weak" marks elements found only through cursor:pointer.
  function kindOf(el, tag, cs, parentPointer) {
    switch (tag) {
      case 'a':
        if (el.hasAttribute('href')) return { kind: 'link' };
        break;
      case 'button':
        return { kind: 'button' };
      case 'input': {
        const type = (el.getAttribute('type') || 'text').toLowerCase();
        if (type === 'hidden') return SKIP;
        if (type === 'checkbox' || type === 'radio') return { kind: type };
        if (type === 'button' || type === 'submit' || type === 'reset' || type === 'image') {
          return { kind: 'button' };
        }
        return { kind: 'input' };
      }
      case 'select':
        return { kind: 'select' };
      case 'textarea':
        return { kind: 'textarea' };
      case 'summary':
        return { kind: 'summary' };
      case 'video':
      case 'audio':
        return { kind: tag };
    }
    const role = el.getAttribute('role');
    if (role && ROLE_KINDS.has(role)) return { kind: role };
    if (el.isContentEditable && !el.parentElement?.isContentEditable) return { kind: 'editable' };
    if (hasClickSignal(el)) return { kind: 'clickable' };
    if (cs.cursor === 'pointer' && !parentPointer && tag !== 'body' && tag !== 'html' && tag !== 'label') {
      return { kind: 'clickable', weak: true };
    }
    return null;
  }

  function describe(el, kind, headingKind) {
    const tag = el.localName;
    const parts = [];
    // Page-controlled, so reduced to a plain word (see the header comment).
    const type = (el.getAttribute('type') || 'text').toLowerCase().replace(/[^a-z0-9-]/g, '') || 'text';
    parts.push(kind === 'input' ? `input[${type}]` : kind);

    const name = accName(el, tag, kind);
    if (name) parts.push(quote(name));
    if (headingKind && /^h[1-6]$/.test(headingKind)) parts.push(`(${headingKind})`);

    if (kind === 'checkbox' || kind === 'radio' || kind === 'switch' ||
        kind === 'menuitemcheckbox' || kind === 'menuitemradio') {
      const checked = tag === 'input' ? el.checked : el.getAttribute('aria-checked') === 'true';
      parts.push(checked ? 'checked' : 'unchecked');
    }
    if (kind === 'input' || kind === 'textarea') {
      const secret = isSecretField(el);
      const value = el.value || '';
      if (secret.password || secret.payment) {
        parts.push(value ? `value=(hidden, ${value.length} chars)` : 'value=""');
      } else {
        parts.push(`value=${quote(clip(collapse(value), 80))}`);
      }
      const placeholder = collapse(el.getAttribute('placeholder'));
      if (placeholder && placeholder !== name) parts.push(`placeholder=${quote(clip(placeholder, 60))}`);
    }
    if (kind === 'editable' || kind === 'textbox' || kind === 'searchbox' || kind === 'combobox') {
      if (tag !== 'input' && tag !== 'textarea') {
        parts.push(`value=${quote(clip(collapse(el.textContent), 80))}`);
      }
    }
    if (kind === 'select' && tag === 'select') {
      const options = [...el.options];
      const selected = options.filter((o) => o.selected).map((o) => clip(collapse(o.label), 70));
      parts.push(`selected=${quote(selected.join(', '))}`);
      const shown = options.slice(0, 15).map((o) => quote(clip(collapse(o.label), 70)));
      const more = options.length > 15 ? `, +${options.length - 15} more` : '';
      parts.push(`options=[${shown.join(', ')}${more}]`);
    }
    if (kind === 'link') {
      const raw = el.getAttribute('href') || '';
      if (raw && !/^javascript:/i.test(raw)) {
        let href = raw;
        try {
          const url = new URL(raw, location.href);
          href = url.origin === location.origin ? url.pathname + url.search + url.hash : url.href;
        } catch { /* keep the raw value */ }
        parts.push(`href=${clip(href.replace(/\s/g, ''), 100)}`);
      }
    }
    const expanded = el.getAttribute('aria-expanded');
    if (expanded === 'true') parts.push('expanded');
    if (expanded === 'false') parts.push('collapsed');
    if (el.getAttribute('aria-selected') === 'true') parts.push('selected');
    if (el.getAttribute('aria-pressed') === 'true') parts.push('pressed');
    if (el.hasAttribute('aria-current') && el.getAttribute('aria-current') !== 'false') parts.push('current');
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') parts.push('disabled');
    if (el.readOnly) parts.push('readonly');
    if (el.required) parts.push('required');
    if (!name) {
      const hint = el.id || el.getAttribute('data-testid') || el.getAttribute('name');
      parts.push(hint ? `(unlabeled, id=${clip(collapse(hint), 40)})` : '(unlabeled)');
    }
    return parts.join(' ');
  }

  function containerLabel(el, tag) {
    const role = el.getAttribute('role');
    let type = CONTAINER_TAGS[tag];
    if (role && CONTAINER_ROLES.has(role)) type = role;
    const labelled = el.hasAttribute('aria-label') || el.hasAttribute('aria-labelledby');
    if (!type && tag === 'section' && labelled) type = 'region';
    if (!type) return null;
    if ((type === 'region' || type === 'group') && !labelled && tag !== 'fieldset') return null;

    let name = el.getAttribute('aria-label') || '';
    if (!name) {
      const ids = el.getAttribute('aria-labelledby');
      if (ids) name = ids.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' ');
    }
    if (!name && tag === 'fieldset') name = el.querySelector(':scope > legend')?.textContent || '';
    if (!name && tag === 'form') name = el.getAttribute('name') || '';
    name = clip(collapse(name), 60);
    return name ? `${type} ${quote(name)}` : type;
  }

  // ---- frame handshake --------------------------------------------------
  // Chrome gives a content script no way to learn the frame id behind an
  // <iframe> element. So each frame hands its child frames a random token by
  // postMessage; a child reports the token it was given, and the extension
  // (which does know every frame id) joins the two.
  const tokenByFrameEl = new WeakMap();
  let ownToken = null;
  let waitedForToken = false;

  addEventListener('message', (event) => {
    const token = event.data?.__deepviewFrame;
    if (typeof token === 'string' && window.parent !== window && event.source === window.parent) {
      ownToken = token;
    }
  });

  function tokenFor(frameEl) {
    let token = tokenByFrameEl.get(frameEl);
    if (!token) {
      token = Math.random().toString(36).slice(2, 12);
      tokenByFrameEl.set(frameEl, token);
    }
    try {
      frameEl.contentWindow?.postMessage({ __deepviewFrame: token }, '*');
    } catch { /* frame is gone */ }
    return token;
  }

  // ---- snapshot ---------------------------------------------------------
  async function snapshot({ scope = 'full', refStart = 1 } = {}) {
    if (nextRef === 1 && refStart > 1) nextRef = Math.floor(refStart);
    pruneRefs();
    for (const frameEl of document.querySelectorAll('iframe, frame')) tokenFor(frameEl);
    if (window.parent !== window && !ownToken && !waitedForToken) {
      // Give the parent frame a moment to deliver our token (first snapshot only).
      waitedForToken = true;
      for (let i = 0; i < 10 && !ownToken; i++) await sleep(25);
    }
    const viewportOnly = scope === 'viewport';
    const vw = innerWidth;
    const vh = innerHeight;
    const lines = [];
    const pending = []; // structural containers whose header is not printed yet
    let depth = 0;
    let buf = '';
    let interactive = 0;
    let truncated = false;
    let modal = null;
    const skippedFrames = [];

    const pad = (d) => '  '.repeat(Math.min(d, 6));
    const emit = (line) => {
      if (lines.length >= MAX_LINES) {
        truncated = true;
        return;
      }
      for (const c of pending) {
        if (!c.done) {
          lines.push(pad(c.depth) + c.label + ':');
          c.done = true;
        }
      }
      lines.push(pad(depth) + line);
    };
    const flush = (kind) => {
      // Drop cell separators left dangling by cells that held only controls.
      const text = collapse(buf).replace(/^(\|\s*)+|(\s*\|)+$/g, '').trim();
      buf = '';
      if (text) emit(`${kind || 'text'} ${clip(text, TEXT_LIMIT)}`);
    };
    const rectInView = (r) =>
      r.bottom > 0 && r.right > 0 && r.top < vh && r.left < vw && (r.width > 0 || r.height > 0);

    function walkChildren(el, ctx) {
      const sr = shadowRootOf(el);
      let kids = el.childNodes;
      if (sr) {
        kids = sr.childNodes;
      } else if (el.localName === 'slot') {
        const assigned = el.assignedNodes({ flatten: true });
        if (assigned.length) kids = assigned;
      }
      for (let i = 0; i < kids.length && !truncated; i++) walk(kids[i], ctx);
    }

    function walk(node, ctx) {
      if (node.nodeType === 3) {
        if (!ctx.hidden && ctx.view && node.nodeValue) buf += node.nodeValue;
        return;
      }
      if (node.nodeType !== 1) return;
      const el = node;
      const tag = el.localName;
      if (el.id === OVERLAY_ID) return;
      if (SKIP_TAGS.has(tag)) {
        if (tag === 'svg' && !ctx.hidden && ctx.view) {
          const label = collapse(el.getAttribute('aria-label') || el.querySelector(':scope > title')?.textContent);
          if (label) buf += ` [image: ${clip(label, 80)}] `;
        }
        return;
      }

      const cs = getComputedStyle(el);
      const display = cs.display;
      if (display === 'none') return;
      if (display !== 'contents' && !el.checkVisibility()) return;
      if (cs.opacity === '0' && tag !== 'input') return;
      if (tag === 'br') {
        buf += ' ';
        return;
      }

      const hidden = cs.visibility !== 'visible';
      const rect = display === 'contents' ? null : el.getBoundingClientRect();
      const view = !viewportOnly || (rect ? rectInView(rect) : ctx.view);
      const pointer = cs.cursor === 'pointer';
      const block = !(display.startsWith('inline') || display === 'contents' || display === 'table-cell');

      if (tag === 'img') {
        const alt = collapse(el.getAttribute('alt'));
        if (alt && !hidden && view) buf += ` [image: ${clip(alt, 80)}] `;
        return;
      }
      if (tag === 'iframe' || tag === 'frame') {
        flush(ctx.kind);
        const token = tokenFor(el);
        if (!hidden && view && rect && rect.width >= 30 && rect.height >= 30) {
          const title = clip(collapse(el.getAttribute('title') || el.getAttribute('name')), 60);
          emit(`iframe#${token}${title ? ' ' + quote(title) : ''}`);
        } else {
          skippedFrames.push(token);
        }
        return;
      }
      if (tag === 'canvas') {
        if (!hidden && view && rect && rect.width >= 200 && rect.height >= 150) {
          flush(ctx.kind);
          emit('canvas (drawn content, not readable as text; rely on the screenshots)');
        }
        return;
      }

      const found = kindOf(el, tag, cs, ctx.pointer);
      if (found === SKIP) return;
      if (found) {
        const kind = found.kind;
        const sized = rect && (rect.width > 0 || rect.height > 0 || tag === 'input');
        const shown = !hidden && view && sized;
        const nested = kind !== 'button' && kind !== 'input' && kind !== 'select' &&
          kind !== 'textarea' && kind !== 'checkbox' && kind !== 'radio' && kind !== 'editable' &&
          !!el.querySelector(INTERACTIVE_SELECTOR);
        const leaf = !nested && !(found.weak && textOf(el, 260).length > 240);

        if (leaf) {
          if (shown) {
            flush(ctx.kind);
            interactive++;
            emit(`[${refFor(el)}] ${describe(el, kind, ctx.kind)}`);
          }
          return;
        }
        if (shown && !found.weak) {
          // A clickable region that also contains its own controls.
          flush(ctx.kind);
          interactive++;
          emit(`[${refFor(el)}] ${describe(el, kind, ctx.kind)}:`);
          depth++;
          walkChildren(el, { kind: 'text', hidden, view, pointer });
          flush('text');
          depth--;
          return;
        }
        // Weak or invisible wrapper: fall through and describe its contents.
      }

      const label = containerLabel(el, tag);
      if (label) {
        flush(ctx.kind);
        const isDialog = tag === 'dialog' || /dialog/.test(el.getAttribute('role') || '');
        if (isDialog && !hidden && (tag === 'dialog' ? el.open : el.getAttribute('aria-modal') === 'true')) {
          modal = label;
        }
        const entry = { label, depth, done: false };
        pending.push(entry);
        depth++;
        walkChildren(el, { kind: 'text', hidden, view, pointer });
        flush('text');
        depth--;
        pending.pop();
        return;
      }

      let kind = ctx.kind;
      const role = el.getAttribute('role');
      if (tag.length === 2 && tag[0] === 'h' && tag[1] >= '1' && tag[1] <= '6') kind = tag;
      else if (role === 'heading') kind = 'h' + (/^[1-6]$/.test(el.getAttribute('aria-level')) ? el.getAttribute('aria-level') : '2');
      else if (tag === 'li' || role === 'listitem') kind = 'item';
      else if (tag === 'tr' || role === 'row') kind = 'row';

      // A label's text is already the name of its control; keep the control,
      // drop the duplicate text.
      const muteText = tag === 'label' && !!el.control;

      if (block) flush(ctx.kind);
      if (display === 'table-cell' && collapse(buf)) buf += ' | ';
      walkChildren(el, { kind, hidden: hidden || muteText, view, pointer });
      if (block) flush(kind);
      else buf += ' ';
    }

    const root = document.body || document.documentElement;
    if (root) {
      walk(root, { kind: 'text', hidden: false, view: true, pointer: false });
      flush('text');
    }

    const active = document.activeElement;
    const scroller = document.scrollingElement || document.documentElement;
    return {
      lines,
      meta: {
        url: location.href,
        title: document.title,
        scrollY: Math.round(scroller?.scrollTop || 0),
        scrollHeight: scroller?.scrollHeight || 0,
        viewportHeight: vh,
        viewportWidth: vw,
        interactive,
        focused: active && active !== document.body && refByEl.has(active) ? refByEl.get(active) : null,
        modal,
        truncated,
        frameToken: ownToken,
        skippedFrames,
        nextRef,
      },
    };
  }

  // Text of a shadow root. Shadow roots are usually small, so each is walked
  // on its own; hidden content, scripts and templates are left out.
  function rootText(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        const tag = parent.localName;
        if (tag === 'script' || tag === 'style' || tag === 'noscript' || tag === 'template') return NodeFilter.FILTER_REJECT;
        if (parent.closest('[hidden]') || !parent.checkVisibility()) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    let out = '';
    while (walker.nextNode()) out += walker.currentNode.nodeValue + ' ';
    return collapse(out);
  }

  // innerText does not reach into shadow DOM, which many modern apps use for
  // their components, so those roots are read separately and appended.
  function shadowText() {
    const parts = [];
    const seen = new Set();
    const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_ELEMENT);
    let roots = 0;
    for (let el; roots < 300 && (el = walker.nextNode()); ) {
      const sr = shadowRootOf(el);
      if (!sr) continue;
      roots++;
      const text = rootText(sr);
      if (text.length > 1 && !seen.has(text)) {
        seen.add(text);
        parts.push(text);
      }
    }
    return parts;
  }

  function pageText(root) {
    const main = (root?.innerText || '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    const shadow = shadowText();
    if (!shadow.length) return main;
    return `${main}\n\n=== Text inside shadow DOM components ===\n${shadow.join('\n')}`.trim();
  }

  function readText({ maxChars = 20000, page = 1 } = {}) {
    const candidates = [...document.querySelectorAll('article, main, [role=main]')]
      .filter((el) => el.checkVisibility());
    let root = document.body;
    let best = 0;
    for (const el of candidates) {
      const length = el.innerText.length;
      if (length > best) {
        best = length;
        root = el;
      }
    }
    const bodyLength = document.body ? document.body.innerText.length : 0;
    // A tiny <main> on a big page is not the content; fall back to the body.
    if (!root || best < Math.min(800, bodyLength * 0.3)) root = document.body;
    const text = pageText(root);
    const pages = Math.max(1, Math.ceil(text.length / maxChars));
    const index = Math.min(Math.max(1, page), pages);
    return {
      url: location.href,
      title: document.title,
      text: text.slice((index - 1) * maxChars, index * maxChars),
      page: index,
      pages,
      totalChars: text.length,
      // Lets the panel skip tracking pixels and ad slots, recognise PDFs and
      // keep a content frame's text next to the page that embeds it.
      contentType: document.contentType,
      width: innerWidth,
      height: innerHeight,
      frameToken: ownToken,
    };
  }

  // Whether a piece of text is on the page, for wait_for. Checked often while
  // waiting, so it stops at the first match.
  function findText({ text } = {}) {
    if (typeof text !== 'string' || !text) return false;
    if ((document.body?.innerText || '').includes(text)) return true;
    return shadowText().some((part) => part.includes(text));
  }

  function html({ ref, maxChars = 6000 }) {
    const el = resolve(ref);
    // Hidden inputs (CSRF tokens and the like) and the values of password and
    // payment fields are left out of the copy.
    const copy = el.cloneNode(true);
    const originals = [el, ...el.querySelectorAll('input')];
    const clones = [copy, ...copy.querySelectorAll('input')];
    originals.forEach((original, i) => {
      if (original.localName !== 'input') return;
      if (original.type === 'hidden') clones[i].remove();
      else if (isSecretField(original).password || isSecretField(original).payment) clones[i].removeAttribute('value');
    });
    const raw = copy.outerHTML
      .replace(/<script\b[\s\S]*?<\/script>/gi, '')
      .replace(/<style\b[\s\S]*?<\/style>/gi, '')
      .replace(/\sd="[^"]{80,}"/g, ' d="…"')
      .replace(/(src|href)="data:[^"]{80,}"/g, '$1="data:…"')
      .replace(/\s{2,}/g, ' ');
    return { html: clip(raw, maxChars), totalChars: raw.length };
  }

  // Where an element's centre is in the viewport, for real mouse events.
  function point({ ref }) {
    const el = resolve(ref);
    assertEnabled(el, ref);
    reveal(el);
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  }

  // What the policy layer needs to decide whether an action is sensitive, and
  // what the side panel shows the user before asking for approval.
  function info({ ref }) {
    // Without a ref, describe whatever currently has focus (used by press_key).
    const el = ref == null ? document.activeElement || document.body : resolve(ref);
    const tag = el.localName;
    const found = kindOf(el, tag, getComputedStyle(el), false);
    const kind = found && found !== SKIP ? found.kind : tag;
    const type = (el.getAttribute('type') || '').toLowerCase();
    const form = el.form || el.closest?.('form') || null;
    const formFields = form ? [...form.elements] : [];
    return {
      url: location.href,
      kind,
      name: accName(el, tag, kind),
      secret: isSecretField(el),
      isSubmit: (tag === 'button' && el.type === 'submit') ||
        (tag === 'input' && (type === 'submit' || type === 'image')),
      form: form && {
        hasPassword: formFields.some((f) => isSecretField(f).password),
        hasPayment: formFields.some((f) => isSecretField(f).payment),
      },
    };
  }

  // ---- overlay ----------------------------------------------------------
  // Styled through the CSSOM only, so a strict page CSP cannot block it.
  function overlayHost() {
    let host = document.getElementById(OVERLAY_ID);
    if (!host) {
      host = document.createElement('div');
      host.id = OVERLAY_ID;
      host.setAttribute('aria-hidden', 'true');
      Object.assign(host.style, {
        all: 'initial', position: 'fixed', inset: '0', pointerEvents: 'none',
        zIndex: '2147483647',
      });
      document.documentElement.appendChild(host);
    }
    return host;
  }

  function showBox(el, label, ms, color) {
    const host = overlayHost();
    const box = document.createElement('div');
    Object.assign(box.style, {
      position: 'fixed', left: '0', top: '0', boxSizing: 'border-box',
      border: `2px solid ${color}`, borderRadius: '6px',
      boxShadow: `0 0 0 4px ${color}33`, pointerEvents: 'none',
    });
    if (label) {
      const tag = document.createElement('div');
      tag.textContent = label;
      Object.assign(tag.style, {
        position: 'absolute', left: '-2px', bottom: '100%', marginBottom: '4px',
        padding: '2px 8px', borderRadius: '4px', background: color, color: '#fff',
        font: '600 12px/1.5 system-ui, sans-serif', whiteSpace: 'nowrap',
        maxWidth: '320px', overflow: 'hidden', textOverflow: 'ellipsis',
      });
      box.appendChild(tag);
    }
    const place = () => {
      const r = el.getBoundingClientRect();
      box.style.transform = `translate(${r.left - 4}px, ${r.top - 4}px)`;
      box.style.width = `${r.width + 8}px`;
      box.style.height = `${r.height + 8}px`;
    };
    place();
    host.appendChild(box);
    box.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 120 });
    const until = performance.now() + ms;
    const tick = () => {
      if (!box.isConnected) return;
      if (performance.now() > until) return box.remove();
      place();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    setTimeout(() => box.remove(), ms + 200);
  }

  function reveal(el) {
    el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
  }

  async function flash(el, label) {
    showBox(el, label, 900, '#d9480f');
    await sleep(180);
  }

  // ---- actions ----------------------------------------------------------
  function assertEnabled(el, ref) {
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') {
      throw new Error(`Element ${ref} is disabled.`);
    }
  }

  function centerOf(el) {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  function coveringElement(el, x, y) {
    const root = el.getRootNode();
    const top = (root.elementFromPoint ? root : document).elementFromPoint(x, y);
    if (!top || top === el || el.contains(top) || top.contains(el)) return null;
    if (top.id === OVERLAY_ID) return null;
    return top;
  }

  function mouseSequence(el, x, y, types) {
    const base = {
      bubbles: true, cancelable: true, composed: true, view: window,
      clientX: x, clientY: y, button: 0,
    };
    for (const type of types) {
      const pressed = type === 'pointerdown' || type === 'mousedown' ? 1 : 0;
      const Ctor = type.startsWith('pointer') ? PointerEvent : MouseEvent;
      const init = { ...base, buttons: pressed };
      if (Ctor === PointerEvent) Object.assign(init, { pointerId: 1, pointerType: 'mouse', isPrimary: true });
      if (type === 'pointerenter' || type === 'mouseenter') init.bubbles = false;
      el.dispatchEvent(new Ctor(type, init));
    }
  }

  async function click({ ref, announce = true }) {
    const el = resolve(ref);
    const tag = el.localName;
    assertEnabled(el, ref);
    if (tag === 'select') {
      throw new Error('This is a <select>. Use select_option with the option text instead of clicking it.');
    }
    if (tag === 'input' && el.type === 'file') {
      throw new Error('File pickers only open on a real user click. Ask the user to choose the file.');
    }
    reveal(el);
    if (announce) flash(el, 'Click'); // not awaited: the action does not wait for the outline

    if (tag === 'a' && el.target === '_blank' && /^https?:/i.test(el.href)) {
      // A scripted click cannot open a new tab (no user activation), so hand
      // the URL back and let the extension open it.
      return { message: 'Opened the link in a new tab.', openUrl: el.href };
    }

    const { x, y } = centerOf(el);
    const cover = coveringElement(el, x, y);
    mouseSequence(el, x, y, ['pointerover', 'mouseover', 'pointerenter', 'mouseenter',
      'pointermove', 'mousemove', 'pointerdown', 'mousedown']);
    if (typeof el.focus === 'function') el.focus({ preventScroll: true });
    mouseSequence(el, x, y, ['pointerup', 'mouseup']);
    if (typeof el.click === 'function') el.click();
    else mouseSequence(el, x, y, ['click']);

    let message = 'Clicked.';
    if (cover) {
      message += ` Note: it was visually covered by <${cover.localName}> ${quote(clip(textOf(cover, 60), 60))}; a dialog or overlay may need to be dismissed first.`;
    }
    return { message };
  }

  function setNativeValue(el, value) {
    el.value = value;
    el.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: value }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  const TEXT_INPUT_TYPES = new Set(['text', 'search', 'email', 'url', 'tel', 'password', 'number', '']);

  function writeText(el, text, clear) {
    const tag = el.localName;
    if (el.readOnly) throw new Error('This field is read-only.');
    el.focus({ preventScroll: true });

    if (tag === 'input' || tag === 'textarea') {
      const type = (el.getAttribute('type') || '').toLowerCase();
      const before = el.value;
      const expected = clear ? text : before + text;
      if (tag === 'textarea' || TEXT_INPUT_TYPES.has(type)) {
        // Go through the browser's editing pipeline first: it produces real
        // beforeinput/input events and keeps framework state in sync.
        try {
          if (clear) el.select();
          else if (el.setSelectionRange && type !== 'email' && type !== 'number') {
            el.setSelectionRange(before.length, before.length);
          }
          if (clear && text === '') document.execCommand('delete');
          else document.execCommand('insertText', false, text);
        } catch { /* fall back below */ }
      }
      if (el.value !== expected) setNativeValue(el, expected);
      return;
    }

    if (el.isContentEditable) {
      const selection = getSelection();
      const range = document.createRange();
      range.selectNodeContents(el);
      if (!clear) range.collapse(false);
      selection.removeAllRanges();
      selection.addRange(range);
      let ok = false;
      try {
        ok = clear && text === '' ? document.execCommand('delete') : document.execCommand('insertText', false, text);
      } catch { /* fall back below */ }
      if (!ok) {
        el.textContent = clear ? text : el.textContent + text;
        el.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: text }));
      }
      return;
    }
    throw new Error(`Element is a <${tag}>, not a text field. Click it first if it opens an editor.`);
  }

  const KEY_CODES = {
    Enter: 13, Escape: 27, Tab: 9, Backspace: 8, Delete: 46, ' ': 32,
    ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40,
    PageUp: 33, PageDown: 34, End: 35, Home: 36,
  };
  const KEY_ALIASES = {
    enter: 'Enter', return: 'Enter', esc: 'Escape', escape: 'Escape', tab: 'Tab',
    backspace: 'Backspace', delete: 'Delete', del: 'Delete', space: ' ', spacebar: ' ',
    up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight',
    arrowup: 'ArrowUp', arrowdown: 'ArrowDown', arrowleft: 'ArrowLeft', arrowright: 'ArrowRight',
    pageup: 'PageUp', pagedown: 'PageDown', home: 'Home', end: 'End',
  };

  function tabbables() {
    return [...document.querySelectorAll(
      'a[href],button,input:not([type=hidden]),select,textarea,[tabindex]:not([tabindex="-1"]),[contenteditable=""],[contenteditable=true]'
    )].filter((el) => !el.disabled && el.checkVisibility());
  }

  function sendKey(target, combo) {
    const tokens = String(combo).split('+').map((t) => t.trim()).filter(Boolean);
    const rawKey = tokens.pop() || '';
    const mods = new Set(tokens.map((t) => t.toLowerCase()));
    const key = KEY_ALIASES[rawKey.toLowerCase()] || rawKey;
    const keyCode = KEY_CODES[key] ?? (key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0);
    const code = key === ' ' ? 'Space' : key.length === 1
      ? (/[a-z]/i.test(key) ? 'Key' + key.toUpperCase() : /\d/.test(key) ? 'Digit' + key : '')
      : key;
    const init = {
      key, code, keyCode, which: keyCode, bubbles: true, cancelable: true, composed: true, view: window,
      ctrlKey: mods.has('ctrl') || mods.has('control'), shiftKey: mods.has('shift'),
      altKey: mods.has('alt'), metaKey: mods.has('meta') || mods.has('cmd'),
    };
    const allowed = target.dispatchEvent(new KeyboardEvent('keydown', init));
    const plain = !init.ctrlKey && !init.altKey && !init.metaKey;
    let effect = '';

    // Scripted key events never trigger the browser's default action, so the
    // common ones are reproduced here when the page did not cancel the key.
    if (allowed && plain) {
      const tag = target.localName;
      if (key === 'Enter') {
        if (tag === 'input' && target.form && !['checkbox', 'radio', 'button', 'submit', 'file'].includes(target.type)) {
          target.form.requestSubmit();
          effect = ' The form was submitted.';
        } else if (tag === 'textarea') {
          document.execCommand('insertLineBreak');
        } else if (target.isContentEditable) {
          document.execCommand('insertParagraph');
        } else if (tag === 'button' || tag === 'a' || tag === 'summary' || target.getAttribute?.('role') === 'button') {
          target.click();
        }
      } else if (key === ' ') {
        if (tag === 'button' || (tag === 'input' && (target.type === 'checkbox' || target.type === 'radio'))) {
          target.click();
        }
      } else if (key === 'Tab') {
        const list = tabbables();
        const index = list.indexOf(target);
        const next = list[(index + (init.shiftKey ? -1 : 1) + list.length) % list.length];
        next?.focus();
      } else if (key === 'Backspace' || key === 'Delete') {
        if (tag === 'input' || tag === 'textarea' || target.isContentEditable) {
          document.execCommand(key === 'Backspace' ? 'delete' : 'forwardDelete');
        }
      } else if (['PageDown', 'PageUp', 'Home', 'End', 'ArrowDown', 'ArrowUp'].includes(key) &&
                 (target === document.body || target === document.documentElement)) {
        const step = { PageDown: innerHeight * 0.85, PageUp: -innerHeight * 0.85, ArrowDown: 80, ArrowUp: -80 }[key];
        if (step) scrollBy({ top: step, behavior: 'instant' });
        else scrollTo({ top: key === 'Home' ? 0 : document.documentElement.scrollHeight, behavior: 'instant' });
      }
    }
    target.dispatchEvent(new KeyboardEvent('keyup', init));
    return { key: key === ' ' ? 'Space' : key, handledByPage: !allowed, effect };
  }

  async function type({ ref, text = '', clear = true, submit = false, announce = true }) {
    const el = resolve(ref);
    assertEnabled(el, ref);
    reveal(el);
    if (announce) flash(el, 'Type'); // not awaited: the action does not wait for the outline
    writeText(el, String(text), clear);
    let message = 'Typed the text.';
    if (submit) {
      const result = sendKey(el, 'Enter');
      message += ` Pressed Enter.${result.effect}`;
    }
    return { message };
  }

  // Option text reduced to bare words. The outline clips long labels with an
  // ellipsis and the model hands that clipped text back, sometimes with the
  // ellipsis mangled, so case, punctuation and a trailing "…" must not matter.
  function looseText(value) {
    return collapse(String(value ?? ''))
      .replace(/â(?:\u0080|€)?¦/g, ' ') // "…" decoded with the wrong charset
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
  }

  function sharedPrefix(a, b) {
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    return i;
  }

  // Returns { option } or { candidates } (several fit) or {} (nothing fits).
  function findOption(options, wantedRaw) {
    const wanted = looseText(wantedRaw);
    if (!wanted) return {};
    const entries = options.map((option) => ({
      option,
      label: looseText(option.label),
      value: looseText(option.value),
    }));
    const exact = entries.find((e) => e.label === wanted || e.value === wanted);
    if (exact) return { option: exact.option };
    const tests = [
      (e) => e.label.startsWith(wanted), // a clipped label
      (e) => e.label.includes(wanted), // a distinctive part
      (e) => e.label.length > 3 && wanted.startsWith(e.label), // extra words added
    ];
    for (const test of tests) {
      const hits = entries.filter(test);
      if (hits.length === 1) return { option: hits[0].option };
      if (hits.length > 1) return { candidates: hits.map((e) => e.option) };
    }
    // Nearly right, such as a guessed ending for a clipped label: take the
    // option that shares by far the longest opening with what was asked for.
    const ranked = entries
      .map((e) => ({ e, score: sharedPrefix(e.label, wanted) }))
      .sort((a, b) => b.score - a.score);
    const [best, next] = ranked;
    if (best && best.score >= Math.max(8, wanted.length * 0.6) && (!next || best.score - next.score >= 4)) {
      return { option: best.e.option };
    }
    return {};
  }

  function chooseOption(el, option) {
    const options = [...el.options];
    // Errors list the labels in full, so the next attempt can be exact.
    const list = (items) => items.slice(0, 40).map((o) => quote(clip(collapse(o.label), 140))).join(', ');
    const found = findOption(options, option);
    if (found.candidates) {
      throw new Error(`"${option}" fits several options: ${list(found.candidates)}. Pass more of the text of the one you want.`);
    }
    const match = found.option;
    if (!match) {
      throw new Error(`No option matches "${option}". The options are: ${list(options)}. Pass one of them, or a distinctive part of one.`);
    }
    if (el.multiple) match.selected = true;
    else el.selectedIndex = match.index;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return collapse(match.label);
  }

  async function select({ ref, option, announce = true }) {
    const el = resolve(ref);
    assertEnabled(el, ref);
    if (el.localName !== 'select') {
      throw new Error('Not a <select>. For a custom dropdown, click it, then click the option you want.');
    }
    reveal(el);
    if (announce) flash(el, 'Select'); // not awaited: the action does not wait for the outline
    return { message: `Selected "${chooseOption(el, option)}".` };
  }

  // One field of fill_form: picks the right way to set the value by field type.
  async function fill({ ref, value, announce = true }) {
    const el = resolve(ref);
    assertEnabled(el, ref);
    reveal(el);
    if (announce) flash(el, 'Fill'); // not awaited: the action does not wait for the outline
    const tag = el.localName;
    if (tag === 'select') return { message: `Selected "${chooseOption(el, value)}".` };
    if (tag === 'input' && (el.type === 'checkbox' || el.type === 'radio')) {
      const want = /^(true|yes|on|1|checked)$/i.test(String(value).trim());
      if (el.checked !== want) el.click();
      return { message: el.checked ? 'Checked.' : 'Unchecked.' };
    }
    if (tag === 'input' && !TEXT_INPUT_TYPES.has((el.getAttribute('type') || '').toLowerCase())) {
      el.focus({ preventScroll: true });
      setNativeValue(el, String(value));
      return { message: 'Set the value.' };
    }
    writeText(el, String(value), true);
    return { message: 'Filled.' };
  }

  function press({ key, ref }) {
    const target = ref != null && ref !== '' ? resolve(ref) : document.activeElement || document.body;
    if (ref != null && ref !== '' && typeof target.focus === 'function') target.focus({ preventScroll: true });
    const result = sendKey(target, key);
    return {
      message: `Pressed ${result.key}.${result.effect}` +
        (result.handledByPage ? ' The page handled the key itself.' : ''),
    };
  }

  function hover({ ref }) {
    const el = resolve(ref);
    reveal(el);
    const { x, y } = centerOf(el);
    mouseSequence(el, x, y, ['pointerover', 'mouseover', 'pointerenter', 'mouseenter', 'pointermove', 'mousemove']);
    return { message: 'Hovered. Menus that rely purely on CSS :hover will not open this way.' };
  }

  function isScrollable(el) {
    if (!el || el === document.body || el === document.documentElement) return false;
    const overflow = getComputedStyle(el).overflowY;
    return (overflow === 'auto' || overflow === 'scroll' || overflow === 'overlay') &&
      el.scrollHeight > el.clientHeight + 4;
  }

  function scrollTarget(start) {
    for (let el = start; el; el = el.parentElement) if (isScrollable(el)) return el;
    const page = document.scrollingElement || document.documentElement;
    if (page.scrollHeight > page.clientHeight + 4) return page;
    // App-style layouts scroll an inner pane rather than the document.
    for (const el of document.elementsFromPoint(innerWidth / 2, innerHeight / 2)) {
      for (let node = el; node; node = node.parentElement) if (isScrollable(node)) return node;
    }
    return page;
  }

  function scroll({ direction, amount = 0.8, ref }) {
    const hasRef = ref != null && ref !== '';
    if (hasRef && !direction) {
      const el = resolve(ref);
      reveal(el);
      showBox(el, '', 900, '#1c7ed6');
      return { message: 'Scrolled the element into view.' };
    }
    const target = scrollTarget(hasRef ? resolve(ref) : null);
    const pageSize = target === document.scrollingElement ? innerHeight : target.clientHeight;
    const max = target.scrollHeight - target.clientHeight;
    let top = target.scrollTop;
    if (direction === 'top') top = 0;
    else if (direction === 'bottom') top = max;
    else if (direction === 'up') top -= pageSize * amount;
    else top += pageSize * amount;
    target.scrollTo({ top: Math.max(0, Math.min(max, top)), behavior: 'instant' });
    const now = Math.round(target.scrollTop);
    const where = now <= 0 ? ' (at the top)' : now >= max - 2 ? ' (at the bottom)' : '';
    return { message: `Scrolled to ${now}px of ${Math.max(0, Math.round(max))}px${where}.` };
  }

  function highlight({ ref, label = '' }) {
    const el = resolve(ref);
    reveal(el);
    showBox(el, clip(collapse(String(label)), 60), 5000, '#1c7ed6');
    return { message: 'Highlighted the element for the user.' };
  }

  function waitForQuiet({ quietMs = 300, maxMs = 1500 } = {}) {
    return new Promise((done) => {
      let timer = null;
      const finish = () => {
        observer.disconnect();
        clearTimeout(timer);
        clearTimeout(limit);
        done({ quiet: true });
      };
      const observer = new MutationObserver(() => {
        clearTimeout(timer);
        timer = setTimeout(finish, quietMs);
      });
      observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
      timer = setTimeout(finish, quietMs);
      const limit = setTimeout(finish, maxMs);
    });
  }

  const api = { snapshot, readText, findText, html, info, point, click, type, select, fill, press, hover, scroll, highlight, waitForQuiet };

  globalThis.__deepview = {
    // Never throws: failures come back as { ok: false, error } so the caller
    // can report them to the model as an ordinary tool error.
    async call(method, args) {
      try {
        const fn = api[method];
        if (!fn) throw new Error(`Unknown page method: ${method}`);
        return { ok: true, value: await fn(args || {}) };
      } catch (error) {
        return { ok: false, error: String(error?.message || error) };
      }
    },
  };
})();
