/*
 * The decoy simulation channel at /mo-phong (app/mo-phong/page.tsx): the
 * visitor writes as a scammer, the decoy AI answers as "cô Tư" (lib/decoy).
 *
 *   POST /api/decoy              a new session (with the first message)
 *   POST /api/decoy/<id>         a message → the reply (1 to 3 messages, shown one by one)
 *   GET  /api/decoy/<id>?after=  every 3 s: replies written by a staff member who took over
 *
 * The session id is the URL hash, so the staff console's link opens the same
 * session. Text is only ever set with textContent.
 */
(function () {
  'use strict';

  var root = document.querySelector('[data-decoy-sim]');
  if (!root) return;
  function $(sel) { return root.querySelector(sel); }
  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  var log = $('[data-mp-log]');
  var form = $('[data-mp-form]');
  var input = $('[data-mp-input]');
  var send = $('[data-mp-send]');
  var hint = $('[data-mp-hint]');
  var status = $('[data-mp-status]');
  var openers = $('[data-mp-openers]');
  var POLL_MS = 3000;

  var id = window.location.hash.slice(1) || null;
  var lastId = 0;
  var busy = false;
  var pollTimer = null;
  var typing = null;

  function setHint(text, isError) {
    hint.textContent = text || '';
    hint.classList.toggle('is-error', !!isError);
  }
  function sync() {
    send.disabled = busy || !input.value.trim();
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 160) + 'px';
    Array.prototype.forEach.call(openers.querySelectorAll('[data-mp-opener]'), function (b) { b.disabled = busy; });
  }

  // "Phiên hiện tại" in the guide: the label the staff console shows, and a link to it there.
  var sessionState = $('[data-mp-session-state]');
  var sessionLabel = $('[data-mp-session-label]');
  var sessionLink = $('[data-mp-session-link]');
  function showSession() {
    if (!sessionLabel) return;
    sessionLabel.textContent = '';
    if (!id) {
      sessionState.textContent = 'Chưa bắt đầu';
      sessionState.className = 'sd-pill';
      sessionLabel.textContent = 'Gửi tin nhắn đầu tiên để tạo một phiên.';
      sessionLink.hidden = true;
      return;
    }
    sessionState.textContent = 'Đang diễn ra';
    sessionState.className = 'sd-pill is-ok';
    sessionLabel.appendChild(document.createTextNode('Trên bàn làm việc, phiên này là '));
    sessionLabel.appendChild(el('strong', null, 'Mồi nhử #' + id.replace(/-/g, '').slice(0, 4).toUpperCase()));
    sessionLabel.appendChild(document.createTextNode(' trong nhóm “Mồi nhử đang chạy”.'));
    sessionLink.href = '/staff#' + encodeURIComponent(id);
    sessionLink.hidden = false;
  }

  function call(method, url, body) {
    return window.fetch(url, {
      method: method,
      headers: body ? { 'Content-Type': 'application/json', Accept: 'application/json' } : { Accept: 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store'
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) {
          var err = new Error((data.error && data.error.message) || 'Lỗi ' + res.status);
          err.status = res.status;
          throw err;
        }
        return data;
      });
    });
  }

  function clock(iso) {
    var t = Date.parse(iso);
    return t ? new Date(t).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '';
  }

  // The last message shown, so a run from one side within 5 minutes shares one header.
  var lastShown = null;

  function add(list) {
    var added = false;
    (list || []).forEach(function (m) {
      if (!m || typeof m.id !== 'number' || m.id <= lastId) return;
      lastId = m.id;
      var role = m.role === 'scammer' ? 'scammer' : 'decoy';
      var t = Date.parse(m.createdAt) || 0;
      var cont = lastShown && lastShown.role === role && t - lastShown.t < 5 * 60000;
      var li = el('li', 'sd-msg sd-msg--' + role + (cont ? ' is-cont' : ''));
      if (cont) li.title = clock(m.createdAt);
      else li.appendChild(el('span', 'sd-msg__meta', (role === 'scammer' ? 'Bạn (vai kẻ gian)' : 'cô Tư') + ' · ' + clock(m.createdAt)));
      li.appendChild(el('div', 'sd-msg__body', m.body));
      log.insertBefore(li, typing && typing.parentNode ? typing : null);
      lastShown = { role: role, t: t };
      added = true;
    });
    if (added) log.scrollTop = log.scrollHeight;
    openers.hidden = lastId > 0 || busy;
  }

  function showConversation(c) {
    if (!c) return;
    var staff = c.owner === 'staff';
    status.classList.toggle('is-staff', staff);
    status.textContent = staff ? 'Nhân viên MODA đang trả lời thay cô Tư' : 'AI đóng vai · nhân vật hư cấu';
  }

  function showTyping(on) {
    if (on && !typing) {
      typing = el('li', 'sd-msg sd-msg--decoy mp-typing');
      var dots = el('div', 'sd-msg__body');
      dots.appendChild(el('span', 'visually-hidden', 'cô Tư đang gõ…'));
      for (var i = 0; i < 3; i++) dots.appendChild(el('span', 'mp-typing__dot'));
      typing.appendChild(dots);
      log.appendChild(typing);
      log.scrollTop = log.scrollHeight;
    } else if (!on && typing) {
      if (typing.parentNode) typing.parentNode.removeChild(typing);
      typing = null;
    }
  }

  function wait(ms) {
    return new Promise(function (resolve) { window.setTimeout(resolve, ms); });
  }

  // cô Tư's messages one at a time, "đang gõ…" in between, the way a person sends them.
  function reveal(list) {
    var hers = [];
    var others = [];
    (list || []).forEach(function (m) { (m && m.role === 'decoy' ? hers : others).push(m); });
    add(others);
    var chain = Promise.resolve();
    hers.forEach(function (m, i) {
      chain = chain.then(function () {
        if (i === 0) return add([m]); // the server took its time already
        showTyping(true);
        return wait(Math.min(2600, 700 + 45 * String(m.body || '').length)).then(function () {
          showTyping(false);
          add([m]);
        });
      });
    });
    return chain.then(function () { showTyping(false); });
  }

  function poll() {
    window.clearTimeout(pollTimer);
    if (!id || document.hidden) return schedule();
    if (busy) return schedule();
    call('GET', '/api/decoy/' + encodeURIComponent(id) + '?after=' + lastId)
      .then(function (data) {
        showConversation(data.conversation);
        add(data.messages);
      })
      .catch(function (err) {
        if (err.status === 404) {
          setHint('Không tìm thấy phiên này. Bấm “Phiên mới” để bắt đầu.', true);
          id = null;
          showSession();
        }
      })
      .then(schedule);
  }
  function schedule() {
    window.clearTimeout(pollTimer);
    if (id) pollTimer = window.setTimeout(poll, POLL_MS);
  }

  function submit(text) {
    text = String(text || '').trim();
    if (!text || busy) return;
    busy = true;
    sync();
    setHint('');
    openers.hidden = true;
    // Show the message at once; the server's copy (with its id) replaces it.
    var pending = el('li', 'sd-msg sd-msg--scammer is-pending');
    pending.appendChild(el('span', 'sd-msg__meta', 'Bạn (vai kẻ gian) · đang gửi'));
    pending.appendChild(el('div', 'sd-msg__body', text));
    log.appendChild(pending);
    showTyping(true);
    var request = id
      ? call('POST', '/api/decoy/' + encodeURIComponent(id), { message: text })
      : call('POST', '/api/decoy', { message: text });
    request
      .then(function (data) {
        if (pending.parentNode) pending.parentNode.removeChild(pending);
        if (!id && data.conversation) {
          id = data.conversation.id;
          window.history.replaceState(null, '', '#' + id);
          showSession();
        }
        showConversation(data.conversation);
        input.value = '';
        if (data.handed_over) setHint('Nhân viên đang trả lời thay cô Tư, tin trả lời sẽ hiện ở đây.');
        showTyping(false);
        return reveal(data.messages); // still busy meanwhile, so the poll does not show them all at once
      })
      .catch(function (err) {
        if (pending.parentNode) pending.parentNode.removeChild(pending);
        showTyping(false);
        input.value = text;
        // No status: the request never reached the server ("Failed to fetch").
        setHint(err.status && err.message ? err.message : 'Không kết nối được máy chủ, bạn thử lại nhé.', true);
      })
      .then(function () {
        busy = false;
        sync();
        input.focus();
        schedule();
      });
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    submit(input.value);
  });
  input.addEventListener('keydown', function (e) {
    var composing = e.isComposing || e.keyCode === 229; // Vietnamese Telex and other IMEs
    if (e.key === 'Enter' && !e.shiftKey && !composing) {
      e.preventDefault();
      submit(input.value);
    }
  });
  input.addEventListener('input', sync);
  openers.addEventListener('click', function (e) {
    var b = e.target.closest('[data-mp-opener]');
    if (b) submit(b.getAttribute('data-mp-opener'));
  });
  $('[data-mp-new]').addEventListener('click', function () {
    window.clearTimeout(pollTimer);
    id = null;
    lastId = 0;
    lastShown = null;
    log.textContent = '';
    openers.hidden = false;
    setHint('');
    showConversation({ owner: 'decoy' });
    window.history.replaceState(null, '', window.location.pathname);
    showSession();
    input.focus();
  });
  window.addEventListener('hashchange', function () {
    var next = window.location.hash.slice(1) || null;
    if (next === id) return;
    id = next;
    lastId = 0;
    lastShown = null;
    log.textContent = '';
    showSession();
    poll();
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(); });

  sync();
  showSession();
  if (id) poll();
})();
