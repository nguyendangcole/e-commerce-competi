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
          var err = new Error((data.error && data.error.message) || 'Lỗi ' + res.status);
          err.status = res.status;
          err.code = data.error && data.error.code;
          throw err;
        }
        return data;
      });
    });
  }

  /* ------------------------------------------------------------------ */
  /* Sign-in                                                             */
  /* ------------------------------------------------------------------ */
  var loginForm = $('[data-sd-login]');
  if (loginForm) {
    loginForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var error = $('[data-sd-error]');
      var button = loginForm.querySelector('button[type="submit"]');
      if (!button) return;
      button.disabled = true;
      if (error) error.textContent = '';
      api('POST', '/api/staff/login', { name: loginForm.elements.name.value, password: loginForm.elements.password.value })
        .then(function () { window.location.reload(); })
        .catch(function (err) {
          if (error) error.textContent = err.status === 429 ? 'Thử sai quá nhiều lần, vui lòng đợi ít phút.' : err.message;
          button.disabled = false;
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
  var conversations = [];
  var openId = null;
  var openConv = null;
  var lastId = 0;
  var dropped = 0;
  var evidence = [];
  var reviewBusy = false;
  var listTimer = null;
  var threadTimer = null;
  var listBusy = false;
  var threadBusy = false;
  var actionBusy = false;

  var view = $('[data-sd-view]');
  var placeholder = $('[data-sd-placeholder]');
  var title = $('[data-sd-title]');
  var owner = $('[data-sd-owner]');
  var checkLine = $('[data-sd-check]');
  var decoyLine = $('[data-sd-decoy-line]');
  var decoyBtn = $('[data-sd-decoy]');
  var briefCard = $('[data-sd-brief]');
  var briefRefresh = $('[data-sd-brief-refresh]');
  var evidencePanel = $('[data-sd-evidence]');
  var evidenceList = $('[data-sd-evidence-list]');
  var takeBtn = $('[data-sd-take]');
  var backBtn = $('[data-sd-back]');
  var banner = $('[data-sd-banner]');
  var log = $('[data-sd-log]');
  var form = $('[data-sd-form]');
  var input = $('[data-sd-input]');
  var sendBtn = $('[data-sd-send]');
  var hint = $('[data-sd-hint]');

  function setHint(text, isError) {
    hint.textContent = text || '';
    hint.classList.toggle('is-error', !!isError);
  }

  function onAuthError(err) {
    if (err && err.status === 401) window.location.reload();
    return null;
  }

  function timeAgo(iso) {
    var t = Date.parse(iso);
    if (!t) return '';
    var s = Math.max(0, Math.round((Date.now() - t) / 1000));
    if (s < 45) return 'vừa xong';
    var m = Math.round(s / 60);
    if (m < 60) return m + ' phút trước';
    var h = Math.round(m / 60);
    if (h < 24) return h + ' giờ trước';
    return new Date(t).toLocaleDateString('vi-VN');
  }
  function clock(iso) {
    var t = Date.parse(iso);
    return t ? new Date(t).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '';
  }

  var ROLE_NAME = { customer: 'Khách', assistant: 'Trợ lý AI', decoy: 'Mồi nhử AI', scammer: 'Kẻ gian', system: 'Hệ thống' };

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
  function labelOf(id) {
    for (var i = 0; i < conversations.length; i++) if (conversations[i].id === id) return conversations[i].label;
    return null;
  }

  /* "Lừa đảo" / "Đáng ngờ" on the conversation, wherever it is listed. */
  function checkBadge(k) {
    var b = el('span', 'sd-item__badge sd-item__badge--' + k.verdict, k.label + (k.flagged > 1 ? ' · ' + k.flagged + ' tin' : '') + (k.handledBy ? ' · ' + k.handledBy + ' đã xem' : ''));
    b.title = k.headline || '';
    return b;
  }

  function item(c) {
    var li = el('li');
    var b = el('button', 'sd-item' + (c.id === openId ? ' is-open' : ''));
    b.type = 'button';
    b.setAttribute('data-id', c.id);
    var top = el('span', 'sd-item__top');
    top.appendChild(el('span', 'sd-item__label', c.label));
    top.appendChild(el('span', 'sd-item__time', timeAgo(c.updatedAt)));
    b.appendChild(top);
    var last = c.lastMessage;
    // Someone waiting: the briefing card's one line says more than their last message.
    var brief = c.meta && c.meta.brief;
    var preview = c.waitingHuman && c.owner !== 'staff' && brief && brief.need ? 'Tóm tắt: ' + brief.need : last ? (ROLE_NAME[last.role] || last.role) + ': ' + last.body : 'Chưa có tin nhắn';
    b.appendChild(el('span', 'sd-item__preview', preview));
    var k = checkOf(c);
    if (alarming(k)) b.appendChild(checkBadge(k));
    if (c.channel === 'shop' && c.meta && c.meta.decoyId) b.appendChild(el('span', 'sd-item__badge sd-item__badge--decoy', 'Đã giao mồi nhử'));
    var d = decoyOf(c);
    if (d && d.evidence.pending) b.appendChild(el('span', 'sd-item__badge', d.evidence.pending + ' bằng chứng chờ duyệt'));
    if (d && d.evidence.approved) b.appendChild(el('span', 'sd-item__badge sd-item__badge--ok', d.evidence.approved + ' đã duyệt'));
    if (c.waitingHuman && c.owner !== 'staff') b.appendChild(el('span', 'sd-item__badge', 'Chờ từ ' + timeAgo(c.waitingSince)));
    if (c.owner === 'staff' && c.assignee !== me) b.appendChild(el('span', 'sd-item__badge', c.assignee + ' đang xử lý'));
    li.appendChild(b);
    return li;
  }

  function renderLists() {
    var counts = { waiting: 0, suspicious: 0, decoy: 0, mine: 0, others: 0, ai: 0 };
    var buckets = { waiting: [], suspicious: [], decoy: [], mine: [], others: [], ai: [] };
    conversations.forEach(function (c) {
      var g = groupOf(c);
      counts[g]++;
      buckets[g].push(c);
    });
    Object.keys(buckets).forEach(function (key) {
      var group = $('[data-sd-group="' + key + '"]');
      if (!group) return;
      var list = $('[data-sd-list]', group);
      list.textContent = '';
      buckets[key].forEach(function (c) { list.appendChild(item(c)); });
      $('[data-sd-empty]', group).hidden = buckets[key].length > 0;
      $('[data-sd-count]', group).textContent = counts[key] ? String(counts[key]) : '';
    });
    document.title = (counts.waiting ? '(' + counts.waiting + ') ' : '') + 'Bàn làm việc · MODA';
  }

  function loadLists() {
    window.clearTimeout(listTimer);
    if (listBusy) return;
    listBusy = true;
    api('GET', '/api/staff/conversations?channel=all')
      .then(function (data) {
        conversations = data.conversations || [];
        renderLists();
      })
      .catch(onAuthError)
      .then(function () {
        listBusy = false;
        listTimer = window.setTimeout(loadLists, LIST_MS);
      });
  }

  root.addEventListener('click', function (e) {
    var b = e.target.closest('.sd-item');
    if (b) openThread(b.getAttribute('data-id'));
  });

  /* ------------------------------------------------------------------ */
  /* The open conversation                                               */
  /* ------------------------------------------------------------------ */
  function messageNode(m) {
    var note = m.visibility === 'staff';
    var li = el('li', 'sd-msg sd-msg--' + (note ? 'note' : m.role));
    li.setAttribute('data-id', String(m.id));
    var who = m.role === 'staff' ? (m.author === me ? 'Bạn' : m.author || 'Nhân viên') : ROLE_NAME[m.role] || m.role;
    li.appendChild(el('span', 'sd-msg__meta', who + (note ? ' · chỉ nhân viên thấy' : '') + ' · ' + clock(m.createdAt)));
    li.appendChild(el('div', 'sd-msg__body', m.body));
    return li;
  }

  function addMessages(list) {
    var near = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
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
    title.textContent = c.label;
    var mine = c.owner === 'staff' && c.assignee === me;
    owner.classList.toggle('is-mine', mine);
    var isDecoy = c.channel === 'decoy';
    if (isDecoy) {
      if (mine) owner.textContent = 'Bạn đang nói thay cô Tư. Mồi nhử AI im lặng.';
      else if (c.owner === 'staff') owner.textContent = c.assignee + ' đang nói thay cô Tư.';
      else owner.textContent = 'Mồi nhử AI (cô Tư, nhân vật hư cấu) đang nói chuyện với kẻ gian.';
    } else if (mine) owner.textContent = 'Bạn đang xử lý. Trợ lý AI không nói gì với khách.';
    else if (c.owner === 'staff') owner.textContent = c.assignee + ' đang xử lý.';
    else owner.textContent = 'Trợ lý AI đang trả lời khách' + (c.waitingHuman ? ' · khách đã xin gặp nhân viên ' + timeAgo(c.waitingSince) : '') + '.';
    renderDecoyLine(c);
    decoyBtn.hidden = isDecoy || !alarming(checkOf(c)) || !!(c.meta && c.meta.decoyId);
    takeBtn.textContent = isDecoy ? 'Nói thay cô Tư' : 'Nhận chat';
    backBtn.textContent = isDecoy ? 'Trả lại cho mồi nhử AI' : 'Trả lại cho AI';
    var k = checkOf(c);
    checkLine.hidden = !k;
    if (k) {
      checkLine.className = 'sd-check is-' + k.verdict;
      checkLine.textContent = 'Kiểm tra tin nhắn: ' + k.label + '. ' + (k.headline || '') +
        (k.count > 1 ? ' (' + k.count + ' lần kiểm tra, ' + k.flagged + ' tin đáng ngờ)' : '') +
        (k.handledBy ? ' · ' + k.handledBy + ' đã nhận xử lý ' + timeAgo(k.handledAt) + '.' : '');
    }
    takeBtn.hidden = c.owner === 'staff';
    backBtn.hidden = !mine;
    input.disabled = !mine;
    sendBtn.disabled = !mine || !input.value.trim();
    input.placeholder = isDecoy
      ? mine ? 'Nhập tin nhắn gửi kẻ gian, bạn nói thay cô Tư (Enter để gửi)' : 'Bấm “Nói thay cô Tư” để tự nhắn với kẻ gian'
      : mine ? 'Nhập tin nhắn cho khách (Enter để gửi, Shift+Enter xuống dòng)' : 'Nhận chat để trả lời khách';
    renderEvidence();
    renderBrief();
    banner.hidden = !dropped;
    banner.textContent = dropped ? 'Đã chặn ' + dropped + ' câu trả lời của AI vì nhân viên đã nhận chat giữa chừng.' : '';
  }

  /* Under the title: where a decoy came from and how it is doing, or that a shop chat was handed to one. */
  function renderDecoyLine(c) {
    decoyLine.textContent = '';
    var d = decoyOf(c);
    if (d) {
      if (c.sourceId) {
        decoyLine.appendChild(document.createTextNode('Từ '));
        var src = el('button', 'sd-link', labelOf(c.sourceId) || 'hội thoại của khách');
        src.type = 'button';
        src.setAttribute('data-open', c.sourceId);
        decoyLine.appendChild(src);
        decoyLine.appendChild(document.createTextNode(' · '));
      }
      decoyLine.appendChild(document.createTextNode(d.turns + ' lượt · ' + d.tricks + ' lần bị dụ ra ngoài vai · ' + d.blocked + ' câu bị chặn · '));
      var open = el('a', 'sd-link', 'Mở kênh kẻ gian (mô phỏng)');
      open.href = '/mo-phong#' + encodeURIComponent(c.id);
      open.target = '_blank';
      open.rel = 'noopener';
      decoyLine.appendChild(open);
      decoyLine.hidden = false;
      return;
    }
    if (c.meta && c.meta.decoyId) {
      decoyLine.appendChild(document.createTextNode('Đã giao tin lừa đảo cho mồi nhử: '));
      var go = el('button', 'sd-link', labelOf(c.meta.decoyId) || 'mở phiên mồi nhử');
      go.type = 'button';
      go.setAttribute('data-open', c.meta.decoyId);
      decoyLine.appendChild(go);
      decoyLine.hidden = false;
      return;
    }
    decoyLine.hidden = true;
  }

  var MOOD_NAME = { calm: 'Bình tĩnh', worried: 'Lo lắng', upset: 'Bực bội', urgent: 'Cần gấp' };
  var briefBusy = false;

  /* The briefing card (meta.brief, lib/brief). Plain text; it says how old it is. */
  function renderBrief() {
    var c = openConv;
    var b = c && c.channel === 'shop' && c.meta && c.meta.brief;
    briefCard.hidden = !(c && c.channel === 'shop' && (b || c.waitingHuman || c.owner === 'staff'));
    if (briefCard.hidden) return;
    briefRefresh.disabled = briefBusy;
    briefRefresh.textContent = briefBusy ? 'Đang tóm tắt…' : b ? 'Tóm tắt lại' : 'Tóm tắt';
    var mood = $('[data-sd-brief-mood]');
    var facts = $('[data-sd-brief-facts]');
    facts.textContent = '';
    if (!b) {
      $('[data-sd-brief-need]').textContent = briefBusy ? 'AI đang đọc cuộc trò chuyện…' : 'Chưa có thẻ tóm tắt.';
      $('[data-sd-brief-next]').textContent = '';
      $('[data-sd-brief-meta]').textContent = '';
      mood.textContent = '';
      mood.className = 'sd-brief__mood';
      return;
    }
    $('[data-sd-brief-need]').textContent = b.need;
    (b.facts || []).forEach(function (f) { facts.appendChild(el('li', null, f)); });
    $('[data-sd-brief-next]').textContent = b.next ? 'Nên làm: ' + b.next : '';
    mood.textContent = MOOD_NAME[b.mood] || '';
    mood.className = 'sd-brief__mood is-' + (MOOD_NAME[b.mood] ? b.mood : 'calm');
    var newer = Math.max(0, lastId > b.upTo ? countAfter(b.upTo) : 0);
    $('[data-sd-brief-meta]').textContent = (b.source === 'llm' ? 'AI tóm tắt' : 'Tóm tắt tự động (AI không trả lời)') + ' lúc ' + clock(b.at) +
      (newer ? ' · có ' + newer + ' tin mới sau đó' : '') + ' · kiểm tra lại trong hội thoại.';
  }
  function countAfter(id) {
    return log.querySelectorAll('.sd-msg').length ? Array.prototype.filter.call(log.querySelectorAll('.sd-msg'), function (n) { return Number(n.getAttribute('data-id')) > id; }).length : 0;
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

  var KIND_NAME = { bank_account: 'Số tài khoản', link: 'Link', phone: 'Số điện thoại' };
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
    evidenceList.textContent = '';
    if (!evidence.length) {
      evidenceList.appendChild(el('li', 'sd-empty', 'Chưa thu được gì. Mồi nhử đang dẫn kẻ gian gửi số tài khoản, link.'));
      return;
    }
    evidence.forEach(function (e) {
      var li = el('li', 'sd-ev is-' + e.status);
      var main = el('div', 'sd-ev__main');
      var head = el('p', 'sd-ev__value');
      head.appendChild(el('strong', null, (KIND_NAME[e.kind] || e.kind) + ': '));
      head.appendChild(document.createTextNode(evidenceValue(e)));
      main.appendChild(head);
      var extra = [e.detail && e.detail.bank, e.detail && e.detail.holder].filter(Boolean).join(' · ');
      if (extra) main.appendChild(el('p', 'sd-ev__detail', extra));
      if (e.quote) main.appendChild(el('p', 'sd-ev__quote', 'Trong tin: “' + e.quote + '”'));
      li.appendChild(main);
      var side = el('div', 'sd-ev__side');
      if (e.status === 'pending') {
        side.appendChild(reviewButton(e, 'approved', 'Duyệt', 'sd-btn sd-btn--primary'));
        side.appendChild(reviewButton(e, 'rejected', 'Bỏ qua', 'sd-btn'));
      } else {
        side.appendChild(el('span', 'sd-ev__state', (e.status === 'approved' ? 'Đã vào danh sách cảnh báo' : 'Đã bỏ qua') + (e.reviewedBy ? ' · ' + e.reviewedBy : '')));
        side.appendChild(reviewButton(e, 'pending', 'Hoàn tác', 'sd-btn sd-btn--ghost'));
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
          renderHead();
          loadLists();
        })
        .catch(function (err) {
          onAuthError(err);
          setHint(err.message, true);
          b.disabled = false;
        })
        .then(function () { reviewBusy = false; });
    });
    return b;
  }

  root.addEventListener('click', function (e) {
    var t = e.target.closest('[data-open]');
    if (t) openThread(t.getAttribute('data-open'));
  });

  function openThread(id) {
    if (!id) return;
    if (id !== openId) {
      openId = id;
      openConv = null;
      lastId = 0;
      dropped = 0;
      evidence = [];
      log.textContent = '';
      input.value = '';
      setHint('');
      if (window.location.hash.slice(1) !== id) window.history.replaceState(null, '', '#' + id);
    }
    placeholder.hidden = true;
    view.hidden = false;
    renderLists();
    loadThread();
  }

  function loadThread() {
    window.clearTimeout(threadTimer);
    if (!openId || threadBusy) return;
    threadBusy = true;
    var id = openId;
    api('GET', '/api/staff/conversations/' + encodeURIComponent(id) + '?after=' + lastId)
      .then(function (data) {
        if (id !== openId) return;
        openConv = data.conversation;
        dropped = data.droppedReplies || 0;
        if (Array.isArray(data.evidence) && !reviewBusy) evidence = data.evidence;
        addMessages(data.messages);
        renderHead();
      })
      .catch(function (err) {
        if (err && err.status === 404 && id === openId) {
          openId = null;
          view.hidden = true;
          placeholder.hidden = false;
          window.history.replaceState(null, '', window.location.pathname);
        }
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
    setHint('');
    return api('POST', '/api/staff/conversations/' + encodeURIComponent(openConv.id) + '/' + action, body)
      .then(function (data) {
        if (data.conversation) openConv = data.conversation;
        renderHead();
        loadLists();
        return data;
      })
      .catch(function (err) {
        onAuthError(err);
        setHint(err.code === 'conflict' ? err.message + ' Đã tải lại.' : err.message, true);
        loadThread();
        return null;
      })
      .then(function (data) {
        actionBusy = false;
        return data;
      });
  }

  takeBtn.addEventListener('click', function () {
    act('take-over', { version: openConv ? openConv.version : undefined }).then(function (data) {
      if (data) input.focus();
    });
  });
  decoyBtn.addEventListener('click', function () {
    if (!openConv || decoyBtn.disabled) return;
    decoyBtn.disabled = true;
    decoyBtn.textContent = 'Đang giao…';
    act('decoy', {}).then(function (data) {
      decoyBtn.disabled = false;
      decoyBtn.textContent = 'Giao cho mồi nhử';
      if (data && data.decoy) {
        conversations.push(data.decoy);
        openThread(data.decoy.id);
        setHint('Đã giao cho mồi nhử. Mở “kênh kẻ gian” để đóng vai kẻ gian nói chuyện với cô Tư.');
      }
    });
  });
  backBtn.addEventListener('click', function () {
    act('hand-back', {}).then(function (data) {
      if (data) setHint(data.conversation && data.conversation.channel === 'decoy' ? 'Đã trả lại cho mồi nhử AI.' : 'Đã trả lại cho trợ lý AI.');
    });
  });

  function send() {
    var text = input.value.trim();
    if (!text || input.disabled) return;
    sendBtn.disabled = true;
    act('reply', { body: text }).then(function (data) {
      if (!data) return;
      input.value = '';
      addMessages([data.message]);
      log.scrollTop = log.scrollHeight;
      renderHead();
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
    sendBtn.disabled = input.disabled || !input.value.trim();
  });

  var logout = $('[data-sd-logout]');
  if (logout) {
    logout.addEventListener('click', function () {
      api('POST', '/api/staff/logout').catch(function () {}).then(function () { window.location.reload(); });
    });
  }

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) {
      loadLists();
      loadThread();
    }
  });

  loadLists();
  if (window.location.hash.length > 1) openThread(window.location.hash.slice(1));
})();
