/*
 * MODA shopping assistant — runs the chat rendered by components/ContactBubble.tsx
 * and talks to POST /api/assistant. Spec: docs/ASSISTANT-UX.md, and
 * docs/ASSISTANT-WORKSPACE.md for the /assistant page (page mode), tool cards
 * and the style profile.
 *
 * Tools (size finder, colour match, order tracking …) are messages with
 * role 'tool' whose cards are drawn by public/assistant-tools.js, through the
 * small API published at the end of this file (window.modaAssistant).
 *
 * Plain JavaScript like public/theme.js: React never hydrates the page body
 * (components/StaticBody), and every navigation is a full page load, so the
 * conversation lives in sessionStorage and the layout choice (docked, expanded)
 * in localStorage.
 *
 * Safety: server text is only ever set with textContent, and only same-site
 * paths become links.
 */
(function () {
  'use strict';

  var activeGlobalCleanup = null;
  var boundRoots = typeof WeakSet === 'function' ? new WeakSet() : null;
  var boundForms = typeof WeakSet === 'function' ? new WeakSet() : null;

  function isRootBound(n) {
    return boundRoots ? boundRoots.has(n) : !!n.__assistantInit;
  }
  function markRootBound(n) {
    if (boundRoots) boundRoots.add(n);
    else n.__assistantInit = true;
  }
  function isFormBound(f) {
    return boundForms ? boundForms.has(f) : !!f.__assistantBound;
  }
  function markFormBound(f) {
    if (boundForms) boundForms.add(f);
    else f.__assistantBound = true;
  }

  function bootAssistant(root) {
    if (!root) return;
    var boundForm = root.querySelector('[data-assistant-form]');
    if (isRootBound(root) && (!boundForm || isFormBound(boundForm))) return;
    markRootBound(root);
    if (boundForm) markFormBound(boundForm);

    if (activeGlobalCleanup) {
      try { activeGlobalCleanup(); } catch (e) {}
      activeGlobalCleanup = null;
    }
    var globalListeners = [];
    function onGlobal(target, type, fn) {
      target.addEventListener(type, fn);
      globalListeners.push(function () { target.removeEventListener(type, fn); });
    }
    activeGlobalCleanup = function () {
      for (var i = 0; i < globalListeners.length; i++) globalListeners[i]();
      globalListeners = [];
    };

  var STORE_KEY = 'moda:assistant';
  var UI_KEY = 'moda:assistant:ui';
  var PROFILE_KEY = 'moda:profile';
  var TOOLS = ['colour', 'size', 'order', 'request', 'contact', 'verify'];
  var MAX_KEPT = 40;
  var HISTORY_SENT = 6;
  var MAX_CHARS = 500;
  var NAME = root.getAttribute('data-assistant-name') || 'Trợ lý AI';
  /* The /assistant page: the chat is part of the page, always open. */
  var embedded = root.hasAttribute('data-embedded');
  /*
   * The in-store kiosk (/kiosk, public/kiosk.js; docs/architecture/rfid_self_scan_kiosk.md § 7.3):
   * no style profile, only the tools that make sense on a shared screen, product links open on the
   * kiosk instead of leaving it, and every message carries the products on the tray (setKiosk).
   */
  var kiosk = root.hasAttribute('data-kiosk');
  var KIOSK_TOOLS = ['size'];
  var kioskCtx = null;
  /* Copy kiosk.js can translate (setLabels). */
  var labels = {
    online: 'Đang trực tuyến · trả lời ngay', thinking: 'Đang soạn trả lời…', offline: 'Mất kết nối, bạn kiểm tra mạng nha',
    view: 'Xem', similar: 'Mẫu tương tự', soldOut: 'Hết hàng', edit: 'Sửa', retry: 'Thử lại', tools: {}
  };

  function q(sel) { return root.querySelector(sel); }
  var html = document.documentElement;
  var toggle = q('[data-assistant-toggle]');
  var panel = q('[data-assistant-panel]');
  var log = q('[data-assistant-log]');
  var chips = q('[data-assistant-chips]');
  var form = q('[data-assistant-form]');
  var input = q('[data-assistant-input]');
  var send = q('[data-assistant-send]');
  var hint = q('[data-assistant-hint]');
  var jump = q('[data-assistant-jump]');
  var announcer = q('[data-assistant-announce]');
  var statusText = q('[data-assistant-status-text]');
  var unread = q('[data-assistant-unread]');
  var expandBtn = q('[data-assistant-expand]');
  var dockBtn = q('[data-assistant-dock]');
  var composer = q('.assistant__composer');

  var mqSheet = window.matchMedia('(max-width: 639.98px)');
  var mqWide = window.matchMedia('(min-width: 1024px)');
  var mqDock = window.matchMedia('(min-width: 1280px)');
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ------------------------------------------------------------------ */
  /* Storage                                                             */
  /* ------------------------------------------------------------------ */
  function readJSON(store, key, fallback) {
    try {
      var v = JSON.parse(window[store].getItem(key));
      return v == null ? fallback : v;
    } catch (e) { return fallback; }
  }
  function writeJSON(store, key, value) {
    try { window[store].setItem(key, JSON.stringify(value)); } catch (e) {}
  }

  var history = readJSON('sessionStorage', STORE_KEY, []);
  if (!Array.isArray(history)) history = [];
  /*
   * The server-side conversation (lib/conversations): its id, who owns it now
   * (assistant | staff) and the last stored message id this page has shown.
   * While a staff member owns it the AI stays silent and their messages arrive
   * by polling GET /api/conversations/<id>. The kiosk has none.
   */
  var CONV_KEY = STORE_KEY + ':conversation';
  var conversation = kiosk ? null : readJSON('sessionStorage', CONV_KEY, null);
  if (!conversation || typeof conversation.id !== 'string') conversation = null;
  var lastServerId = conversation && typeof conversation.lastId === 'number' ? conversation.lastId : 0;
  var pollTimer = null;
  var polling = false;
  var ui = readJSON('localStorage', UI_KEY, {});
  if (!ui || typeof ui !== 'object') ui = {};

  function save() {
    // Drop the oldest messages first.
    writeJSON('sessionStorage', STORE_KEY, history.slice(-MAX_KEPT));
  }
  function saveUi() { writeJSON('localStorage', UI_KEY, { docked: !!ui.docked, expanded: !!ui.expanded }); }

  /* The style profile (season, sizes, fit), sent with every message; measurements stay on the device. */
  function profileForServer() {
    if (kiosk) return null;
    var p = readJSON('localStorage', PROFILE_KEY, null);
    if (!p || typeof p !== 'object') return null;
    var out = { season: p.season || null, sizes: p.sizes || {}, fit: p.fit || null };
    return out.season || out.fit || Object.keys(out.sizes).length ? out : null;
  }

  var seq = 0;
  function uid() { return Date.now().toString(36) + (seq++).toString(36); }

  /* ------------------------------------------------------------------ */
  /* State                                                               */
  /* ------------------------------------------------------------------ */
  var busy = false;
  var xhr = null;          // the request in flight: { abort }
  var pendingTimer = null;
  var typingRow = null;
  var opener = null;
  var editing = null;      // { removed: [...messages] }
  var inerted = [];
  var lastQuickAdd = null;
  /* Tool cards by message id, kept across re-renders so a half-filled form or a running camera survives. */
  var toolRenderers = {};
  var toolNodes = {};
  /* Rich parts of a reply (palette, order status …), drawn by assistant-tools.js: m.blocks = [{ type, data }]. */
  var blockRenderers = {};

  /* ------------------------------------------------------------------ */
  /* DOM helpers                                                         */
  /* ------------------------------------------------------------------ */
  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }
  function svg(paths, size) {
    var s = size || 14;
    var wrap = document.createElement('span');
    wrap.setAttribute('aria-hidden', 'true');
    wrap.style.display = 'inline-flex';
    wrap.innerHTML = '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + paths + '</svg>';
    return wrap;
  }
  var ICON_COPY = '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>';
  var ICON_RETRY = '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>';
  var ICON_EDIT = '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>';
  var ICON_ALERT = '<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/>';

  function safeUrl(url) {
    return typeof url === 'string' && url.charAt(0) === '/' && url.charAt(1) !== '/' && url.charAt(1) !== '\\' ? url : null;
  }
  function safeImage(src) {
    if (typeof src !== 'string') return null;
    if (/^data:image\/(jpeg|png|webp);base64,/.test(src)) return src;
    if (/^https:\/\//.test(src) || safeUrl(src)) return src;
    return null;
  }
  function announce(text) {
    announcer.textContent = '';
    window.setTimeout(function () { announcer.textContent = text; }, 60);
  }
  function setHint(text, isError) {
    var next = text || '';
    if (hint.textContent !== next) hint.textContent = next;
    hint.classList.toggle('is-error', !!isError);
  }

  /* ------------------------------------------------------------------ */
  /* Scrolling                                                           */
  /* ------------------------------------------------------------------ */
  function nearBottom() { return log.scrollHeight - log.scrollTop - log.clientHeight < 80; }
  function scrollDown(force) {
    if (force || nearBottom()) {
      log.scrollTop = log.scrollHeight;
      jump.hidden = true;
    } else {
      jump.style.bottom = composer.offsetHeight + 12 + 'px';
      jump.hidden = false;
    }
  }
  log.addEventListener('scroll', function () { if (nearBottom()) jump.hidden = true; });
  jump.addEventListener('click', function () {
    log.scrollTo({ top: log.scrollHeight, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
    jump.hidden = true;
    input.focus({ preventScroll: true });
  });

  /* ------------------------------------------------------------------ */
  /* Rendering                                                           */
  /* ------------------------------------------------------------------ */
  function avatar() {
    var a = el('span', 'assistant-msg__avatar');
    a.setAttribute('aria-hidden', 'true');
    a.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M12 2.5 14.2 9 21 11.5l-6.8 2.5L12 20.5 9.8 14 3 11.5 9.8 9 12 2.5Z"/></svg>';
    return a;
  }
  /* A staff member's initial instead of the assistant's sparkle. */
  function staffAvatar(name) {
    var a = el('span', 'assistant-msg__avatar assistant-msg__avatar--staff', String(name || 'N').charAt(0).toUpperCase());
    a.setAttribute('aria-hidden', 'true');
    return a;
  }

  function actionButton(label, icon, onClick) {
    var b = el('button', 'assistant-msg__action');
    b.type = 'button';
    b.appendChild(svg(icon));
    b.appendChild(el('span', null, label));
    b.addEventListener('click', onClick);
    return b;
  }

  function card(p) {
    var url = safeUrl(p.url);
    if (!url) return null;
    var item = el('li', 'assistant-card');
    var media = el('a', 'assistant-card__media');
    media.href = url;
    media.tabIndex = -1;
    media.setAttribute('aria-hidden', 'true');
    var src = safeImage(p.image);
    if (src) {
      var img = el('img');
      img.src = src;
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      media.appendChild(img);
    }
    item.appendChild(media);

    var cardBody = el('div', 'assistant-card__body');
    if (p.vendor) cardBody.appendChild(el('span', 'assistant-card__vendor', p.vendor));
    var title = el('a', 'assistant-card__title', p.title);
    title.href = url;
    cardBody.appendChild(title);
    if (p.note) cardBody.appendChild(el('span', 'assistant-card__note', p.note));
    var prices = el('div', 'assistant-card__prices');
    prices.appendChild(el('span', 'assistant-card__price' + (p.compare_at_price ? ' is-sale' : ''), p.price));
    if (p.compare_at_price) {
      var was = el('s', 'assistant-card__compare', p.compare_at_price);
      was.setAttribute('aria-label', 'giá gốc ' + p.compare_at_price);
      prices.appendChild(was);
    }
    cardBody.appendChild(prices);

    var actions = el('div', 'assistant-card__actions');
    var action;
    if (kiosk) {
      // No cart on the kiosk: the card opens the product on the kiosk screen.
      action = el('a', 'assistant-card__action', p.available === false ? labels.soldOut : labels.view);
      action.href = url;
      action.setAttribute('aria-label', labels.view + ' ' + p.title);
    } else if (p.available === false) {
      action = el('button', 'assistant-card__action', 'Hết hàng');
      action.type = 'button';
      action.disabled = true;
    } else if (p.variant_id) {
      // theme.js handles [data-quick-add]: adds, then opens the cart drawer.
      action = el('button', 'assistant-card__action', 'Thêm vào giỏ');
      action.type = 'button';
      action.setAttribute('data-quick-add', String(p.variant_id));
      action.setAttribute('aria-label', 'Thêm ' + p.title + ' vào giỏ');
    } else {
      action = el('a', 'assistant-card__action', 'Chọn màu, size');
      action.href = url;
      action.setAttribute('aria-label', 'Chọn màu, size cho ' + p.title);
    }
    actions.appendChild(action);
    var similar = el('button', 'assistant-card__similar', labels.similar);
    similar.type = 'button';
    similar.setAttribute('data-assistant-similar', url);
    similar.setAttribute('data-title', p.title);
    similar.setAttribute('aria-label', 'Tìm mẫu tương tự ' + p.title);
    actions.appendChild(similar);
    cardBody.appendChild(actions);
    item.appendChild(cardBody);
    return item;
  }

  var TOOL_LABELS = { colour: 'Tìm màu hợp da', size: 'Tính size', order: 'Tra cứu đơn hàng', request: 'Yêu cầu đổi trả', contact: 'Nhắn cho shop', verify: 'Kiểm tra tin nhắn lạ' };

  function isLastUser(m) {
    for (var i = history.length - 1; i >= 0; i--) if (history[i].role === 'user') return history[i] === m;
    return false;
  }
  /* The latest reply, ignoring tool cards and notes after it. */
  function isLastBot(m) {
    for (var i = history.length - 1; i >= 0; i--) {
      if (history[i].role === 'user') return false;
      if (history[i].role === 'bot') return history[i] === m;
    }
    return false;
  }

  function toolMessage(m) {
    if (m.done) {
      var note = el('p', 'assistant-system', m.summary || 'Done');
      note.setAttribute('data-id', m.id);
      return note;
    }
    var entry = toolNodes[m.id];
    if (!entry) {
      var render = toolRenderers[m.tool];
      var node = el('div', 'assistant-tool');
      node.setAttribute('role', 'group');
      node.setAttribute('data-tool', m.tool);
      entry = { node: node, destroy: null, pause: null };
      if (render) {
        var made = render(m, node, api);
        entry.destroy = made && made.destroy ? made.destroy : null;
        entry.pause = made && made.pause ? made.pause : null;
      } else {
        node.appendChild(el('p', 'assistant-tool__error', 'Công cụ này đang tạm lỗi, bạn tải lại trang giúp mình nha.'));
      }
      toolNodes[m.id] = entry;
    }
    entry.node.setAttribute('data-id', m.id);
    return entry.node;
  }
  /* The chat went out of view (closed, or the tab hidden): tools release the camera. */
  function pauseTools() {
    Object.keys(toolNodes).forEach(function (id) {
      var entry = toolNodes[id];
      if (entry.pause) { try { entry.pause(); } catch (e) {} }
    });
  }
  onGlobal(document, 'visibilitychange', function () {
    if (document.hidden) pauseTools();
    // Polling waits while the tab is hidden; catch up as soon as it is shown again.
    else schedulePoll(true);
  });

  function dropToolNode(id) {
    var entry = toolNodes[id];
    if (!entry) return;
    delete toolNodes[id];
    if (entry.destroy) { try { entry.destroy(); } catch (e) {} }
  }

  function appendInline(parent, str) {
    var re = /(\*\*[^*]+\*\*|`[^`]+`)/g;
    var last = 0;
    var match;
    while ((match = re.exec(str)) !== null) {
      if (match.index > last) parent.appendChild(document.createTextNode(str.slice(last, match.index)));
      var token = match[0];
      if (token.indexOf('**') === 0) {
        var strong = document.createElement('strong');
        strong.textContent = token.slice(2, -2);
        parent.appendChild(strong);
      } else {
        var code = document.createElement('code');
        code.textContent = token.slice(1, -1);
        parent.appendChild(code);
      }
      last = re.lastIndex;
    }
    if (last < str.length) parent.appendChild(document.createTextNode(str.slice(last)));
  }

  function renderFormattedText(container, text) {
    container.textContent = '';
    var lines = String(text || '').split(/\r?\n/);
    var list = null;
    function flushList() {
      if (list) {
        container.appendChild(list);
        list = null;
      }
    }
    lines.forEach(function (raw) {
      var line = raw.trim();
      if (!line) {
        flushList();
        return;
      }
      var bullet = line.match(/^[-*•]\s+(.*)$/);
      var ordered = !bullet ? line.match(/^(\d+)\.\s+(.*)$/) : null;
      if (bullet || ordered) {
        if (!list) {
          list = document.createElement(bullet ? 'ul' : 'ol');
          list.style.margin = '6px 0';
          list.style.paddingLeft = '18px';
        }
        var li = document.createElement('li');
        li.style.margin = '3px 0';
        appendInline(li, bullet ? bullet[1] : ordered[2]);
        list.appendChild(li);
        return;
      }
      flushList();
      var heading = line.match(/^#{1,4}\s+(.*)$/);
      var p = document.createElement('p');
      p.style.margin = '4px 0';
      if (heading) {
        var strong = document.createElement('strong');
        appendInline(strong, heading[1]);
        p.appendChild(strong);
      } else {
        appendInline(p, line);
      }
      container.appendChild(p);
    });
    flushList();
    if (!container.childNodes.length && text) container.textContent = text;
  }

  function message(m) {
    if (m.role === 'tool') return toolMessage(m);
    if (m.role === 'system') {
      var sys = el('p', 'assistant-system', m.text);
      sys.setAttribute('data-id', m.id);
      return sys;
    }
    var isStaff = m.role === 'staff';
    var row = el('div', 'assistant-msg assistant-msg--' + (m.role === 'user' ? 'user' : 'bot') + (isStaff ? ' assistant-msg--staff' : ''));
    row.setAttribute('data-id', m.id);
    if (isStaff) row.appendChild(staffAvatar(m.author));
    else if (m.role !== 'user') row.appendChild(avatar());
    var content = el('div', 'assistant-msg__content');
    if (isStaff) content.appendChild(el('span', 'assistant-msg__author', (m.author || 'Nhân viên') + ' · Nhân viên MODA'));

    // bubble: false: a block draws the text itself (the verdict card of a message check).
    var bare = m.bubble === false && !m.error && (m.blocks || []).some(function (b) { return b && blockRenderers[b.type]; });
    if ((m.text || m.role !== 'user') && !bare) {
      var bubble = el('div', 'assistant-msg__bubble' + (m.error ? ' is-error' : ''));
      if (m.error) bubble.appendChild(svg(ICON_ALERT, 16));
      if (m.role === 'user') bubble.appendChild(el('span', null, m.text));
      else {
        var bodySpan = el('span', null, '');
        renderFormattedText(bodySpan, m.text);
        bubble.appendChild(bodySpan);
      }
      content.appendChild(bubble);
    }

    (m.blocks || []).forEach(function (b) {
      var render = b && blockRenderers[b.type];
      if (!render) return;
      try {
        var node = render(b.data || {}, m, api);
        if (node) content.appendChild(node);
      } catch (e) {}
    });

    if (m.products && m.products.length) {
      var list = el('ul', 'assistant-cards');
      list.setAttribute('aria-label', 'Sản phẩm gợi ý');
      m.products.forEach(function (p) {
        var c = card(p);
        if (c) list.appendChild(c);
      });
      content.appendChild(list);
    }
    if ((m.links && m.links.length) || m.error) {
      var links = el('div', 'assistant-links');
      (m.links || []).forEach(function (l) {
        var url = safeUrl(l.url);
        if (!url) return;
        var a = el('a', 'assistant-link', l.label);
        a.href = url;
        links.appendChild(a);
      });
      if (m.error && m.retryable !== false) {
        var retry = el('button', 'assistant-link', 'Thử lại');
        retry.type = 'button';
        retry.addEventListener('click', function () { retryFrom(m); });
        links.appendChild(retry);
      }
      content.appendChild(links);
    }
    if (m.role === 'bot' && !m.error && isLastBot(m) && m.followups && m.followups.length) {
      var fu = el('div', 'assistant-followups');
      fu.setAttribute('aria-label', 'Gợi ý hỏi tiếp');
      m.followups.forEach(function (f) {
        var chip = el('button', 'assistant__chip', f);
        chip.type = 'button';
        chip.setAttribute('data-assistant-prompt', f);
        fu.appendChild(chip);
      });
      content.appendChild(fu);
    }
    if (m.role === 'bot' && !m.error && isLastBot(m) && m.tools && m.tools.length) {
      var offers = el('div', 'assistant-followups');
      offers.setAttribute('aria-label', 'Công cụ');
      m.tools.forEach(function (t) {
        if (TOOLS.indexOf(t) < 0 || (kiosk && KIOSK_TOOLS.indexOf(t) < 0)) return;
        var chip = el('button', 'assistant__chip assistant__chip--tool', labels.tools[t] || TOOL_LABELS[t]);
        chip.type = 'button';
        chip.setAttribute('data-assistant-tool', t);
        offers.appendChild(chip);
      });
      content.appendChild(offers);
    }

    var tools = el('div', 'assistant-msg__actions');
    if (m.role === 'user' && isLastUser(m)) {
      tools.appendChild(actionButton(labels.edit, ICON_EDIT, function () { startEdit(m); }));
    }
    if (m.role === 'bot' && !m.error) {
      // Nothing to copy to on a shared kiosk.
      var copy = kiosk ? null : actionButton('Sao chép', ICON_COPY, function () {
        var label = copy.lastChild;
        var done = function (ok) {
          label.textContent = ok ? 'Đã chép' : 'Chép không được';
          window.setTimeout(function () { label.textContent = 'Sao chép'; }, 2000);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(m.text).then(function () { done(true); }, function () { done(false); });
        } else done(false);
      });
      if (copy) tools.appendChild(copy);
      if (isLastBot(m) && !m.fromTool) tools.appendChild(actionButton(labels.retry, ICON_RETRY, function () { retryFrom(m); }));
    }
    if (tools.childNodes.length) content.appendChild(tools);

    row.appendChild(content);
    return row;
  }

  function renderHistory() {
    Object.keys(toolNodes).forEach(function (id) {
      if (!history.some(function (m) { return m.id === id && !m.done; })) dropToolNode(id);
    });
    log.querySelectorAll('[data-id]').forEach(function (n) { n.parentNode.removeChild(n); });
    if (typingRow && typingRow.parentNode) typingRow.parentNode.removeChild(typingRow);
    history.forEach(function (m) { log.appendChild(message(m)); });
    if (typingRow) log.appendChild(typingRow);
    chips.hidden = history.length > 0;
    scrollDown(true);
  }

  /* Re-render only what changes when a message is added: the previous reply loses
     its follow-ups and Retry, the previous user message loses Edit. */
  function append(m) {
    history.push(m);
    save();
    var top = log.scrollTop;
    var follow = m.role === 'user' || nearBottom();
    log.querySelectorAll('[data-id]').forEach(function (n) { n.parentNode.removeChild(n); });
    history.forEach(function (h) { log.appendChild(message(h)); });
    if (typingRow) log.appendChild(typingRow);
    chips.hidden = true;
    if (follow) scrollDown(true);
    else {
      log.scrollTop = top;
      scrollDown(false);
    }
  }

  function showTyping() {
    typingRow = el('div', 'assistant-msg assistant-msg--bot assistant-msg--typing');
    typingRow.appendChild(avatar());
    var bubble = el('div', 'assistant-msg__bubble');
    bubble.setAttribute('role', 'img');
    bubble.setAttribute('aria-label', 'Trợ lý đang soạn');
    for (var i = 0; i < 3; i++) bubble.appendChild(el('span', 'assistant-dot'));
    typingRow.appendChild(bubble);
    var near = nearBottom();
    log.appendChild(typingRow);
    if (near) scrollDown(true);
  }
  function hideTyping() {
    window.clearTimeout(pendingTimer);
    if (typingRow && typingRow.parentNode) typingRow.parentNode.removeChild(typingRow);
    typingRow = null;
  }

  /* ------------------------------------------------------------------ */
  /* Status, send button, hint                                           */
  /* ------------------------------------------------------------------ */
  function setStatus() {
    var offline = navigator.onLine === false;
    root.classList.toggle('is-offline', offline);
    var withStaff = conversation && conversation.owner === 'staff';
    root.classList.toggle('is-with-staff', !!withStaff);
    statusText.textContent = offline
      ? labels.offline
      : withStaff
        ? 'Nhân viên ' + (conversation.staff || '') + ' đang hỗ trợ bạn'
        : busy ? labels.thinking : conversation && conversation.waitingHuman ? 'Đang chờ nhân viên · trợ lý AI vẫn trả lời' : labels.online;
  }
  onGlobal(window, 'online', function () { setStatus(); sync(); });
  onGlobal(window, 'offline', function () { setStatus(); sync(); });

  function sync() {
    var len = input.value.length;
    var hasText = input.value.trim().length > 0;
    var over = len > MAX_CHARS;
    var offline = navigator.onLine === false;
    var can = !busy && !over && !offline && hasText;
    send.disabled = !can;
    send.setAttribute('aria-disabled', String(!can));

    if (over) setHint(len + ' / ' + MAX_CHARS + ' ký tự, bạn rút gọn tin nhắn để gửi nha', true);
    else if (offline) setHint('Bạn đang mất mạng. Tin nhắn sẽ gửi khi có mạng lại.', true);
    else if (editing) setHint('Đang sửa tin nhắn vừa gửi, bấm Esc để hủy');
    else if (len > MAX_CHARS - 50) setHint(len + ' / ' + MAX_CHARS);
    else setHint('');
  }

  function setBusy(state) {
    busy = state;
    root.classList.toggle('is-busy', state);
    log.setAttribute('aria-busy', String(state));
    setStatus();
    sync();
  }

  /* ------------------------------------------------------------------ */
  /* Conversation                                                        */
  /* ------------------------------------------------------------------ */
  function historyPayload() {
    var out = [];
    for (var i = history.length - 1; i >= 0 && out.length < HISTORY_SENT; i--) {
      var m = history[i];
      if ((m.role !== 'user' && m.role !== 'bot') || m.error) continue;
      out.unshift({ role: m.role, text: String(m.text || '').slice(0, MAX_CHARS), turn: m.turn || null });
    }
    return out;
  }

  /*
   * ask(text, opts)
   *   opts.similar product URL  — "Similar" on a card
   *   opts.again   true         — retry: the user message is already in history
   */
  function ask(text, opts) {
    opts = opts || {};
    text = String(text || '').trim();
    if (busy || (!text && !opts.similar)) return;
    if (text.length > MAX_CHARS) return;

    var payloadHistory = historyPayload();
    var mine;
    if (!opts.again) {
      mine = { id: uid(), role: 'user', text: text };
      if (opts.similar) mine.similar = opts.similar;
      append(mine);
    }
    editing = null;
    setBusy(true);
    pendingTimer = window.setTimeout(showTyping, 150);

    function finish() {
      xhr = null;
      hideTyping();
      setBusy(false);
      if (!mqSheet.matches && isOpen()) input.focus({ preventScroll: true });
    }
    function fail(textMsg, retryable) {
      append({ id: uid(), role: 'bot', error: true, text: textMsg, retryable: retryable !== false });
      announce('Trợ lý: ' + textMsg);
      finish();
      markUnread();
    }
    var NOT_CONNECTED = 'Xin lỗi, mình chưa kết nối được. Bạn thử lại giúp mình nha.';

    var controller = typeof window.AbortController === 'function' ? new window.AbortController() : null;
    xhr = controller ? { abort: function () { controller.abort(); } } : null;

    window.fetch('/api/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: text, history: payloadHistory, conversation_id: conversation ? conversation.id : undefined, similar: opts.similar || undefined, profile: profileForServer() || undefined, kiosk: kiosk && kioskCtx ? kioskCtx : undefined }),
      signal: controller ? controller.signal : undefined
    }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (data) {
        if (res.ok && data && typeof data.reply === 'string') {
          try {
            takeReply(data);
          } finally {
            finish();
            markUnread();
          }
          return;
        }
        if (res.status === 429) return fail('Bạn nhắn hơi nhanh, chờ chút rồi gửi lại nha.', true);
        var err = data && data.error ? data.error : {};
        fail(err.message || NOT_CONNECTED, true);
      });
    }).catch(function (err) {
      if (err && err.name === 'AbortError') {
        // Cancelled: take the message back into the composer.
        if (mine) {
          history = history.filter(function (h) { return h !== mine; });
          save();
          input.value = mine.text;
          grow();
        }
        renderHistory();
        finish();
        announce('Đã hủy tin nhắn');
        return;
      }
      fail(navigator.onLine === false ? 'Bạn đang mất mạng. Kiểm tra kết nối rồi thử lại nha.' : NOT_CONNECTED, true);
    });
  }

  /* A reply from /api/assistant (or a tool that answers with products) into the conversation. */
  function addReply(data, fromTool) {
    if (data.notice) append({ id: uid(), role: 'system', text: String(data.notice) });
    var reply = {
      id: uid(),
      role: 'bot',
      text: String(data.reply || ''),
      products: Array.isArray(data.products) ? data.products : [],
      links: Array.isArray(data.links) ? data.links : [],
      followups: Array.isArray(data.followups) ? data.followups.slice(0, 4) : [],
      tools: Array.isArray(data.tools) ? data.tools.slice(0, 3) : [],
      blocks: Array.isArray(data.blocks) ? data.blocks : [],
      turn: data.turn || null
    };
    if (data.bubble === false) reply.bubble = false;
    // A tool's answer has no question of its own to resend.
    if (fromTool) reply.fromTool = true;
    append(reply);
    var n = reply.products.length;
    announce('Trợ lý: ' + reply.text + (n ? ' Có ' + n + ' sản phẩm.' : ''));
    markUnread();
    return reply;
  }

  /* ------------------------------------------------------------------ */
  /* Server-side conversation: hand-over to a staff member               */
  /* ------------------------------------------------------------------ */
  var POLL_WITH_STAFF_MS = 2500;
  var POLL_IDLE_MS = 15000;

  /* A reply from /api/assistant: the conversation it belongs to, then the reply itself
     unless the AI had to stay silent because a person owns the conversation. */
  function takeReply(data) {
    // The poll cursor (lastServerId) is moved by the poll alone: a staff message can be
    // older than this reply's own message ids, and skipping past it would lose it.
    if (data.conversation) rememberConversation(data.conversation);
    if (data.handed_over) {
      setStatus();
      return null;
    }
    return addReply(data);
  }

  function saveConversation() {
    if (!conversation) {
      try { window.sessionStorage.removeItem(CONV_KEY); } catch (e) {}
      return;
    }
    conversation.lastId = lastServerId;
    writeJSON('sessionStorage', CONV_KEY, conversation);
  }
  /* "lan" → "Lan" for the shopper. */
  function staffName(name) {
    var n = String(name || '').trim();
    return n ? n.charAt(0).toUpperCase() + n.slice(1) : '';
  }

  /* Who owns the conversation now. Tells the shopper when a person joins or hands back. */
  function rememberConversation(c) {
    if (kiosk || !c || typeof c.id !== 'string') return;
    var before = conversation && conversation.id === c.id ? conversation : null;
    if (!before) lastServerId = 0;
    conversation = { id: c.id, owner: c.owner, staff: staffName(c.staff) || null, waitingHuman: !!c.waitingHuman, version: c.version, lastId: lastServerId };
    var wasStaff = before && before.owner === 'staff';
    if (c.owner === 'staff' && !wasStaff) {
      append({ id: uid(), role: 'system', text: 'Nhân viên ' + staffName(c.staff) + ' đã vào hỗ trợ bạn. Trợ lý AI tạm dừng.' });
      announce('Nhân viên ' + staffName(c.staff) + ' đã vào hỗ trợ bạn.');
      markUnread();
    } else if (wasStaff && c.owner !== 'staff') {
      append({ id: uid(), role: 'system', text: 'Nhân viên đã chuyển lại cho trợ lý AI.' });
    }
    saveConversation();
    setStatus();
    schedulePoll();
  }

  /* Polls while a person is involved (fast) or the chat is open (slowly), so staff messages arrive. */
  function schedulePoll(soon) {
    window.clearTimeout(pollTimer);
    pollTimer = null;
    if (kiosk || !conversation) return;
    var withPeople = conversation.owner === 'staff' || conversation.waitingHuman;
    if (!withPeople && !isOpen()) return;
    pollTimer = window.setTimeout(poll, soon ? 300 : withPeople ? POLL_WITH_STAFF_MS : POLL_IDLE_MS);
  }
  function poll() {
    pollTimer = null;
    if (!root.isConnected || !conversation) return;
    if (polling || document.hidden) return schedulePoll();
    polling = true;
    var id = conversation.id;
    window.fetch('/api/conversations/' + encodeURIComponent(id) + '?after=' + lastServerId, { headers: { Accept: 'application/json' }, cache: 'no-store' })
      .then(function (res) {
        if (res.status === 404 && conversation && conversation.id === id) {
          // The conversation is gone on the server: the next message starts a new one.
          conversation = null;
          lastServerId = 0;
          saveConversation();
          setStatus();
          return null;
        }
        return res.ok ? res.json() : null;
      })
      .then(function (data) {
        if (!data || !conversation || conversation.id !== id) return;
        rememberConversation(data.conversation);
        var fresh = 0;
        (data.messages || []).forEach(function (m) {
          if (typeof m.id !== 'number' || m.id <= lastServerId) return;
          lastServerId = m.id;
          // The shopper's own messages and the AI's replies already came with /api/assistant.
          if (m.role !== 'staff') return;
          append({ id: 's' + m.id, role: 'staff', text: String(m.body || ''), author: staffName(m.author) || null });
          announce((staffName(m.author) || 'Nhân viên') + ': ' + m.body);
          fresh++;
        });
        saveConversation();
        if (fresh) markUnread();
      })
      .catch(function () {})
      .then(function () {
        polling = false;
        schedulePoll();
      });
  }

  function ensureConversation() {
    if (conversation) return Promise.resolve(conversation.id);
    return window.fetch('/api/conversations', { method: 'POST', headers: { Accept: 'application/json' } })
      .then(function (res) { return res.ok ? res.json() : Promise.reject(new Error('create failed')); })
      .then(function (data) {
        rememberConversation(data.conversation);
        return data.conversation.id;
      });
  }

  /* "Talk to a person": flags the conversation for the staff console; the AI keeps answering meanwhile.
     reason: why (the header button, or the verdict card of a message check). */
  function askForHuman(reason) {
    if (kiosk) return;
    if (conversation && conversation.owner === 'staff') {
      announce('Nhân viên ' + (conversation.staff || '') + ' đang hỗ trợ bạn.');
      return;
    }
    var wasWaiting = !!(conversation && conversation.waitingHuman);
    ensureConversation()
      .then(function (id) {
        return window.fetch('/api/conversations/' + encodeURIComponent(id) + '/human', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ reason: reason || 'button' })
        });
      })
      .then(function (res) { return res.ok ? res.json() : Promise.reject(new Error('request failed')); })
      .then(function (data) {
        rememberConversation(data.conversation);
        if (!wasWaiting && data.conversation.owner !== 'staff') {
          append({ id: uid(), role: 'system', text: 'Đã báo nhân viên, bạn chờ một chút nhé. Trong lúc chờ, trợ lý AI vẫn trả lời bạn.' });
        }
        schedulePoll(true);
      })
      .catch(function () {
        append({ id: uid(), role: 'system', text: 'Chưa kết nối được với nhân viên. Bạn thử lại sau ít phút nhé.' });
      });
  }
  var humanBtn = q('[data-assistant-human]');
  if (humanBtn) {
    if (kiosk) humanBtn.hidden = true;
    else humanBtn.addEventListener('click', function () {
      open({ focus: false });
      askForHuman();
    });
  }

  /* ------------------------------------------------------------------ */
  /* Tools (cards drawn by public/assistant-tools.js)                    */
  /* ------------------------------------------------------------------ */
  function openTool() {
    for (var i = history.length - 1; i >= 0; i--) if (history[i].role === 'tool' && !history[i].done) return history[i];
    return null;
  }
  /* Starts a tool card at the end of the conversation; one open card at a time. */
  function startTool(name, context) {
    if (TOOLS.indexOf(name) < 0 || (kiosk && KIOSK_TOOLS.indexOf(name) < 0)) return;
    // On the kiosk the size finder is for the product on screen.
    if (kiosk && name === 'size' && kioskCtx && kioskCtx.viewing && !(context && context.product)) {
      context = Object.assign({}, context, { product: kioskCtx.viewing });
    }
    open({ focus: false });
    var current = openTool();
    if (current) removeTool(current.id, true);
    var m = { id: uid(), role: 'tool', tool: name, context: context || {}, done: false, summary: null };
    append(m);
    scrollDown(true);
    var node = toolNodes[m.id] && toolNodes[m.id].node;
    if (node) {
      window.setTimeout(function () {
        var first = node.querySelector('input:not([type="hidden"]):not([disabled]), select, textarea, button:not([data-tool-close])');
        if (first) first.focus({ preventScroll: true });
        node.scrollIntoView({ block: 'nearest', behavior: reduceMotion.matches ? 'auto' : 'smooth' });
      }, 80);
    }
    return m;
  }
  function finishTool(id, summary) {
    var m = history.filter(function (h) { return h.id === id; })[0];
    if (!m) return;
    m.done = true;
    m.summary = summary || null;
    m.context = {};
    dropToolNode(id);
    save();
    renderHistory();
  }
  function removeTool(id, silent) {
    var before = history.length;
    history = history.filter(function (h) { return h.id !== id; });
    if (history.length === before) return;
    dropToolNode(id);
    save();
    renderHistory();
    if (!history.length) chips.hidden = false;
    if (!silent) {
      announce('Đã đóng công cụ');
      input.focus({ preventScroll: true });
    }
  }

  /* Retry: resend the user message before a reply, dropping that reply. */
  function retryFrom(reply) {
    if (busy) return;
    var idx = history.indexOf(reply);
    if (idx < 0) return;
    var j = idx - 1;
    while (j >= 0 && history[j].role !== 'user') j--;
    if (j < 0) return;
    var user = history[j];
    history = history.slice(0, j + 1);
    save();
    renderHistory();
    ask(user.text, { again: true, similar: user.similar });
  }

  /* ↑ / Edit: take the last user message back into the composer. */
  function startEdit(m) {
    if (busy || !m) return;
    var idx = history.indexOf(m);
    if (idx < 0) return;
    editing = { removed: history.slice(idx) };
    history = history.slice(0, idx);
    save();
    renderHistory();
    if (!history.length) chips.hidden = true;
    input.value = m.text || '';
    grow();
    input.focus();
    var end = input.value.length;
    input.setSelectionRange(end, end);
    sync();
  }
  function cancelEdit() {
    if (!editing) return false;
    history = history.concat(editing.removed);
    save();
    input.value = '';
    editing = null;
    grow();
    renderHistory();
    setHint('');
    return true;
  }

  function submit() {
    if (send.disabled) return;
    var text = input.value;
    input.value = '';
    grow();
    ask(text);
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    submit();
  });

  input.addEventListener('keydown', function (e) {
    var composing = e.isComposing || e.keyCode === 229; // Vietnamese Telex and other IMEs
    if (e.key === 'Enter' && !e.shiftKey && !composing) {
      e.preventDefault();
      submit();
    } else if (e.key === 'ArrowUp' && !composing && !input.value) {
      for (var i = history.length - 1; i >= 0; i--) {
        if (history[i].role === 'user') {
          e.preventDefault();
          startEdit(history[i]);
          break;
        }
      }
    }
  });

  function grow() {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 144) + 'px';
    sync();
  }
  input.addEventListener('input', grow);
  input.addEventListener('focus', sync);
  input.addEventListener('change', grow);
  root.addEventListener('assistant:sync', sync);

  log.addEventListener('click', function (e) {
    if (kiosk) {
      // Links never leave the kiosk: products open on its screen, other pages as a QR code (kiosk.js).
      var link = e.target.closest('a[href]');
      if (link) {
        e.preventDefault();
        var href = link.getAttribute('href');
        root.dispatchEvent(new CustomEvent(/^\/products\//.test(href) ? 'kiosk:product' : 'kiosk:link', { bubbles: true, detail: { url: href } }));
        return;
      }
    }
    var prompt = e.target.closest('[data-assistant-prompt]');
    if (prompt) {
      ask(prompt.getAttribute('data-assistant-prompt'));
      return;
    }
    var similar = e.target.closest('[data-assistant-similar]');
    if (similar) {
      ask('Tìm mẫu giống “' + similar.getAttribute('data-title') + '”', { similar: similar.getAttribute('data-assistant-similar') });
      return;
    }
    var add = e.target.closest('[data-quick-add]');
    if (add) lastQuickAdd = add;
  });

  // "Added ✓" on the card that was added (theme.js opens the cart drawer after adding).
  onGlobal(document, 'cart:open', function () {
    if (lastQuickAdd) {
      var b = lastQuickAdd;
      lastQuickAdd = null;
      var label = b.textContent;
      b.textContent = 'Đã thêm ✓';
      window.setTimeout(function () { b.textContent = label; }, 2000);
    }
    // The cart drawer covers the screen on phones; let it take over.
    if (mqSheet.matches) close();
  });

  q('[data-assistant-reset]').addEventListener('click', function () {
    var real = history.filter(function (m) { return m.role !== 'system'; });
    if (real.length > 2 && !kiosk && !window.confirm('Bắt đầu cuộc trò chuyện mới? Nội dung hiện tại sẽ bị xóa.')) return;
    resetChat();
    input.focus();
  });

  function resetChat() {
    if (busy && xhr) xhr.abort();
    history = [];
    // A new chat is a new server-side conversation.
    conversation = null;
    lastServerId = 0;
    saveConversation();
    window.clearTimeout(pollTimer);
    setStatus();
    editing = null;
    Object.keys(toolNodes).forEach(dropToolNode);
    save();
    renderHistory();
    chips.hidden = false;
    input.value = '';
    grow();
    root.dispatchEvent(new CustomEvent('assistant:reset'));
    announce('Đã bắt đầu cuộc trò chuyện mới');
  }

  /* ------------------------------------------------------------------ */
  /* Modes: panel · expanded · docked · sheet                            */
  /* ------------------------------------------------------------------ */
  function mode() {
    if (embedded) return 'page';
    if (mqSheet.matches) return 'sheet';
    if (ui.docked && mqDock.matches) return 'docked';
    if (ui.expanded && mqWide.matches) return 'expanded';
    return 'panel';
  }
  function isOpen() { return root.classList.contains('is-open'); }

  function applyMode() {
    var m = mode();
    var prev = root.getAttribute('data-mode');
    root.setAttribute('data-mode', m);
    html.classList.toggle('assistant-docked', m === 'docked');

    if (m === 'page') {
      panel.setAttribute('role', 'region');
      panel.removeAttribute('aria-modal');
      panel.removeAttribute('aria-hidden');
      root.classList.add('is-open', 'is-seen');
      return;
    }
    if (m === 'docked') {
      panel.setAttribute('role', 'complementary');
      panel.removeAttribute('aria-modal');
      panel.setAttribute('aria-label', NAME);
      panel.removeAttribute('aria-labelledby');
      root.classList.add('is-open');
      panel.setAttribute('aria-hidden', 'false');
    } else {
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', m === 'sheet' ? 'true' : 'false');
      panel.setAttribute('aria-labelledby', 'AssistantTitle');
      panel.removeAttribute('aria-label');
      if (prev === 'docked' && m !== 'docked') {
        // Undocked, or the window got narrow: fall back to a closed panel.
        root.classList.remove('is-open');
        panel.setAttribute('aria-hidden', 'true');
      }
    }
    if (toggle) toggle.setAttribute('aria-expanded', String(isOpen()));
    if (!expandBtn || !dockBtn) return setModal(isOpen() && m === 'sheet');
    expandBtn.setAttribute('aria-pressed', String(m === 'expanded'));
    expandBtn.setAttribute('aria-label', m === 'expanded' ? 'Thu nhỏ khung chat' : 'Phóng to khung chat');
    expandBtn.title = m === 'expanded' ? 'Collapse' : 'Expand';
    dockBtn.setAttribute('aria-pressed', String(m === 'docked'));
    dockBtn.setAttribute('aria-label', m === 'docked' ? 'Bỏ ghim khung chat' : 'Ghim khung chat sang bên');
    dockBtn.title = m === 'docked' ? 'Bỏ ghim' : 'Ghim sang bên';
    setModal(isOpen() && m === 'sheet');
  }

  /* Sheet mode is modal: the rest of the page is inert and scroll is locked. */
  function setModal(on) {
    inerted.forEach(function (n) { n.inert = false; n.removeAttribute('inert'); });
    inerted = [];
    html.classList.toggle('no-scroll', on);
    if (!on) return;
    for (var node = root; node && node !== document.body; node = node.parentElement) {
      var parent = node.parentElement;
      if (!parent) break;
      for (var i = 0; i < parent.children.length; i++) {
        var sib = parent.children[i];
        if (sib === node || sib.tagName === 'SCRIPT' || sib.inert) continue;
        sib.inert = true;
        sib.setAttribute('inert', '');
        inerted.push(sib);
      }
    }
  }

  function open(opts) {
    opts = opts || {};
    if (!isOpen()) {
      opener = document.activeElement;
      root.classList.add('is-open', 'is-seen');
      panel.setAttribute('aria-hidden', 'false');
      if (toggle) toggle.setAttribute('aria-expanded', 'true');
      renderHistory();
      clearUnread();
      setModal(mode() === 'sheet');
      schedulePoll(true);
    }
    if (opts.focus !== false) window.setTimeout(function () { input.focus({ preventScroll: true }); }, 60);
  }
  function close() {
    if (!isOpen() || mode() === 'docked' || mode() === 'page') return;
    root.classList.remove('is-open');
    panel.setAttribute('aria-hidden', 'true');
    if (toggle) toggle.setAttribute('aria-expanded', 'false');
    setModal(false);
    pauseTools();
    var back = opener && opener.focus && document.contains(opener) && !panel.contains(opener) ? opener : toggle;
    if (back) back.focus({ preventScroll: true });
  }

  if (toggle) toggle.addEventListener('click', function () { isOpen() ? close() : open(); });
  var closeBtn = q('[data-assistant-close]');
  if (closeBtn) closeBtn.addEventListener('click', function () {
    if (mode() === 'docked') {
      ui.docked = false;
      saveUi();
      applyMode();
      if (toggle) toggle.focus();
      return;
    }
    close();
  });
  if (expandBtn) expandBtn.addEventListener('click', function () {
    ui.expanded = !ui.expanded;
    saveUi();
    applyMode();
    scrollDown(true);
  });
  if (dockBtn) dockBtn.addEventListener('click', function () {
    var docking = mode() !== 'docked';
    ui.docked = docking;
    saveUi();
    if (!docking) {
      // Undock into an open panel, so the conversation stays in view.
      root.setAttribute('data-mode', 'panel');
      applyMode();
      open();
    } else {
      applyMode();
      input.focus({ preventScroll: true });
    }
    scrollDown(true);
    announce(docking ? 'Đã ghim khung chat sang bên' : 'Đã bỏ ghim khung chat');
  });

  [mqSheet, mqWide, mqDock].forEach(function (mq) {
    var onChange = function () { applyMode(); };
    mq.addEventListener ? mq.addEventListener('change', onChange) : mq.addListener(onChange);
  });

  /* Unread: a reply arrived while the panel was closed. */
  function markUnread() {
    if (isOpen() || !toggle) return;
    unread.hidden = false;
    toggle.setAttribute('aria-label', 'Trò chuyện với ' + NAME + ', có 1 tin mới');
  }
  function clearUnread() {
    if (!toggle) return;
    unread.hidden = true;
    toggle.setAttribute('aria-label', 'Trò chuyện với ' + NAME);
  }

  /* ------------------------------------------------------------------ */
  /* Keyboard                                                            */
  /* ------------------------------------------------------------------ */
  function isTextField(node) {
    if (!node || node === input) return false;
    var tag = node.tagName;
    return tag === 'TEXTAREA' || tag === 'SELECT' || node.isContentEditable ||
      (tag === 'INPUT' && !/^(button|submit|reset|checkbox|radio|range|color|file|image)$/i.test(node.type));
  }

  onGlobal(document, 'keydown', function (e) {
    // Ctrl/⌘ + K: open the assistant and focus the composer, from anywhere.
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 'k' || e.key === 'K')) {
      if (isTextField(document.activeElement)) return;
      e.preventDefault();
      open();
      input.focus({ preventScroll: true });
      return;
    }
    if (e.key === 'Escape') {
      if (!panel.contains(document.activeElement) && !(isOpen() && mode() === 'sheet')) return;
      if (editing) { e.preventDefault(); cancelEdit(); return; }
      var card = document.activeElement && document.activeElement.closest && document.activeElement.closest('.assistant-tool');
      if (card && card.getAttribute('data-id')) { e.preventDefault(); removeTool(card.getAttribute('data-id')); return; }
      if (isOpen() && mode() !== 'docked') { e.preventDefault(); close(); }
      return;
    }
    // Focus trap in the modal sheet.
    if (e.key === 'Tab' && isOpen() && mode() === 'sheet') {
      var focusables = Array.prototype.filter.call(
        panel.querySelectorAll('a[href], button:not([disabled]), textarea, input:not([type="file"]), [tabindex]:not([tabindex="-1"])'),
        function (n) { return n.offsetParent !== null; }
      );
      if (!focusables.length) return;
      var first = focusables[0], last = focusables[focusables.length - 1];
      if (e.shiftKey && (document.activeElement === first || !panel.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !panel.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
    }
  });

  /* ------------------------------------------------------------------ */
  /* Entry points anywhere on the page: tool buttons (product page "Find  */
  /* my size", the /assistant sidebar, chips) and questions               */
  /* ------------------------------------------------------------------ */
  onGlobal(document, 'click', function (e) {
    var t = e.target.closest && e.target.closest('[data-assistant-tool], [data-assistant-ask]');
    if (!t) return;
    e.preventDefault();
    if (t.hasAttribute('data-assistant-tool')) {
      // Context for the tool: data-product (a product handle) and any data-ctx-<key> attributes.
      var context = {};
      if (t.getAttribute('data-product')) context.product = t.getAttribute('data-product');
      Array.prototype.forEach.call(t.attributes, function (a) {
        if (a.name.indexOf('data-ctx-') === 0) context[a.name.slice(9)] = a.value;
      });
      startTool(t.getAttribute('data-assistant-tool'), context);
    } else {
      open();
      ask(t.getAttribute('data-assistant-ask'));
    }
  });

  /* ------------------------------------------------------------------ */
  /* API for public/assistant-tools.js                                   */
  /* ------------------------------------------------------------------ */
  var api = {
    root: root,
    embedded: embedded,
    profileKey: PROFILE_KEY,
    /* registerTool(name, render): render(message, node, api) fills node and may return { destroy }. */
    registerTool: function (name, render) { toolRenderers[name] = render; },
    /* registerBlock(type, render): render(data, message, api) returns a node for a reply's block. */
    registerBlock: function (type, render) { blockRenderers[type] = render; },
    /* Re-draw the conversation, e.g. when a block depends on the page (a size that can be selected). */
    refresh: function () { renderHistory(); },
    startTool: startTool,
    finishTool: finishTool,
    removeTool: removeTool,
    /* Adds a reply shaped like /api/assistant's (text, products, links, followups, tools, notice). */
    addReply: function (data) { return addReply(data, true); },
    /* "Gặp nhân viên" from a card: flags the conversation for staff (reason: e.g. "verify:scam"). */
    requestHuman: function (reason) { open({ focus: false }); askForHuman(reason); },
    /* The server-side conversation, created if needed (null on the kiosk or when it fails). */
    conversationId: function () {
      if (kiosk) return Promise.resolve(null);
      return ensureConversation().catch(function () { return null; });
    },
    /* A person is handling the chat, or the shopper already asked for one. */
    humanState: function () { return !conversation ? null : conversation.owner === 'staff' ? 'staff' : conversation.waitingHuman ? 'waiting' : null; },
    /* A one-line note in the conversation. */
    addNote: function (text) { append({ id: uid(), role: 'system', text: String(text) }); },
    ask: function (text) { open(); ask(text); },
    announce: announce,
    open: open,
    mode: mode,
    /* The last few messages as plain text, for "Message our team". */
    transcript: function (limit) {
      return history
        .filter(function (m) { return (m.role === 'user' || m.role === 'bot') && !m.error; })
        .slice(-(limit || 10))
        .map(function (m) {
          var line = (m.role === 'user' ? 'Customer: ' : 'Assistant: ') + (m.text || '');
          if (m.products && m.products.length) line += ' [' + m.products.map(function (p) { return p.title; }).join('; ') + ']';
          return line;
        })
        .join('\n');
    },
    kiosk: kiosk,
    /* Kiosk: { scanned: [handles], viewing: handle | null, lang }, sent with every message. */
    setKiosk: function (ctx) { kioskCtx = ctx || null; },
    /* Kiosk: translated copy (see `labels`); re-draws the conversation. */
    setLabels: function (next) {
      Object.keys(next || {}).forEach(function (k) { labels[k] = next[k]; });
      setStatus();
      renderHistory();
    },
    /* Clears the conversation without asking (the kiosk's idle reset). */
    reset: resetChat,
    lastQuestion: function () {
      for (var i = history.length - 1; i >= 0; i--) if (history[i].role === 'user' && history[i].text) return history[i].text;
      return '';
    }
  };
  window.modaAssistant = api;

  /* ------------------------------------------------------------------ */
  /* Start — after every deferred script, so assistant-tools.js has      */
  /* registered its tools before the first render                        */
  /* ------------------------------------------------------------------ */
  var started = false;
  function start() {
    if (started) return;
    started = true;
    history.forEach(function (m) { if (!m.id) m.id = uid(); });
    applyMode();
    if (mode() === 'docked' || mode() === 'page') renderHistory();
    if (history.length) {
      chips.hidden = true;
      root.classList.add('is-seen');
    }
    setStatus();
    grow();
    // Back on a page mid-conversation: catch up with what staff wrote meanwhile.
    schedulePoll(true);
    // /assistant?tool=size (links in emails, QR codes) starts the tool once per tab, so a reload
    // doesn't start it again. (Next's router puts the URL back, so the parameter can't simply be removed.)
    var tool = null;
    try { tool = new URLSearchParams(window.location.search).get('tool'); } catch (e) {}
    if (tool && TOOLS.indexOf(tool) >= 0) {
      var mark = window.location.pathname + window.location.search;
      if (readJSON('sessionStorage', STORE_KEY + ':tool-link', null) !== mark) {
        writeJSON('sessionStorage', STORE_KEY + ':tool-link', mark);
        startTool(tool, {});
      }
    }
  }
    if (document.readyState === 'complete') start();
    else if (document.readyState === 'interactive') window.setTimeout(start, 0);
    else {
      document.addEventListener('DOMContentLoaded', start);
      window.addEventListener('load', start);
    }
  }

  function scanAndBoot() {
    var nodes = document.querySelectorAll('[data-assistant]');
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      var f = n.querySelector('[data-assistant-form]');
      if (!isRootBound(n) || (f && !isFormBound(f))) {
        bootAssistant(n);
      }
    }
  }

  function hasAssistantNode(node) {
    if (!node || node.nodeType !== 1) return false;
    if (node.hasAttribute('data-assistant') || node.hasAttribute('data-assistant-form')) return true;
    return !!(node.querySelector && node.querySelector('[data-assistant], [data-assistant-form]'));
  }

  scanAndBoot();
  if (document.readyState !== 'complete') {
    window.addEventListener('load', scanAndBoot);
    document.addEventListener('DOMContentLoaded', scanAndBoot);
  }
  if (typeof MutationObserver === 'function' && document.documentElement) {
    new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var added = mutations[i].addedNodes;
        for (var j = 0; j < added.length; j++) {
          if (hasAssistantNode(added[j])) {
            scanAndBoot();
            return;
          }
        }
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  }
})();
