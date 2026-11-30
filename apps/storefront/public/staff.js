/*
 * The staff console at /staff (app/staff/page.tsx). Plain JavaScript, like the
 * rest of the storefront: the server renders the frame, this file runs it.
 *
 *   GET  /api/staff/conversations?channel=all  the lists (shop and decoy), every 3 s
 *   GET  /api/staff/conversations/<id>?after=  the open conversation (and a decoy's evidence), every 2 s
 *   POST /api/staff/conversations/<id>/take-over | reply | hand-back | brief | decoy
 *   POST /api/staff/evidence/<id>              approve / reject what the decoy collected
 *
 * The open conversation's id is kept in the URL hash, so a reload reopens it.
 * The lists are redrawn only when what they show changed, so keyboard focus
 * and hover survive the polling.
 */
(function () {
  'use strict';

  var root = document.querySelector('[data-staffdesk]');
  if (!root) return;

  function $(sel, ctx) { return (ctx || root).querySelector(sel); }
  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var ICON = {
    lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
    external: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3',
    target: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
    arrow: 'M5 12h14M13 6l6 6-6 6'
  };
  function icon(name) {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'sd-icon');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    var path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', ICON[name]);
    svg.appendChild(path);
    return svg;
  }

  /* ------------------------------------------------------------------ */
  /* API                                                                 */
  /* ------------------------------------------------------------------ */
  /* The API answers in English for a few cases; the console speaks Vietnamese. */
  var VIETNAMESE = /[ăâđêôơưáàảãạấầẩẫậắằẳẵặéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ]/i;
  var CODE_TEXT = {
    rate_limited: 'Thao tác quá nhanh. Vui lòng đợi một chút rồi thử lại.',
    too_large: 'Tin nhắn quá dài (tối đa 4.000 ký tự).',
    not_found: 'Không tìm thấy cuộc trò chuyện này nữa.',
    disabled: 'Chưa cấu hình tài khoản nhân viên (STAFF_USERS).',
    unauthorized: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
    forbidden: 'Bạn không có quyền thực hiện thao tác này.',
    invalid: 'Yêu cầu không hợp lệ.'
  };
  function friendly(status, code, message) {
    var msg = String(message || '');
    if (VIETNAMESE.test(msg)) return msg;
    var m = /^Already handled by (.+)\.$/.exec(msg);
    if (m) return m[1] + ' đã nhận cuộc trò chuyện này trước bạn.';
    m = /^(?:Only (.+) can hand it back|Handled by (.+))\.$/.exec(msg);
    if (m) return (m[1] || m[2]) + ' đang xử lý cuộc trò chuyện này.';
    if (/changed/i.test(msg)) return 'Cuộc trò chuyện vừa thay đổi. Đã tải lại, vui lòng thử lại.';
    if (/nobody owns/i.test(msg)) return 'Cuộc trò chuyện đã được trả lại cho AI.';
    if (/take the conversation/i.test(msg)) return 'Hãy nhận chat trước khi trả lời.';
    if (/empty/i.test(msg)) return 'Tin nhắn đang trống.';
    if (/longer than|too long/i.test(msg)) return CODE_TEXT.too_large;
    if (code === 'not_found' && /evidence/i.test(msg)) return 'Không tìm thấy bằng chứng này nữa.';
    if (code && CODE_TEXT[code]) return CODE_TEXT[code];
    if (status >= 500) return 'Máy chủ đang gặp sự cố (lỗi ' + status + '). Vui lòng thử lại sau.';
    return 'Có lỗi xảy ra' + (status ? ' (lỗi ' + status + ')' : '') + '. Vui lòng thử lại.';
  }

  function api(method, url, body) {
    var headers = { Accept: 'application/json' };
    if (body) headers['Content-Type'] = 'application/json';
    return window.fetch(url, {
      method: method,
      headers: headers,
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
      cache: 'no-store'
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) {
          var code = data.error && data.error.code;
          var err = new Error(friendly(res.status, code, data.error && data.error.message));
          err.status = res.status;
          err.code = code;
          throw err;
        }
        return data;
      });
    }, function () {
      var err = new Error('Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.');
      err.status = 0;
      err.network = true;
      throw err;
    });
  }

  /* ------------------------------------------------------------------ */
  /* Sign-in                                                             */
  /* ------------------------------------------------------------------ */
  var loginForm = $('[data-sd-login]');
  if (loginForm) {
    var reveal = $('[data-sd-reveal]', loginForm);
    if (reveal) {
      reveal.addEventListener('click', function () {
        var pw = loginForm.elements.password;
        var show = pw.type === 'password';
        pw.type = show ? 'text' : 'password';
        reveal.setAttribute('aria-pressed', String(show));
        reveal.setAttribute('aria-label', show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu');
        pw.focus();
      });
    }
    loginForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var error = $('[data-sd-error]', loginForm);
      var button = loginForm.querySelector('button[type="submit"]');
      if (!button || button.disabled) return;
      var name = loginForm.elements.name;
      var password = loginForm.elements.password;
      if (!name.value.trim() || !password.value) {
        if (error) error.textContent = 'Nhập tên đăng nhập và mật khẩu.';
        (name.value.trim() ? password : name).focus();
        return;
      }
      var label = button.textContent;
      button.disabled = true;
      button.textContent = 'Đang đăng nhập…';
      if (error) error.textContent = '';
      name.removeAttribute('aria-invalid');
      password.removeAttribute('aria-invalid');
      api('POST', '/api/staff/login', { name: name.value, password: password.value })
        .then(function () { window.location.reload(); })
        .catch(function (err) {
          var text = err.status === 401 ? 'Sai tên đăng nhập hoặc mật khẩu.'
            : err.status === 429 ? 'Thử sai quá nhiều lần. Vui lòng đợi ít phút rồi thử lại.'
            : err.message;
          if (error) error.textContent = text;
          if (err.status === 401) {
            password.setAttribute('aria-invalid', 'true');
            password.select();
            password.focus();
          }
          button.disabled = false;
          button.textContent = label;
        });
    });
  }

  var me = root.getAttribute('data-staff');
  if (!me) return;

  /* ------------------------------------------------------------------ */
  /* State                                                               */
  /* ------------------------------------------------------------------ */
  var LIST_MS = 3000;
  var THREAD_MS = 2000;
  var GROUP_KEYS = ['waiting', 'suspicious', 'decoy', 'mine', 'others', 'ai'];
  var conversations = [];
  var loaded = false;
  var openId = null;
  var openConv = null;
  var lastId = 0;
  var lastMsg = null;
  var dropped = 0;
  var evidence = [];
  var reviewBusy = false;
  /* What the evidence list shows now: a poll that changed nothing must not rebuild it (that swaps a
     "Duyệt" button out from under a click between mouse down and up, and the click is lost). */
  var evidenceShown = null;
  var listTimer = null;
  var threadTimer = null;
  var listBusy = false;
  var threadBusy = false;
  var actionBusy = false;
  var briefBusy = false;
  var query = '';
  /* id → updatedAt the console has shown; anything newer is marked unread. */
  var seen = null;

  var view = $('[data-sd-view]');
  var placeholder = $('[data-sd-placeholder]');
  var summary = $('[data-sd-summary]');
  var title = $('[data-sd-title]');
  var avatar = $('[data-sd-avatar]');
  var ownerPill = $('[data-sd-owner-pill]');
  var owner = $('[data-sd-owner]');
  var decoyBtn = $('[data-sd-decoy]');
  var takeBtn = $('[data-sd-take]');
  var backBtn = $('[data-sd-back]');
  var ctxToggle = $('[data-sd-ctx-toggle]');
  var ctxDot = $('[data-sd-ctx-dot]');
  var checkCard = $('[data-sd-check]');
  var decoyCard = $('[data-sd-decoy-card]');
  var briefCard = $('[data-sd-brief]');
  var briefRefresh = $('[data-sd-brief-refresh]');
  var evidencePanel = $('[data-sd-evidence]');
  var evidenceList = $('[data-sd-evidence-list]');
  var banner = $('[data-sd-banner]');
  var log = $('[data-sd-log]');
  var form = $('[data-sd-form]');
  var input = $('[data-sd-input]');
  var sendBtn = $('[data-sd-send]');
  var help = $('[data-sd-help]');
  var chars = $('[data-sd-chars]');
  var search = $('[data-sd-search]');
  var noResult = $('[data-sd-noresult]');
  var live = $('[data-sd-live]');
  var liveText = $('[data-sd-live-text]');
  var toasts = $('[data-sd-toasts]');

  function setLabel(button, text) {
    var label = button.querySelector('.sd-btn__label');
    (label || button).textContent = text;
  }

  /* Short messages in the corner. Errors stay longer. */
  function setHint(text, isError) {
    if (!text || !toasts) return;
    var t = el('div', 'sd-toast' + (isError ? ' is-error' : ''));
    t.setAttribute('role', isError ? 'alert' : 'status');
    t.appendChild(el('span', 'sd-toast__text', text));
    var close = el('button', 'sd-toast__close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Đóng thông báo');
    close.addEventListener('click', function () { t.remove(); });
    t.appendChild(close);
    toasts.appendChild(t);
    while (toasts.children.length > 3) toasts.removeChild(toasts.firstChild);
    window.setTimeout(function () { t.remove(); }, isError ? 8000 : 4000);
  }

  function setLive(ok) {
    if (!live) return;
    live.classList.toggle('is-live', ok);
    live.classList.toggle('is-offline', !ok);
    liveText.textContent = ok ? 'Trực tuyến' : 'Mất kết nối · đang thử lại';
    live.title = liveText.textContent;
  }

  function onAuthError(err) {
    if (err && err.status === 401) window.location.reload();
    return null;
  }

  /* ------------------------------------------------------------------ */
  /* Time                                                                */
  /* ------------------------------------------------------------------ */
  function minutesSince(iso) {
    var t = Date.parse(iso);
    return t ? Math.max(0, (Date.now() - t) / 60000) : null;
  }
  /* "vừa xong", "5 phút", "2 giờ", "hôm qua", "27/11": for the list. */
  function ago(iso) {
    var m = minutesSince(iso);
    if (m == null) return '';
    if (m < 1) return 'vừa xong';
    if (m < 60) return Math.round(m) + ' phút';
    if (m < 24 * 60) return Math.round(m / 60) + ' giờ';
    var d = new Date(Date.parse(iso));
    var y = new Date();
    y.setDate(y.getDate() - 1);
    if (d.toDateString() === y.toDateString()) return 'hôm qua';
    return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
  }
  function agoLong(iso) {
    var a = ago(iso);
    return !a || a === 'vừa xong' || a === 'hôm qua' || a.indexOf('/') > 0 ? a : a + ' trước';
  }
  /* How long someone has waited: "dưới 1 phút", "12 phút", "1 giờ 5 phút". */
  function waited(iso) {
    var m = minutesSince(iso);
    if (m == null) return '';
    if (m < 1) return 'dưới 1 phút';
    if (m < 60) return Math.floor(m) + ' phút';
    var h = Math.floor(m / 60);
    var rest = Math.floor(m % 60);
    return h + ' giờ' + (rest && h < 10 ? ' ' + rest + ' phút' : '');
  }
  function clock(iso) {
    var t = Date.parse(iso);
    return t ? new Date(t).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '';
  }
  function dayKey(t) { return t ? new Date(t).toDateString() : ''; }
  function dayLabel(t) {
    var d = new Date(t);
    var today = new Date();
    var yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    if (d.toDateString() === today.toDateString()) return 'Hôm nay';
    if (d.toDateString() === yesterday.toDateString()) return 'Hôm qua';
    return d.toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });
  }

  var ROLE_NAME = { customer: 'Khách', assistant: 'Trợ lý AI', decoy: 'Mồi nhử AI', scammer: 'Kẻ gian', system: 'Hệ thống', staff: 'Nhân viên' };

  /* ------------------------------------------------------------------ */
  /* Lists                                                               */
  /* ------------------------------------------------------------------ */
  /* What the conversation's message checks found (meta.check, lib/verify/view.ts), or null. */
  function checkOf(c) {
    var k = c && c.meta && c.meta.check;
    return k && typeof k.verdict === 'string' ? k : null;
  }
  function alarming(k) { return !!k && (k.verdict === 'scam' || k.verdict === 'suspicious'); }

  function groupOf(c) {
    if (c.channel === 'decoy') return 'decoy';
    if (c.owner === 'staff') return c.assignee === me ? 'mine' : 'others';
    if (c.waitingHuman) return 'waiting';
    // A scam or suspicious message nobody has looked at yet.
    var k = checkOf(c);
    if (alarming(k) && !k.handledAt) return 'suspicious';
    return 'ai';
  }

  /* A decoy conversation's counters (meta.decoy, lib/decoy), or null. */
  function decoyOf(c) {
    var d = c && c.channel === 'decoy' && c.meta && c.meta.decoy;
    if (!d) return null;
    if (!d.evidence) d.evidence = { total: 0, pending: 0, approved: 0, rejected: 0 };
    return d;
  }
  function findConv(id) {
    for (var i = 0; i < conversations.length; i++) if (conversations[i].id === id) return conversations[i];
    return null;
  }
  function labelOf(id) {
    var c = findConv(id);
    return c ? c.label : null;
  }
  /* "4E" from "Khách #4EA2"; cô Tư's sessions get her initial. */
  function initials(c) {
    if (c.channel === 'decoy') return 'T';
    var m = /#([0-9A-Z]{2})/.exec(c.label || '');
    return m ? m[1] : 'K';
  }
  function staffName(name) { return name === me ? 'Bạn' : name || 'Nhân viên'; }

  function previewOf(c) {
    // Someone waiting: the briefing card's one line says more than their last message.
    var brief = c.meta && c.meta.brief;
    if (c.waitingHuman && c.owner !== 'staff' && brief && brief.need) return 'Tóm tắt: ' + brief.need;
    var last = c.lastMessage;
    if (!last) return 'Chưa có tin nhắn';
    var who = last.role === 'staff' ? staffName(c.assignee) : ROLE_NAME[last.role] || last.role;
    return who + ': ' + last.body;
  }

  function badge(text, kind, tip) {
    var b = el('span', 'sd-item__badge' + (kind ? ' sd-item__badge--' + kind : ''), text);
    if (tip) b.title = tip;
    return b;
  }

  function item(c, group) {
    var li = el('li');
    var unread = seen && c.id !== openId && (!(c.id in seen) || c.updatedAt > seen[c.id]);
    var b = el('button', 'sd-item' + (c.id === openId ? ' is-open' : '') + (unread ? ' is-unread' : ''));
    b.type = 'button';
    b.setAttribute('data-id', c.id);
    if (c.id === openId) b.setAttribute('aria-current', 'true');
    b.appendChild(el('span', 'sd-avatar is-' + group, initials(c)));

    var main = el('span', 'sd-item__main');
    var top = el('span', 'sd-item__top');
    top.appendChild(el('span', 'sd-item__label', c.label));
    var time = el('span', 'sd-item__time', ago(c.updatedAt));
    top.appendChild(time);
    main.appendChild(top);
    main.appendChild(el('span', 'sd-item__preview', previewOf(c)));

    var badges = el('span', 'sd-item__badges');
    if (c.waitingHuman && c.owner !== 'staff') badges.appendChild(badge('Chờ ' + waited(c.waitingSince), 'wait'));
    var k = checkOf(c);
    if (alarming(k)) {
      badges.appendChild(badge(k.label + (k.flagged > 1 ? ' · ' + k.flagged + ' tin' : '') + (k.handledBy ? ' · ' + staffName(k.handledBy) + ' đã xem' : ''), k.verdict, k.headline));
    }
    if (c.channel === 'shop' && c.meta && c.meta.decoyId) badges.appendChild(badge('Đã giao mồi nhử', 'decoy'));
    var d = decoyOf(c);
    if (d && d.evidence.pending) badges.appendChild(badge(d.evidence.pending + ' bằng chứng chờ duyệt', 'warn'));
    if (d && d.evidence.approved) badges.appendChild(badge(d.evidence.approved + ' đã duyệt', 'ok'));
    if (c.owner === 'staff' && c.assignee !== me) badges.appendChild(badge(c.assignee + ' đang xử lý'));
    if (c.owner === 'staff' && c.assignee === me && c.channel === 'decoy') badges.appendChild(badge('Bạn đang nói thay'));
    main.appendChild(badges);
    b.appendChild(main);
    if (unread) {
      var dot = el('span', 'sd-item__unread');
      dot.title = 'Có cập nhật mới';
      b.appendChild(dot);
    }
    li.appendChild(b);
    return li;
  }

  /* Search ignores accents and case: "lua dao" finds "Lừa đảo". */
  function fold(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
  }
  function matches(c, q) {
    if (!q) return true;
    var k = checkOf(c);
    var brief = c.meta && c.meta.brief;
    var hay = [c.label, c.id, c.assignee, previewOf(c), k && k.label, k && k.headline, brief && brief.need].join(' ');
    return fold(hay).indexOf(q) >= 0;
  }

  /* Replace a list's items only when they changed, keeping focus where it was. */
  function sync(list, nodes) {
    var next = document.createElement('ul');
    nodes.forEach(function (n) { next.appendChild(n); });
    if (next.innerHTML === list.innerHTML) return;
    list.textContent = '';
    while (next.firstChild) list.appendChild(next.firstChild);
  }

  var collapsed = (function () {
    try { return JSON.parse(window.localStorage.getItem('moda:staff:collapsed')) || {}; } catch (e) { return {}; }
  })();
  function applyCollapsed() {
    GROUP_KEYS.forEach(function (key) {
      var group = $('[data-sd-group="' + key + '"]');
      if (!group) return;
      var shut = !!collapsed[key] && !query;
      group.classList.toggle('is-collapsed', shut);
      $('[data-sd-toggle]', group).setAttribute('aria-expanded', String(!shut));
    });
  }

  function renderLists() {
    var focused = document.activeElement && document.activeElement.classList.contains('sd-item') ? document.activeElement.getAttribute('data-id') : null;
    var q = fold(query.trim());
    var counts = {};
    var buckets = {};
    GROUP_KEYS.forEach(function (k) { counts[k] = 0; buckets[k] = []; });
    conversations.forEach(function (c) {
      var g = groupOf(c);
      counts[g]++;
      if (matches(c, q)) buckets[g].push(c);
    });
    var shown = 0;
    GROUP_KEYS.forEach(function (key) {
      var group = $('[data-sd-group="' + key + '"]');
      if (!group) return;
      sync($('[data-sd-list]', group), buckets[key].map(function (c) { return item(c, key); }));
      $('[data-sd-empty]', group).hidden = buckets[key].length > 0;
      $('[data-sd-count]', group).textContent = counts[key] ? String(counts[key]) : '';
      group.classList.toggle('is-filtered-out', !!q && !buckets[key].length);
      shown += buckets[key].length;
    });
    noResult.hidden = !q || shown > 0;
    if (focused) {
      var again = root.querySelector('.sd-item[data-id="' + focused + '"]');
      if (again && document.activeElement !== again) again.focus({ preventScroll: true });
    }
    document.title = (counts.waiting ? '(' + counts.waiting + ') ' : '') + 'Bàn làm việc · MODA';
    renderSummary(counts);
  }

  /* The empty state says what needs attention. */
  function renderSummary(counts) {
    if (!loaded) return;
    var todo = [];
    if (counts.waiting) todo.push(counts.waiting + ' khách đang chờ người');
    if (counts.suspicious) todo.push(counts.suspicious + ' tin đáng ngờ cần xem');
    if (counts.mine) todo.push(counts.mine + ' cuộc bạn đang xử lý');
    summary.textContent = todo.length
      ? 'Hiện có ' + todo.join(', ') + '. Chọn ở cột bên trái để bắt đầu.'
      : conversations.length
        ? 'Không có việc gì đang chờ. Trợ lý AI đang trả lời ' + counts.ai + ' cuộc trò chuyện.'
        : 'Chưa có cuộc trò chuyện nào. Khi khách nhắn tin, cuộc trò chuyện sẽ hiện ở đây.';
  }

  function loadLists() {
    window.clearTimeout(listTimer);
    if (listBusy) return;
    listBusy = true;
    api('GET', '/api/staff/conversations?channel=all')
      .then(function (data) {
        conversations = data.conversations || [];
        if (!seen) {
          seen = {};
          conversations.forEach(function (c) { seen[c.id] = c.updatedAt; });
        }
        var open = openId && findConv(openId);
        if (open) seen[open.id] = open.updatedAt;
        loaded = true;
        setLive(true);
        renderLists();
      })
      .catch(function (err) {
        if (err && err.status !== 401) setLive(false);
        return onAuthError(err);
      })
      .then(function () {
        listBusy = false;
        listTimer = window.setTimeout(loadLists, LIST_MS);
      });
  }

  root.addEventListener('click', function (e) {
    var toggle = e.target.closest('[data-sd-toggle]');
    if (toggle) {
      var key = toggle.getAttribute('data-sd-toggle');
      collapsed[key] = !collapsed[key];
      try { window.localStorage.setItem('moda:staff:collapsed', JSON.stringify(collapsed)); } catch (err) { /* private mode */ }
      applyCollapsed();
      return;
    }
    var b = e.target.closest('.sd-item');
    if (b) {
      openThread(b.getAttribute('data-id'));
      return;
    }
    var t = e.target.closest('[data-open]');
    if (t) openThread(t.getAttribute('data-open'));
  });

  if (search) {
    search.addEventListener('input', function () {
      query = search.value;
      applyCollapsed();
      renderLists();
    });
    search.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && search.value) {
        search.value = '';
        query = '';
        applyCollapsed();
        renderLists();
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* The open conversation                                               */
  /* ------------------------------------------------------------------ */
  function whoOf(m) {
    if (m.role === 'staff') return staffName(m.author);
    return ROLE_NAME[m.role] || m.role;
  }

  /* A day divider when the date changes; consecutive messages from one sender within 5 minutes share a header. */
  function messageNode(m) {
    var frag = document.createDocumentFragment();
    var note = m.visibility === 'staff';
    var kind = note ? 'note' : m.role;
    var who = whoOf(m);
    var t = Date.parse(m.createdAt) || 0;
    var day = dayKey(t);
    if (t && (!lastMsg || lastMsg.day !== day)) {
      var divider = el('li', 'sd-day');
      divider.appendChild(el('span', null, dayLabel(t)));
      frag.appendChild(divider);
    }
    var cont = !note && lastMsg && lastMsg.day === day && lastMsg.kind === kind && lastMsg.who === who && t - lastMsg.t < 5 * 60000;
    var li = el('li', 'sd-msg sd-msg--' + kind + (cont ? ' is-cont' : ''));
    li.setAttribute('data-id', String(m.id));
    if (cont) li.title = who + ' · ' + clock(m.createdAt);
    else {
      var meta = el('span', 'sd-msg__meta');
      if (note) meta.appendChild(icon('lock'));
      meta.appendChild(el('span', 'sd-msg__who', note ? 'Ghi chú nội bộ' : who));
      meta.appendChild(document.createTextNode((note ? ' · ' + who + ' · chỉ nhân viên thấy' : '') + ' · ' + clock(m.createdAt)));
      li.appendChild(meta);
    }
    li.appendChild(el('div', 'sd-msg__body', m.body));
    lastMsg = { day: day, kind: kind, who: who, t: t };
    frag.appendChild(li);
    return frag;
  }

  function addMessages(list) {
    var near = log.scrollHeight - log.scrollTop - log.clientHeight < 120;
    var added = false;
    (list || []).forEach(function (m) {
      if (typeof m.id !== 'number' || m.id <= lastId) return;
      lastId = m.id;
      log.appendChild(messageNode(m));
      added = true;
    });
    if (added && near) log.scrollTop = log.scrollHeight;
  }

  function renderHead() {
    var c = openConv;
    if (!c) return;
    var isDecoy = c.channel === 'decoy';
    var mine = c.owner === 'staff' && c.assignee === me;
    var staffOwned = c.owner === 'staff';
    var group = groupOf(c);

    title.textContent = c.label;
    avatar.textContent = initials(c);
    avatar.className = 'sd-avatar sd-avatar--lg is-' + group;

    var pill;
    var text;
    if (isDecoy) {
      pill = mine ? ['Bạn đang nói thay cô Tư', 'is-accent'] : staffOwned ? [c.assignee + ' đang nói thay cô Tư', ''] : ['Mồi nhử AI đang trả lời', 'is-decoy'];
      text = mine ? 'Mồi nhử AI im lặng.' : 'cô Tư là nhân vật hư cấu do AI đóng vai, nói chuyện với kẻ gian.';
    } else if (mine) {
      pill = ['Bạn đang xử lý', 'is-accent'];
      text = 'Trợ lý AI không nói gì với khách.';
    } else if (staffOwned) {
      pill = [c.assignee + ' đang xử lý', ''];
      text = '';
    } else if (c.waitingHuman) {
      pill = ['Khách đang chờ nhân viên', 'is-danger'];
      text = 'Đã chờ ' + waited(c.waitingSince) + '. Trợ lý AI vẫn trả lời cho tới khi có người nhận.';
    } else {
      pill = ['Trợ lý AI đang trả lời', ''];
      text = '';
    }
    ownerPill.textContent = pill[0];
    ownerPill.className = 'sd-pill ' + pill[1];
    owner.textContent = text;

    decoyBtn.hidden = isDecoy || !alarming(checkOf(c)) || !!(c.meta && c.meta.decoyId);
    setLabel(takeBtn, isDecoy ? 'Nói thay cô Tư' : 'Nhận chat');
    setLabel(backBtn, isDecoy ? 'Trả lại cho mồi nhử AI' : 'Trả lại cho AI');
    takeBtn.hidden = staffOwned;
    backBtn.hidden = !mine;

    input.disabled = !mine;
    form.classList.toggle('is-locked', !mine);
    sendBtn.disabled = !mine || !input.value.trim() || actionBusy;
    input.placeholder = isDecoy
      ? mine ? 'Nhắn cho kẻ gian, bạn đang nói thay cô Tư…' : 'Bấm “Nói thay cô Tư” để tự nhắn với kẻ gian'
      : mine ? 'Nhập tin nhắn cho khách…' : staffOwned ? c.assignee + ' đang trả lời khách này' : 'Bấm “Nhận chat” để trả lời khách';
    help.textContent = mine ? 'Enter để gửi · Shift+Enter để xuống dòng'
      : staffOwned ? 'Chỉ ' + c.assignee + ' trả lời được cuộc trò chuyện này.'
      : isDecoy ? 'Khi bạn nói thay, mồi nhử AI im lặng.' : 'Khi bạn nhận chat, trợ lý AI sẽ im lặng.';

    banner.hidden = !dropped;
    banner.textContent = dropped ? 'Đã chặn ' + dropped + ' câu trả lời của AI vì nhân viên nhận chat giữa chừng.' : '';

    renderCheck(c);
    renderDecoyCard(c);
    renderBrief();
    renderEvidence();
    renderContext();
  }

  /* The context column is shown only when it has something in it. */
  function renderContext() {
    var cards = [checkCard, decoyCard, briefCard, evidencePanel];
    var any = cards.some(function (n) { return !n.hidden; });
    view.classList.toggle('has-context', any);
    if (!any) view.classList.remove('is-ctx-open');
    ctxToggle.hidden = !any;
    ctxToggle.setAttribute('aria-expanded', String(view.classList.contains('is-ctx-open')));
    var k = checkOf(openConv);
    var pending = evidence.some(function (e) { return e.status === 'pending'; });
    ctxDot.hidden = view.classList.contains('is-ctx-open') || !(alarming(k) || pending);
  }
  function setContextOpen(on) {
    view.classList.toggle('is-ctx-open', on);
    renderContext();
  }
  ctxToggle.addEventListener('click', function () { setContextOpen(!view.classList.contains('is-ctx-open')); });
  $('[data-sd-ctx-close]').addEventListener('click', function () {
    setContextOpen(false);
    ctxToggle.focus();
  });

  /* "Kiểm tra tin nhắn": the worst verdict so far, the message that was checked, who took it. */
  function renderCheck(c) {
    var k = checkOf(c);
    checkCard.hidden = !k;
    if (!k) return;
    checkCard.className = 'sd-card2 sd-check is-' + k.verdict;
    var label = $('[data-sd-check-label]', checkCard);
    label.textContent = k.label;
    label.className = 'sd-pill is-' + k.verdict;
    $('[data-sd-check-headline]', checkCard).textContent = k.headline || '';
    var quote = $('[data-sd-check-quote]', checkCard);
    quote.hidden = !k.message;
    quote.textContent = k.message ? '“' + k.message + '”' : '';
    var meta = [k.count > 1 ? k.count + ' lần kiểm tra, ' + k.flagged + ' tin đáng ngờ' : 'Kiểm tra lúc ' + clock(k.at)];
    if (k.handledBy) meta.push(staffName(k.handledBy) + ' đã nhận xử lý ' + agoLong(k.handledAt));
    $('[data-sd-check-meta]', checkCard).textContent = meta.join(' · ');
  }

  /* A decoy session (where it came from, how it is doing), or a shop chat that was handed to one. */
  function renderDecoyCard(c) {
    decoyCard.textContent = '';
    var d = decoyOf(c);
    var head = el('header', 'sd-card2__head');
    head.appendChild(icon('target'));
    if (d) {
      head.appendChild(el('h3', 'sd-card2__title', 'Phiên mồi nhử'));
      decoyCard.appendChild(head);
      var stats = el('div', 'sd-stats');
      [[d.turns, 'lượt trò chuyện'], [d.tricks, 'lần bị dụ ra ngoài vai'], [d.blocked, 'câu trả lời bị chặn']].forEach(function (s) {
        var box = el('div', 'sd-stat');
        box.appendChild(el('strong', null, String(s[0] || 0)));
        box.appendChild(el('span', null, s[1]));
        stats.appendChild(box);
      });
      decoyCard.appendChild(stats);
      var links = el('div', 'sd-decoycard__links');
      if (c.sourceId) {
        var src = el('button', 'sd-btn sd-btn--sm');
        src.type = 'button';
        src.setAttribute('data-open', c.sourceId);
        src.appendChild(document.createTextNode('Từ ' + (labelOf(c.sourceId) || 'hội thoại của khách')));
        links.appendChild(src);
      }
      var open = el('a', 'sd-btn sd-btn--sm');
      open.href = '/mo-phong#' + encodeURIComponent(c.id);
      open.target = '_blank';
      open.rel = 'noopener';
      open.appendChild(document.createTextNode('Mở kênh kẻ gian (mô phỏng)'));
      open.appendChild(icon('external'));
      links.appendChild(open);
      decoyCard.appendChild(links);
      decoyCard.hidden = false;
      return;
    }
    if (c.meta && c.meta.decoyId) {
      head.appendChild(el('h3', 'sd-card2__title', 'Đã giao cho mồi nhử'));
      decoyCard.appendChild(head);
      decoyCard.appendChild(el('p', null, 'Tin lừa đảo trong cuộc trò chuyện này đang được mồi nhử AI xử lý để thu bằng chứng.'));
      var go = el('button', 'sd-btn sd-btn--sm');
      go.type = 'button';
      go.style.marginTop = '0.6rem';
      go.setAttribute('data-open', c.meta.decoyId);
      go.appendChild(document.createTextNode('Mở ' + (labelOf(c.meta.decoyId) || 'phiên mồi nhử')));
      go.appendChild(icon('arrow'));
      decoyCard.appendChild(go);
      decoyCard.hidden = false;
      return;
    }
    decoyCard.hidden = true;
  }

  var MOOD_NAME = { calm: 'Bình tĩnh', worried: 'Lo lắng', upset: 'Bực bội', urgent: 'Cần gấp' };

  /* The briefing card (meta.brief, lib/brief). Plain text; it says how old it is. */
  function renderBrief() {
    var c = openConv;
    var b = c && c.channel === 'shop' && c.meta && c.meta.brief;
    briefCard.hidden = !(c && c.channel === 'shop' && (b || c.waitingHuman || c.owner === 'staff'));
    if (briefCard.hidden) return;
    briefRefresh.disabled = briefBusy;
    briefRefresh.classList.toggle('is-busy', briefBusy);
    briefRefresh.title = briefBusy ? 'Đang tóm tắt…' : b ? 'Tóm tắt lại' : 'Tóm tắt';
    briefRefresh.setAttribute('aria-label', briefRefresh.title);
    var mood = $('[data-sd-brief-mood]');
    var need = $('[data-sd-brief-need]');
    var facts = $('[data-sd-brief-facts]');
    var next = $('[data-sd-brief-next]');
    facts.textContent = '';
    next.textContent = '';
    if (!b) {
      need.textContent = briefBusy ? 'AI đang đọc cuộc trò chuyện…' : 'Chưa có thẻ tóm tắt. Bấm nút làm mới để AI tóm tắt cuộc trò chuyện.';
      need.classList.add('is-empty');
      $('[data-sd-brief-meta]').textContent = '';
      mood.textContent = '';
      mood.className = 'sd-pill';
      return;
    }
    need.textContent = b.need;
    need.classList.remove('is-empty');
    (b.facts || []).forEach(function (f) { facts.appendChild(el('li', null, f)); });
    if (b.next) {
      next.appendChild(el('strong', null, 'Nên làm: '));
      next.appendChild(document.createTextNode(b.next));
    }
    mood.textContent = MOOD_NAME[b.mood] || '';
    mood.className = 'sd-pill is-' + (MOOD_NAME[b.mood] ? b.mood : 'calm');
    var newer = lastId > b.upTo ? countAfter(b.upTo) : 0;
    $('[data-sd-brief-meta]').textContent = (b.source === 'llm' ? 'AI tóm tắt' : 'Tóm tắt tự động (AI không trả lời)') + ' lúc ' + clock(b.at) +
      (newer ? ' · có ' + newer + ' tin mới sau đó' : '') + ' · đối chiếu lại với hội thoại.';
  }
  function countAfter(id) {
    return Array.prototype.filter.call(log.querySelectorAll('.sd-msg'), function (n) { return Number(n.getAttribute('data-id')) > id; }).length;
  }
  briefRefresh.addEventListener('click', function () {
    if (!openConv || briefBusy) return;
    briefBusy = true;
    renderBrief();
    var id = openConv.id;
    api('POST', '/api/staff/conversations/' + encodeURIComponent(id) + '/brief', {})
      .then(function (data) {
        if (openConv && openConv.id === id && data.conversation) openConv = data.conversation;
      })
      .catch(function (err) {
        onAuthError(err);
        setHint(err.message, true);
      })
      .then(function () {
        briefBusy = false;
        renderHead();
      });
  });

  var KIND_NAME = { bank_account: 'Số tài khoản', link: 'Đường link', phone: 'Số điện thoại' };
  function phoneText(p) {
    var d = String(p || '');
    if (/^1[89]00\d{4}$/.test(d)) return d.slice(0, 4) + ' ' + d.slice(4);
    if (/^0\d{9}$/.test(d)) return d.slice(0, 4) + ' ' + d.slice(4, 7) + ' ' + d.slice(7);
    return d;
  }
  function evidenceValue(e) {
    if (e.kind === 'phone') return phoneText(e.value);
    if (e.kind === 'link') return (e.detail && e.detail.text) || e.value;
    return e.value;
  }

  /* What the decoy collected, each with Duyệt / Bỏ qua (or Hoàn tác). Plain text only: links are never clickable. */
  function renderEvidence() {
    var isDecoy = openConv && openConv.channel === 'decoy';
    evidencePanel.hidden = !isDecoy;
    if (!isDecoy) return;
    var pending = evidence.filter(function (e) { return e.status === 'pending'; }).length;
    var count = $('[data-sd-evidence-count]');
    count.textContent = pending ? pending + ' chờ duyệt' : evidence.length ? evidence.length + ' mục' : '';
    count.className = 'sd-pill ' + (pending ? 'is-warn' : 'is-plain');
    if (reviewBusy) return;
    var shown = JSON.stringify([openConv.id, evidence]);
    if (shown === evidenceShown) return;
    evidenceShown = shown;
    evidenceList.textContent = '';
    if (!evidence.length) {
      evidenceList.appendChild(el('li', 'sd-empty', 'Chưa thu được gì. Mồi nhử đang dẫn kẻ gian gửi số tài khoản, đường link.'));
      return;
    }
    evidence.forEach(function (e) {
      var li = el('li', 'sd-ev is-' + e.status);
      var main = el('div', 'sd-ev__main');
      main.appendChild(el('span', 'sd-ev__kind', KIND_NAME[e.kind] || e.kind));
      main.appendChild(el('span', 'sd-ev__value', evidenceValue(e)));
      var extra = [e.detail && e.detail.bank, e.detail && e.detail.holder].filter(Boolean).join(' · ');
      if (extra) main.appendChild(el('span', 'sd-ev__detail', extra));
      if (e.quote) main.appendChild(el('span', 'sd-ev__quote', 'Trong tin: “' + e.quote + '”'));
      li.appendChild(main);
      var side = el('div', 'sd-ev__side');
      if (e.status === 'pending') {
        side.appendChild(reviewButton(e, 'approved', 'Duyệt', 'sd-btn sd-btn--sm sd-btn--danger'));
        side.appendChild(reviewButton(e, 'rejected', 'Bỏ qua', 'sd-btn sd-btn--sm'));
      } else {
        side.appendChild(el('span', 'sd-ev__state', (e.status === 'approved' ? 'Đã vào danh sách cảnh báo' : 'Đã bỏ qua') + (e.reviewedBy ? ' · ' + staffName(e.reviewedBy) : '')));
        side.appendChild(reviewButton(e, 'pending', 'Hoàn tác', 'sd-btn sd-btn--ghost sd-btn--sm'));
      }
      li.appendChild(side);
      evidenceList.appendChild(li);
    });
  }

  function reviewButton(e, status, label, cls) {
    var b = el('button', cls, label);
    b.type = 'button';
    b.addEventListener('click', function () {
      if (reviewBusy) return;
      if (status === 'approved' && !window.confirm('Đưa ' + (KIND_NAME[e.kind] || '').toLowerCase() + ' ' + evidenceValue(e) + ' vào danh sách cảnh báo?\nAi kiểm tra số này sẽ thấy cảnh báo lừa đảo.')) return;
      reviewBusy = true;
      b.disabled = true;
      api('POST', '/api/staff/evidence/' + e.id, { status: status })
        .then(function (data) {
          evidence = evidence.map(function (x) { return x.id === data.evidence.id ? data.evidence : x; });
          if (data.conversation && openConv && data.conversation.id === openConv.id) openConv = data.conversation;
          setHint(status === 'approved' ? 'Đã đưa vào danh sách cảnh báo.' : status === 'rejected' ? 'Đã bỏ qua.' : 'Đã hoàn tác.');
          loadLists();
        })
        .catch(function (err) {
          onAuthError(err);
          setHint(err.message, true);
        })
        .then(function () {
          reviewBusy = false;
          evidenceShown = null; // redraw even if nothing changed, so a failed review does not leave its button disabled
          renderHead();
        });
    });
    return b;
  }

  function resetThread() {
    openConv = null;
    lastId = 0;
    lastMsg = null;
    dropped = 0;
    evidence = [];
    log.textContent = '';
    input.value = '';
    autosize();
    view.classList.remove('is-ctx-open', 'has-context');
  }

  function openThread(id) {
    if (!id) return;
    if (id !== openId) {
      openId = id;
      resetThread();
      if (window.location.hash.slice(1) !== id) window.history.replaceState(null, '', '#' + id);
    }
    var c = findConv(id);
    if (seen && c) seen[id] = c.updatedAt;
    placeholder.hidden = true;
    view.hidden = false;
    root.classList.add('is-thread-open');
    renderLists();
    loadThread();
  }

  function closeThread() {
    openId = null;
    window.clearTimeout(threadTimer);
    resetThread();
    view.hidden = true;
    placeholder.hidden = false;
    root.classList.remove('is-thread-open');
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    renderLists();
  }
  $('[data-sd-close]').addEventListener('click', closeThread);

  function loadThread() {
    window.clearTimeout(threadTimer);
    if (!openId || threadBusy) return;
    threadBusy = true;
    var id = openId;
    var first = lastId === 0;
    api('GET', '/api/staff/conversations/' + encodeURIComponent(id) + '?after=' + lastId)
      .then(function (data) {
        if (id !== openId) return;
        openConv = data.conversation;
        dropped = data.droppedReplies || 0;
        if (Array.isArray(data.evidence) && !reviewBusy) evidence = data.evidence;
        addMessages(data.messages);
        renderHead();
        // The header and banner can grow on the first render: land on the latest message.
        if (first) log.scrollTop = log.scrollHeight;
      })
      .catch(function (err) {
        if (err && err.status === 404 && id === openId) {
          closeThread();
          setHint('Cuộc trò chuyện này không còn nữa.', true);
        } else if (err && err.network) setLive(false);
        return onAuthError(err);
      })
      .then(function () {
        threadBusy = false;
        if (openId) threadTimer = window.setTimeout(loadThread, THREAD_MS);
      });
  }

  function act(action, body) {
    if (!openConv || actionBusy) return Promise.resolve(null);
    actionBusy = true;
    return api('POST', '/api/staff/conversations/' + encodeURIComponent(openConv.id) + '/' + action, body)
      .then(function (data) {
        if (data.conversation) openConv = data.conversation;
        return data;
      })
      .catch(function (err) {
        onAuthError(err);
        setHint(err.message, true);
        loadThread();
        return null;
      })
      .then(function (data) {
        actionBusy = false;
        renderHead();
        if (data) loadLists();
        return data;
      });
  }

  function busy(button, on) {
    button.disabled = on;
    button.setAttribute('aria-busy', String(on));
  }

  takeBtn.addEventListener('click', function () {
    busy(takeBtn, true);
    act('take-over', { version: openConv ? openConv.version : undefined }).then(function (data) {
      busy(takeBtn, false);
      if (data) {
        setHint(openConv && openConv.channel === 'decoy' ? 'Bạn đang nói thay cô Tư. Mồi nhử AI im lặng.' : 'Đã nhận chat. Trợ lý AI im lặng.');
        input.focus();
      }
    });
  });
  decoyBtn.addEventListener('click', function () {
    if (!openConv || decoyBtn.disabled) return;
    busy(decoyBtn, true);
    setLabel(decoyBtn, 'Đang giao…');
    act('decoy', {}).then(function (data) {
      busy(decoyBtn, false);
      setLabel(decoyBtn, 'Giao cho mồi nhử');
      if (data && data.decoy) {
        if (!findConv(data.decoy.id)) conversations.push(data.decoy);
        openThread(data.decoy.id);
        setHint('Đã giao cho mồi nhử. Mở “kênh kẻ gian” để đóng vai kẻ gian nói chuyện với cô Tư.');
      }
    });
  });
  backBtn.addEventListener('click', function () {
    busy(backBtn, true);
    act('hand-back', {}).then(function (data) {
      busy(backBtn, false);
      if (data) setHint(data.conversation && data.conversation.channel === 'decoy' ? 'Đã trả lại cho mồi nhử AI.' : 'Đã trả lại cho trợ lý AI.');
    });
  });

  /* ------------------------------------------------------------------ */
  /* Composer                                                            */
  /* ------------------------------------------------------------------ */
  var MAX_CHARS = Number(input.getAttribute('maxlength')) || 4000;
  function autosize() {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 200) + 'px';
    var n = input.value.length;
    chars.textContent = n > MAX_CHARS * 0.8 ? n + '/' + MAX_CHARS : '';
    chars.classList.toggle('is-near', n > MAX_CHARS * 0.95);
  }

  function send() {
    var text = input.value.trim();
    if (!text || input.disabled || actionBusy) return;
    sendBtn.disabled = true;
    act('reply', { body: text }).then(function (data) {
      if (!data) return;
      input.value = '';
      autosize();
      addMessages([data.message]);
      log.scrollTop = log.scrollHeight;
      renderHead();
      input.focus();
    });
  }
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    send();
  });
  input.addEventListener('keydown', function (e) {
    var composing = e.isComposing || e.keyCode === 229; // Vietnamese Telex and other IMEs
    if (e.key === 'Enter' && !e.shiftKey && !composing) {
      e.preventDefault();
      send();
    }
  });
  input.addEventListener('input', function () {
    autosize();
    sendBtn.disabled = input.disabled || !input.value.trim() || actionBusy;
  });

  var logout = $('[data-sd-logout]');
  if (logout) {
    logout.addEventListener('click', function () {
      logout.disabled = true;
      api('POST', '/api/staff/logout').catch(function () {}).then(function () { window.location.reload(); });
    });
  }

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (view.classList.contains('is-ctx-open')) setContextOpen(false);
  });

  window.addEventListener('hashchange', function () {
    var id = window.location.hash.slice(1);
    if (id && id !== openId) openThread(id);
  });

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) {
      loadLists();
      loadThread();
    }
  });

  applyCollapsed();
  loadLists();
  if (window.location.hash.length > 1) openThread(window.location.hash.slice(1));
})();
