/*
 * MODA in-store kiosk — runs the screen rendered by app/kiosk/page.tsx.
 * Spec: docs/architecture/rfid_self_scan_kiosk.md (§ 4 reading tags, § 7 screens).
 *
 * Tags reach setTray() from three sources (§ 4.2), all the same to the rest:
 *   hid     a reader in keyboard mode "types" the EPC and Enter (a Bluetooth
 *           reader paired with the iPad works this way)
 *   bridge  a local process streams reads with RSSI over a WebSocket
 *           (/kiosk?bridge=1 → ws://127.0.0.1:8765, or ?bridge=ws://host:port)
 *   sim     the simulator sheet (KIOSK_SIMULATOR, on by default)
 *
 * The chat is the shop's assistant in kiosk mode (public/assistant.js,
 * window.modaAssistant): every message carries the products on the tray.
 *
 * Plain JavaScript like assistant.js: React never hydrates the page. Server
 * text is only ever set with textContent; the QR code is an SVG drawn by our
 * own server.
 */
(function () {
  'use strict';

  var app = document.querySelector('[data-kiosk-app]');
  if (!app || app.dataset.initialized) return;
  app.dataset.initialized = 'true';

  var CFG = window.MODA_KIOSK || {};
  var STR = CFG.strings || {};
  var DEFAULT_LANG = CFG.lang || 'vi';
  var IDLE_MS = CFG.idleMs || 90000;
  var WARN_MS = CFG.warnMs || 10000;

  /* Reader tuning (spec § 4.3) — calibrate on site. */
  var HID_GAP_MS = 35;      // a reader types faster than this between keys
  var HID_BATCH_MS = 700;   // reads this close together are one tray
  var STABLE_HITS = 2;      // bridge: reads needed …
  var STABLE_MS = 500;      // … within this window to count as "on the tray"
  var LIFT_MS = 2000;       // bridge: not read for this long → lifted
  var RSSI_MIN = -55;       // bridge: weaker reads are stock hanging nearby
  var MAX_ON_TRAY = 4;
  var EPC_RE = /^[0-9A-F]{24}$/;
  var TOKEN_KEY = 'moda:kiosk:token';

  function q(sel, scope) { return (scope || app).querySelector(sel); }
  function qa(sel, scope) { return Array.prototype.slice.call((scope || app).querySelectorAll(sel)); }
  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }
  function button(cls, text, attrs) {
    var b = el('button', cls, text);
    b.type = 'button';
    Object.keys(attrs || {}).forEach(function (k) { b.setAttribute(k, attrs[k]); });
    return b;
  }
  function img(src, alt) {
    var i = el('img');
    if (src) i.src = src;
    i.alt = alt || '';
    i.decoding = 'async';
    return i;
  }
  function unique(list) {
    var out = [];
    list.forEach(function (x) { if (out.indexOf(x) < 0) out.push(x); });
    return out;
  }
  function sameSet(a, b) {
    if (a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) if (b.indexOf(a[i]) < 0) return false;
    return true;
  }
  function newSession() {
    var a = new Uint8Array(8);
    (window.crypto || window.msCrypto).getRandomValues(a);
    return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }

  /* ------------------------------------------------------------------ */
  /* Copy                                                                */
  /* ------------------------------------------------------------------ */
  var lang = DEFAULT_LANG;
  function t(key, vars) {
    var s = (STR[lang] && STR[lang][key]) || (STR.en && STR.en[key]) || key;
    return vars ? s.replace(/\{(\w+)\}/g, function (_, k) { return vars[k] != null ? vars[k] : ''; }) : s;
  }

  /* ------------------------------------------------------------------ */
  /* Server                                                              */
  /* ------------------------------------------------------------------ */
  var token = (function () {
    try {
      var fromUrl = new URLSearchParams(window.location.search).get('token');
      if (fromUrl) window.localStorage.setItem(TOKEN_KEY, fromUrl);
      return window.localStorage.getItem(TOKEN_KEY) || '';
    } catch (e) { return ''; }
  })();

  function api(path, body) {
    var headers = { Accept: 'application/json' };
    if (body) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = 'Kiosk ' + token;
    return fetch(path, { method: body ? 'POST' : 'GET', headers: headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (!res.ok) throw Object.assign(new Error((data.error && data.error.message) || 'HTTP ' + res.status), { status: res.status });
          return data;
        });
      });
  }

  /* ------------------------------------------------------------------ */
  /* State                                                               */
  /* ------------------------------------------------------------------ */
  var session = newSession();
  var tray = [];            // EPCs on the tray
  var trayLive = false;     // the source reports lifting (sim, bridge) and something is on the tray
  var items = [];           // /api/kiosk/scan items for the tray
  var current = null;       // { kind: 'scan', index } | { kind: 'browse', product }
  var selectedSize = null;  // variant id
  var imageIndex = 0;
  var dirty = false;        // something on screen worth clearing when the shopper leaves
  var scanSeq = 0;
  var lastNoted = null;
  var lastActivity = Date.now();

  var stage = q('[data-kiosk-stage]');
  var productView = q('[data-kiosk-view="product"]');
  var readingView = q('[data-kiosk-view="reading"]');
  var toastNode = q('[data-kiosk-toast]');
  var scrim = q('[data-kiosk-scrim]');
  var assistantRoot = document.querySelector('[data-assistant]');

  function assistant() { return window.modaAssistant || null; }

  function show(view) {
    app.setAttribute('data-state', view);
    qa('[data-kiosk-view]').forEach(function (v) {
      var name = v.getAttribute('data-kiosk-view');
      if (name !== 'reading') v.hidden = name !== view;
    });
    stage.scrollTop = 0;
  }

  var readingTimer = null;
  function reading(on) {
    window.clearTimeout(readingTimer);
    if (on) readingTimer = window.setTimeout(function () { readingView.hidden = false; }, 300);
    else readingView.hidden = true;
  }

  var toastTimer = null;
  function toast(text) {
    toastNode.textContent = text;
    toastNode.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { toastNode.hidden = true; }, 3800);
  }

  /* ------------------------------------------------------------------ */
  /* Tray → products                                                     */
  /* ------------------------------------------------------------------ */
  function setTray(epcs, source) {
    epcs = unique(epcs.map(function (e) { return String(e).trim().toUpperCase(); }).filter(function (e) { return EPC_RE.test(e); }));
    touch();
    if (epcs.length > MAX_ON_TRAY) {
      toast(t('tray.many'));
      epcs = epcs.slice(0, MAX_ON_TRAY);
    }
    trayLive = source !== 'hid' && epcs.length > 0;
    if (sameSet(epcs, tray)) {
      // The same piece again: bring it back if the shopper was browsing something else.
      if (epcs.length && items.length && (!current || current.kind !== 'scan')) showScanned(0);
      return;
    }
    var before = tray;
    tray = epcs;
    // Lifted: the screen stays on the product (spec § 7.1) until another scan or the idle reset.
    if (!epcs.length) return;
    var added = epcs.filter(function (e) { return before.indexOf(e) < 0; });
    scan(epcs, added[added.length - 1] || epcs[0]);
  }

  function scan(epcs, focusEpc, quiet) {
    var seq = ++scanSeq;
    if (!quiet) reading(true);
    return api('/api/kiosk/scan', { session_id: session, lang: lang, epcs: epcs.map(function (e) { return { epc: e }; }) })
      .then(function (data) {
        if (seq !== scanSeq) return;
        items = data.items || [];
        if (!items.length) {
          current = null;
          show('unknown');
          updateChat();
          return;
        }
        var index = 0;
        items.forEach(function (it, i) { if (it.epc === focusEpc) index = i; });
        showScanned(index, quiet);
      })
      .catch(function (err) {
        if (seq !== scanSeq) return;
        toast(err && err.status === 400 ? t('unknown.title') : t('error.network'));
      })
      .then(function () { if (seq === scanSeq) reading(false); });
  }

  function showScanned(index, keepView) {
    current = { kind: 'scan', index: index };
    var it = items[index];
    if (!keepView) {
      selectedSize = it ? it.held.variant_id : null;
      imageIndex = 0;
    }
    dirty = true;
    render(keepView);
  }

  function browse(handle) {
    if (!handle) return;
    touch();
    var seq = ++scanSeq;
    reading(true);
    api('/api/kiosk/product/' + encodeURIComponent(handle) + '?lang=' + lang)
      .then(function (data) {
        if (seq !== scanSeq) return;
        current = { kind: 'browse', product: data.product };
        selectedSize = null;
        imageIndex = 0;
        dirty = true;
        setChat(false);
        render();
      })
      .catch(function () { if (seq === scanSeq) toast(t('error.network')); })
      .then(function () { if (seq === scanSeq) reading(false); });
  }

  /* What is on screen: { product, held, status, browse }. */
  function view() {
    if (!current) return null;
    if (current.kind === 'browse') return { product: current.product, held: null, status: null, browse: true };
    var it = items[current.index];
    return it ? { product: it.product, held: it.held, status: it.status, browse: false } : null;
  }

  /* Re-fetch what is on screen in the new language. */
  function refresh() {
    if (!current) return;
    if (current.kind === 'browse') {
      var keep = { size: selectedSize, image: imageIndex };
      api('/api/kiosk/product/' + encodeURIComponent(current.product.handle) + '?lang=' + lang).then(function (data) {
        current = { kind: 'browse', product: data.product };
        selectedSize = keep.size;
        imageIndex = keep.image;
        render(true);
      }).catch(function () {});
    } else if (items.length) {
      var focus = items[current.index] && items[current.index].epc;
      scan(items.map(function (i) { return i.epc; }), focus, true);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Product screen (spec § 7.2)                                         */
  /* ------------------------------------------------------------------ */
  function stockState(n) { return n <= 0 ? 'out' : n === 1 ? 'low' : 'ok'; }

  function render(keepScroll) {
    var v = view();
    if (!v) return;
    var p = v.product;
    var top = stage.scrollTop;
    productView.textContent = '';

    // Tray strip: several items on the tray, or a way back from browsing.
    if (items.length > 1 || (v.browse && items.length)) {
      var strip = el('div', 'kiosk-tray-strip');
      strip.appendChild(el('span', 'kiosk-tray-strip__label', t('tray.count', { n: items.length })));
      items.forEach(function (it, i) {
        var b = button('kiosk-tray-item', null, { 'data-tray-index': String(i), 'aria-pressed': String(!v.browse && current.index === i) });
        b.appendChild(img(it.product.images[0], ''));
        b.appendChild(el('span', null, it.product.title.length > 22 ? it.product.title.slice(0, 21) + '…' : it.product.title));
        if (it.held.size) b.appendChild(el('strong', null, '· ' + it.held.size));
        strip.appendChild(b);
      });
      productView.appendChild(strip);
    }

    // Media
    var media = el('div', 'kiosk-media');
    var main = el('div', 'kiosk-media__main');
    var images = p.images.length ? p.images : [null];
    if (imageIndex >= images.length) imageIndex = 0;
    if (images[imageIndex]) main.appendChild(img(images[imageIndex], p.title));
    var badge;
    if (v.browse) badge = el('span', 'kiosk-badge kiosk-badge--browse', t('tray.browsing'));
    else if (v.status === 'sold') badge = el('span', 'kiosk-badge kiosk-badge--sold', t('product.holding') + (v.held.size ? ' · ' + v.held.size : ''));
    else badge = el('span', 'kiosk-badge', t('product.holding') + (v.held.size ? ' · ' + v.held.size : ''));
    main.appendChild(badge);
    media.appendChild(main);
    if (images.length > 1) {
      var thumbs = el('div', 'kiosk-media__thumbs');
      images.forEach(function (src, i) {
        var b = button(null, null, { 'data-thumb': String(i), 'aria-pressed': String(i === imageIndex), 'aria-label': p.title + ' ' + (i + 1) });
        b.appendChild(img(src, ''));
        thumbs.appendChild(b);
      });
      media.appendChild(thumbs);
    }
    productView.appendChild(media);

    // Info
    var info = el('div', 'kiosk-info');
    var head = el('div');
    head.appendChild(el('p', 'kiosk-info__kicker', [p.type_label, p.vendor].filter(Boolean).join(' · ')));
    head.appendChild(el('h1', 'kiosk-info__title', p.title));
    var price = el('div', 'kiosk-price');
    price.appendChild(el('span', 'kiosk-price__now' + (p.compare_at_price ? ' is-sale' : ''), p.price));
    if (p.compare_at_price) price.appendChild(el('span', 'kiosk-price__was', p.compare_at_price));
    head.appendChild(price);
    info.appendChild(head);

    if (!v.browse && v.held) {
      var holding = el('p', 'kiosk-holding');
      holding.appendChild(el('span', null, t('product.holding') + ':'));
      holding.appendChild(el('strong', null, [v.held.colour, v.held.size].filter(Boolean).join(' · ')));
      info.appendChild(holding);
    }
    if (v.status === 'sold') info.appendChild(el('p', 'kiosk-note', t('product.sold')));

    // Colours: this one and the same style in others
    if (p.colour || p.siblings.length) {
      var colours = el('div');
      colours.appendChild(el('p', 'kiosk-label', p.siblings.length ? t('product.otherColours') : t('product.colour')));
      var sw = el('div', 'kiosk-swatches');
      var own = button('kiosk-swatch', null, { 'aria-current': 'true' });
      var dot = el('span', 'kiosk-swatch__dot');
      dot.style.background = p.swatch || '#ddd';
      own.appendChild(dot);
      own.appendChild(el('span', null, p.colour || ''));
      sw.appendChild(own);
      p.siblings.forEach(function (s) {
        var b = button('kiosk-swatch', null, { 'data-browse': s.handle });
        var d = el('span', 'kiosk-swatch__dot');
        d.style.background = s.swatch || '#ddd';
        b.appendChild(d);
        b.appendChild(el('span', null, s.colour || s.title));
        sw.appendChild(b);
      });
      colours.appendChild(sw);
      info.appendChild(colours);
    }

    // Sizes in this store
    var sizes = el('div');
    sizes.appendChild(el('p', 'kiosk-label', t('product.sizesHere')));
    var grid = el('div', 'kiosk-sizes');
    var picked = null;
    p.sizes.forEach(function (s) {
      var state = stockState(s.count);
      var b = button('kiosk-size', null, { 'data-size': String(s.variant_id), 'data-stock': state, 'aria-pressed': String(selectedSize === s.variant_id) });
      b.appendChild(el('span', 'kiosk-size__name', s.size));
      b.appendChild(el('span', 'kiosk-size__stock', state === 'out' ? t('product.soldOut') : state === 'low' ? t('product.lastOne') : t('product.left', { n: s.count })));
      if (v.held && v.held.variant_id === s.variant_id) {
        var mark = el('span', 'kiosk-size__held');
        mark.setAttribute('aria-hidden', 'true');
        b.appendChild(mark);
      }
      if (selectedSize === s.variant_id) picked = s;
      grid.appendChild(b);
    });
    sizes.appendChild(grid);
    if (picked) {
      var st = stockState(picked.count);
      var hint = el('p', 'kiosk-hint', st === 'out' ? t('product.sizeOutHint', { size: picked.size }) : st === 'low' ? t('product.sizeLastHint', { size: picked.size }) : t('product.sizeOkHint', { size: picked.size, n: picked.count }));
      hint.setAttribute('data-stock', st);
      sizes.appendChild(hint);
    }
    sizes.appendChild(el('p', 'kiosk-online', t('product.online') + ': ' + (p.online ? t('product.onlineYes') : t('product.onlineNo'))));
    info.appendChild(sizes);

    // Fabric & details
    if (p.details.length || p.summary || p.care) {
      var det = el('details', 'kiosk-details');
      det.appendChild(el('summary', null, t('product.details')));
      if (p.details.length) {
        var dl = el('dl');
        p.details.forEach(function (d) {
          dl.appendChild(el('dt', null, d.label));
          dl.appendChild(el('dd', null, d.value));
        });
        det.appendChild(dl);
      }
      if (p.care) det.appendChild(el('p', null, p.care));
      if (p.summary) det.appendChild(el('p', null, p.summary));
      info.appendChild(det);
    }
    productView.appendChild(info);

    // Wear it with
    if (p.pairs.length) {
      var pairs = el('section', 'kiosk-pairs');
      pairs.appendChild(el('p', 'kiosk-label', t('product.pairs')));
      var list = el('ul', 'kiosk-pairs__list');
      p.pairs.forEach(function (c) {
        var li = el('li');
        var b = button('kiosk-mini', null, { 'data-browse': c.handle });
        var pic = el('span', 'kiosk-mini__img');
        if (c.image) pic.appendChild(img(c.image, ''));
        b.appendChild(pic);
        b.appendChild(el('span', 'kiosk-mini__title', c.title));
        b.appendChild(el('span', 'kiosk-mini__price', c.price));
        li.appendChild(b);
        list.appendChild(li);
      });
      pairs.appendChild(list);
      productView.appendChild(pairs);
    }

    // Actions
    var bar = el('div', 'kiosk-bar');
    bar.appendChild(button('kiosk-btn kiosk-btn--primary', t('action.size'), { 'data-action': 'size' }));
    if (picked) bar.appendChild(button('kiosk-btn kiosk-btn--outline', t('action.fetch', { size: picked.size }), { 'data-action': 'fetch' }));
    else bar.appendChild(button('kiosk-btn kiosk-btn--outline', t('action.staff'), { 'data-action': 'staff' }));
    bar.appendChild(button('kiosk-btn kiosk-btn--quiet', t('action.qr'), { 'data-action': 'qr' }));
    productView.appendChild(bar);

    show('product');
    if (keepScroll) stage.scrollTop = top;
    updateChat();
  }

  stage.addEventListener('click', function (e) {
    var target = e.target.closest('button, [data-browse]');
    if (!target) return;
    touch();
    var v = view();
    if (target.hasAttribute('data-browse')) return browse(target.getAttribute('data-browse'));
    if (target.hasAttribute('data-tray-index')) return showScanned(Number(target.getAttribute('data-tray-index')));
    if (target.hasAttribute('data-thumb')) {
      imageIndex = Number(target.getAttribute('data-thumb'));
      return render(true);
    }
    if (target.hasAttribute('data-size')) {
      var id = Number(target.getAttribute('data-size'));
      selectedSize = selectedSize === id ? null : id;
      return render(true);
    }
    if (target.hasAttribute('data-kiosk-retry')) {
      tray = [];
      return show('idle');
    }
    if (target.hasAttribute('data-kiosk-open-chat')) return openChat(true);
    var action = target.getAttribute('data-action');
    if (!v || !action) return;
    if (action === 'size') {
      openChat(false);
      if (assistant()) assistant().startTool('size', { product: v.product.handle });
    } else if (action === 'fetch') {
      var s = v.product.sizes.filter(function (x) { return x.variant_id === selectedSize; })[0];
      sendStaff('size', s ? s.size : null);
    } else if (action === 'staff') {
      openSheet('staff');
    } else if (action === 'qr') {
      openQr(v.product.qr);
    }
  });

  /* ------------------------------------------------------------------ */
  /* Chat: context, prompts, sheet on portrait screens                   */
  /* ------------------------------------------------------------------ */
  var prompts = el('div', 'kiosk-prompts');
  prompts.setAttribute('aria-label', 'Suggestions');
  (function mountPrompts() {
    var composer = assistantRoot && assistantRoot.querySelector('.assistant__composer');
    if (composer) composer.insertBefore(prompts, composer.firstChild);
  })();

  function renderPrompts() {
    prompts.textContent = '';
    var v = view();
    var list = v
      ? [['size', t('prompt.size'), true], ['ask', t('prompt.pair')], ['ask', t('prompt.stock')]]
          .concat(v.product.siblings.length ? [['ask', t('prompt.colours')]] : [])
          .concat([['ask', t('prompt.material')], ['ask', t('prompt.returns')]])
      : [['ask', t('prompt.idle1')], ['ask', t('prompt.idle2')], ['ask', t('prompt.idle3')]];
    list.forEach(function (item) {
      var b = button('kiosk-prompt' + (item[2] ? ' kiosk-prompt--tool' : ''), item[1], { 'data-kiosk-prompt': item[0] });
      prompts.appendChild(b);
    });
  }

  prompts.addEventListener('click', function (e) {
    var b = e.target.closest('[data-kiosk-prompt]');
    if (!b || !assistant()) return;
    touch();
    dirty = true;
    openChat(false);
    var v = view();
    if (b.getAttribute('data-kiosk-prompt') === 'size') assistant().startTool('size', v ? { product: v.product.handle } : {});
    else assistant().ask(b.textContent);
  });

  function updateChat() {
    var a = assistant();
    renderPrompts();
    if (!a || !a.setKiosk) return;
    var v = view();
    a.setKiosk({
      scanned: unique(items.map(function (i) { return i.product.handle; })),
      viewing: v ? v.product.handle : null,
      lang: lang,
    });
    // Mark the switch in a conversation that has started, so "this" stays clear.
    if (v && v.product.handle !== lastNoted && a.lastQuestion()) a.addNote(t('chat.viewing', { title: v.product.title }));
    lastNoted = v ? v.product.handle : null;
  }

  function chatCopy() {
    var a = assistant();
    if (a && a.setLabels) {
      a.setLabels({
        online: t('chat.status'), thinking: t('chat.thinking'), offline: t('reader.offline'),
        view: t('chat.show'), similar: t('chat.similar'), soldOut: t('chat.soldOut'), edit: t('chat.edit'), retry: t('chat.retry'),
        tools: { size: t('action.size') }
      });
    }
    if (!assistantRoot) return;
    var set = function (sel, text) { var n = assistantRoot.querySelector(sel); if (n) n.textContent = text; };
    set('#AssistantTitle', t('chat.title'));
    set('[data-assistant-welcome]', t('chat.welcome'));
    set('[data-assistant-disclaimer]', t('chat.disclaimer'));
    set('[data-assistant-jump-text]', t('chat.newMessages'));
    var input = assistantRoot.querySelector('[data-assistant-input]');
    if (input) input.placeholder = t('chat.placeholder');
    var panel = assistantRoot.querySelector('[data-assistant-panel]');
    if (panel) panel.setAttribute('lang', lang);
  }

  var portrait = window.matchMedia('(orientation: portrait), (max-width: 980px)');
  var chatToggle = q('[data-kiosk-chat-toggle]');
  function setChat(open) {
    app.setAttribute('data-chat', open ? 'open' : 'closed');
    if (chatToggle) chatToggle.setAttribute('aria-expanded', String(open));
  }
  function openChat(focus) {
    if (portrait.matches) setChat(true);
    var input = assistantRoot && assistantRoot.querySelector('[data-assistant-input]');
    if (focus && input) input.focus();
  }
  if (chatToggle) chatToggle.addEventListener('click', function () { setChat(app.getAttribute('data-chat') !== 'open'); });
  if (assistantRoot) {
    assistantRoot.addEventListener('focusin', function (e) { if (e.target.matches('[data-assistant-input]')) openChat(false); });
    assistantRoot.addEventListener('submit', function () { dirty = true; });
    // Links in the chat (public/assistant.js, kiosk mode): products open here, other pages as a QR code.
    assistantRoot.addEventListener('kiosk:product', function (e) {
      var m = String(e.detail && e.detail.url || '').match(/^\/products\/([^/?#]+)/);
      if (m) browse(decodeURIComponent(m[1]));
    });
    assistantRoot.addEventListener('kiosk:link', function (e) {
      api('/api/kiosk/qr?path=' + encodeURIComponent(e.detail && e.detail.url || '/')).then(openQr).catch(function () { toast(t('error.network')); });
    });
  }

  /* ------------------------------------------------------------------ */
  /* Language                                                            */
  /* ------------------------------------------------------------------ */
  function setLang(next, refetch) {
    if (!STR[next]) return;
    var changed = next !== lang;
    lang = next;
    app.setAttribute('lang', lang);
    qa('[data-k]').forEach(function (n) { n.textContent = t(n.getAttribute('data-k')); });
    qa('[data-k-placeholder]').forEach(function (n) { n.placeholder = t(n.getAttribute('data-k-placeholder')); });
    qa('[data-k-label]').forEach(function (n) { n.setAttribute('aria-label', t(n.getAttribute('data-k-label'))); });
    qa('[data-kiosk-lang]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-kiosk-lang') === lang)); });
    setReader(readerStatus);
    chatCopy();
    renderPrompts();
    if (changed && refetch) refresh();
    else updateChat();
  }
  qa('[data-kiosk-lang]').forEach(function (b) {
    b.addEventListener('click', function () { touch(); setLang(b.getAttribute('data-kiosk-lang'), true); });
  });

  /* ------------------------------------------------------------------ */
  /* Sheets: staff, QR, idle warning, simulator                          */
  /* ------------------------------------------------------------------ */
  var openName = null;
  var opener = null;
  function openSheet(name) {
    closeSheets(true);
    var sheet = q('[data-kiosk-sheet="' + name + '"]');
    if (!sheet) return;
    opener = document.activeElement;
    openName = name;
    scrim.hidden = false;
    sheet.hidden = false;
    var first = sheet.querySelector('button:not([data-kiosk-close]), input');
    if (first && name !== 'sim') first.focus({ preventScroll: true });
  }
  function closeSheets(silent) {
    qa('[data-kiosk-sheet]').forEach(function (s) { s.hidden = true; });
    scrim.hidden = true;
    if (openName === 'timeout') window.clearInterval(countdownTimer);
    openName = null;
    if (!silent && opener && opener.focus) opener.focus({ preventScroll: true });
  }
  qa('[data-kiosk-close]').forEach(function (b) { b.addEventListener('click', function () { closeSheets(); }); });
  scrim.addEventListener('click', function () {
    if (openName === 'timeout') stay();
    else closeSheets();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && openName) {
      if (openName === 'timeout') stay();
      else closeSheets();
    }
  });

  qa('[data-kiosk-staff]').forEach(function (b) { b.addEventListener('click', function () { touch(); openSheet('staff'); }); });
  qa('[data-kiosk-reason]').forEach(function (b) {
    b.addEventListener('click', function () {
      var v = view();
      var s = v && selectedSize ? v.product.sizes.filter(function (x) { return x.variant_id === selectedSize; })[0] : null;
      sendStaff(b.getAttribute('data-kiosk-reason'), s ? s.size : null);
    });
  });

  var staffBusy = false;
  function sendStaff(reason, size) {
    if (staffBusy) return;
    staffBusy = true;
    touch();
    var v = view();
    api('/api/kiosk/staff', { session_id: session, lang: lang, reason: reason, handle: v ? v.product.handle : undefined, size: size || undefined })
      .then(function (data) { closeSheets(); toast(data.reply || t('staff.sent')); })
      .catch(function () { closeSheets(); toast(t('staff.failed')); })
      .then(function () { staffBusy = false; });
  }

  function openQr(data) {
    if (!data || !data.svg) return;
    q('[data-kiosk-qr]').innerHTML = data.svg; // drawn by our own server (qrcode)
    q('[data-kiosk-qr-url]').textContent = data.url;
    openSheet('qr');
  }

  /* ------------------------------------------------------------------ */
  /* Leaving: the idle reset (spec § 7.1)                                */
  /* ------------------------------------------------------------------ */
  var countdownTimer = null;
  function touch() { lastActivity = Date.now(); }
  ['pointerdown', 'keydown', 'input', 'wheel'].forEach(function (type) {
    document.addEventListener(type, function () { if (openName !== 'timeout') touch(); }, { capture: true, passive: true });
  });

  function hasSomething() {
    var a = assistant();
    return dirty || !!(a && a.lastQuestion && a.lastQuestion()) || lang !== DEFAULT_LANG;
  }

  window.setInterval(function () {
    if (openName === 'timeout' || trayLive || !hasSomething()) return;
    if (Date.now() - lastActivity >= IDLE_MS) warn();
  }, 1000);

  function warn() {
    openSheet('timeout');
    var left = Math.round(WARN_MS / 1000);
    var lead = q('[data-kiosk-timeout-lead]');
    var count = q('[data-kiosk-countdown]');
    function tick() {
      lead.textContent = t('timeout.lead', { n: left });
      count.textContent = String(left);
      if (left-- <= 0) {
        window.clearInterval(countdownTimer);
        resetAll();
      }
    }
    tick();
    countdownTimer = window.setInterval(tick, 1000);
  }
  function stay() {
    window.clearInterval(countdownTimer);
    closeSheets();
    touch();
  }
  q('[data-kiosk-stay]').addEventListener('click', stay);

  function resetAll() {
    window.clearInterval(countdownTimer);
    closeSheets(true);
    scanSeq++;
    reading(false);
    var a = assistant();
    if (a && a.reset) a.reset();
    tray = [];
    trayLive = false;
    items = [];
    current = null;
    selectedSize = null;
    dirty = false;
    lastNoted = null;
    session = newSession();
    simTray = [];
    renderSim();
    setChat(false);
    setLang(DEFAULT_LANG, false);
    show('idle');
    touch();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }
  qa('[data-kiosk-home]').forEach(function (b) { b.addEventListener('click', resetAll); });

  /* ------------------------------------------------------------------ */
  /* Reader status                                                       */
  /* ------------------------------------------------------------------ */
  var readerNode = q('[data-kiosk-reader]');
  var readerText = q('[data-kiosk-reader-text]');
  var readerStatus = CFG.simulator ? 'sim' : 'ready';
  function setReader(status) {
    readerStatus = status;
    var shown = navigator.onLine === false ? 'offline' : status;
    readerNode.setAttribute('data-status', shown);
    readerText.textContent = t({ ready: 'reader.ready', sim: 'reader.sim', off: 'reader.off', offline: 'reader.offline' }[shown]);
  }
  window.addEventListener('online', function () { setReader(readerStatus); });
  window.addEventListener('offline', function () { setReader(readerStatus); });

  /* ------------------------------------------------------------------ */
  /* Source 1 — HID: a reader typing the EPC and Enter                   */
  /* ------------------------------------------------------------------ */
  var hidBuf = '';
  var hidFast = 0;
  var hidLast = 0;
  var hidBatch = [];
  var hidBatchAt = 0;
  var hidTimer = null;

  document.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var now = performance.now();
    var gap = now - hidLast;
    hidLast = now;
    if (e.key === 'Enter') {
      var code = hidBuf.toUpperCase();
      var burst = hidFast >= code.length - 2;
      hidBuf = '';
      hidFast = 0;
      if (EPC_RE.test(code) && burst) {
        // A reader, not a person: keep the code out of the chat box and don't send it.
        e.preventDefault();
        e.stopPropagation();
        stripTyped(e.target, code);
        hidRead(code);
      }
      return;
    }
    if (e.key && e.key.length === 1 && /[0-9a-f]/i.test(e.key)) {
      if (gap > HID_GAP_MS) { hidBuf = ''; hidFast = 0; } else hidFast++;
      hidBuf = (hidBuf + e.key).slice(-32);
    } else if (e.key !== 'Shift') {
      hidBuf = '';
      hidFast = 0;
    }
  }, true);

  function stripTyped(target, code) {
    if (!target || !('value' in target)) return;
    var value = String(target.value);
    if (value.toUpperCase().slice(-code.length) === code) {
      target.value = value.slice(0, -code.length);
      target.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  function hidRead(epc) {
    var now = Date.now();
    if (now - hidBatchAt > HID_BATCH_MS) hidBatch = [];
    hidBatchAt = now;
    if (hidBatch.indexOf(epc) < 0) hidBatch.push(epc);
    window.clearTimeout(hidTimer);
    hidTimer = window.setTimeout(function () { setTray(hidBatch.slice(), 'hid'); }, 150);
  }

  /* ------------------------------------------------------------------ */
  /* Source 2 — bridge: reads with RSSI over a local WebSocket           */
  /* ------------------------------------------------------------------ */
  var seen = {}; // epc → { hits: [ms], last: ms, rssi }
  (function bridge() {
    var param = null;
    try { param = new URLSearchParams(window.location.search).get('bridge'); } catch (e) {}
    if (!param || !window.WebSocket) return;
    var url = /^wss?:\/\//.test(param) ? param : 'ws://127.0.0.1:8765';
    var ws = null;
    function connect() {
      try { ws = new WebSocket(url); } catch (e) { return window.setTimeout(connect, 3000); }
      ws.onopen = function () { setReader('ready'); ws.send(JSON.stringify({ type: 'start' })); };
      ws.onclose = function () { setReader('off'); window.setTimeout(connect, 3000); };
      ws.onmessage = function (msg) {
        var data;
        try { data = JSON.parse(msg.data); } catch (e) { return; }
        if (data.type === 'status') setReader(data.reader === 'connected' ? 'ready' : 'off');
        if (data.type !== 'tags' || !Array.isArray(data.tags)) return;
        var now = Date.now();
        data.tags.forEach(function (tag) {
          var epc = String(tag.epc || '').toUpperCase();
          if (!EPC_RE.test(epc)) return;
          if (typeof tag.rssi === 'number' && tag.rssi < RSSI_MIN) return;
          var s = seen[epc] || (seen[epc] = { hits: [], last: 0, on: false });
          s.hits.push(now);
          s.last = now;
        });
      };
    }
    connect();
    window.setInterval(function () {
      var now = Date.now();
      var on = [];
      Object.keys(seen).forEach(function (epc) {
        var s = seen[epc];
        s.hits = s.hits.filter(function (h) { return now - h <= STABLE_MS; });
        if (!s.on && s.hits.length >= STABLE_HITS) s.on = true;
        if (s.on && now - s.last > LIFT_MS) s.on = false;
        if (s.on) on.push(epc);
        else if (now - s.last > LIFT_MS * 5) delete seen[epc];
      });
      setTray(on, 'bridge');
    }, 250);
  })();

  /* ------------------------------------------------------------------ */
  /* Source 3 — simulator                                                */
  /* ------------------------------------------------------------------ */
  var simTray = [];
  var simData = null;
  var simList = q('[data-kiosk-sim-list]');
  var simSearch = q('[data-kiosk-sim-search]');

  function renderSim() {
    if (!simList || !simData) return;
    var term = simSearch ? simSearch.value.trim().toLowerCase() : '';
    simList.textContent = '';
    simData.filter(function (p) {
      return !term || p.title.toLowerCase().indexOf(term) >= 0 || p.sku.toLowerCase().indexOf(term) >= 0;
    }).forEach(function (p) {
      var li = el('li', 'kiosk-sim__item');
      li.appendChild(img(p.image, ''));
      var body = el('div', 'kiosk-sim__body');
      body.appendChild(el('span', 'kiosk-sim__title', p.title));
      body.appendChild(el('span', 'kiosk-sim__sku', p.sku));
      var sizes = el('div', 'kiosk-sim__sizes');
      p.sizes.forEach(function (s) {
        var b = button(null, s.size, { 'data-sim-epc': s.epc || '', 'aria-pressed': String(!!s.epc && simTray.indexOf(s.epc) >= 0) });
        if (!s.epc) b.disabled = true;
        sizes.appendChild(b);
      });
      var first = p.sizes[0];
      if (first) {
        var sold = button('is-sold', t('sim.sold'), { 'data-sim-epc': first.sold, 'aria-pressed': String(simTray.indexOf(first.sold) >= 0) });
        sizes.appendChild(sold);
      }
      body.appendChild(sizes);
      li.appendChild(body);
      simList.appendChild(li);
    });
  }

  function simToggle(epc) {
    epc = String(epc || '').trim().toUpperCase();
    if (!EPC_RE.test(epc)) return;
    var i = simTray.indexOf(epc);
    if (i >= 0) simTray.splice(i, 1);
    else simTray.push(epc);
    setTray(simTray.slice(), 'sim');
    renderSim();
    if (i < 0) closeSheets(true);
  }

  var simOpen = q('[data-kiosk-sim-open]');
  if (simOpen) {
    simOpen.addEventListener('click', function () {
      openSheet('sim');
      if (simData) return renderSim();
      api('/api/kiosk/simulator').then(function (data) { simData = data.products || []; renderSim(); }).catch(function () { toast(t('error.network')); });
    });
    simList.addEventListener('click', function (e) {
      var b = e.target.closest('[data-sim-epc]');
      if (b && !b.disabled) simToggle(b.getAttribute('data-sim-epc'));
    });
    simSearch.addEventListener('input', renderSim);
    q('[data-kiosk-sim-epc]').addEventListener('submit', function (e) {
      e.preventDefault();
      var input = e.target.querySelector('input');
      simToggle(input.value);
      input.value = '';
    });
    q('[data-kiosk-sim-clear]').addEventListener('click', function () {
      simTray = [];
      setTray([], 'sim');
      renderSim();
      closeSheets(true);
    });
    q('[data-kiosk-sim-unknown]').addEventListener('click', function () {
      var hex = 'E2';
      for (var i = 0; i < 22; i++) hex += '0123456789ABCDEF'[Math.floor(Math.random() * 16)];
      simTray = [hex];
      setTray(simTray.slice(), 'sim');
      renderSim();
      closeSheets(true);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Start — after assistant.js, so window.modaAssistant is there        */
  /* ------------------------------------------------------------------ */
  function start() {
    setReader(readerStatus);
    chatCopy();
    renderPrompts();
    updateChat();
  }
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start);
})();
