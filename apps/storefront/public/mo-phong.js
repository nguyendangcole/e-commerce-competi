/*
 * The decoy simulation channel at /mo-phong (app/mo-phong/page.tsx): the
 * visitor writes as a scammer, the decoy AI answers as "cô Tư" (lib/decoy).
 *
 *   POST /api/decoy              a new session (with the first message)
 *   POST /api/decoy/<id>         a message → the reply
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
  function sync() { send.disabled = busy || !input.value.trim(); }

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

  function add(list) {
    var added = false;
    (list || []).forEach(function (m) {
      if (!m || typeof m.id !== 'number' || m.id <= lastId) return;
      lastId = m.id;
      var li = el('li', 'sd-msg sd-msg--' + (m.role === 'scammer' ? 'scammer' : 'decoy'));
      li.appendChild(el('span', 'sd-msg__meta', (m.role === 'scammer' ? 'Bạn (vai kẻ gian)' : 'cô Tư') + ' · ' + clock(m.createdAt)));
      li.appendChild(el('div', 'sd-msg__body', m.body));
      log.insertBefore(li, typing && typing.parentNode ? typing : null);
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
      typing.appendChild(el('div', 'sd-msg__body', 'cô Tư đang gõ…'));
      log.appendChild(typing);
      log.scrollTop = log.scrollHeight;
    } else if (!on && typing) {
      if (typing.parentNode) typing.parentNode.removeChild(typing);
      typing = null;
    }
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
    var pending = el('li', 'sd-msg sd-msg--scammer');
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
        showTyping(false);
        if (!id && data.conversation) {
          id = data.conversation.id;
          window.history.replaceState(null, '', '#' + id);
        }
        showConversation(data.conversation);
        add(data.messages);
        input.value = '';
        if (data.handed_over) setHint('Nhân viên đang trả lời thay cô Tư, tin trả lời sẽ hiện ở đây.');
      })
      .catch(function (err) {
        if (pending.parentNode) pending.parentNode.removeChild(pending);
        showTyping(false);
        input.value = text;
        setHint(err.message || 'Chưa gửi được, bạn thử lại nhé.', true);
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
    log.textContent = '';
    openers.hidden = false;
    setHint('');
    showConversation({ owner: 'decoy' });
    window.history.replaceState(null, '', window.location.pathname);
    input.focus();
  });
  window.addEventListener('hashchange', function () {
    var next = window.location.hash.slice(1) || null;
    if (next === id) return;
    id = next;
    lastId = 0;
    log.textContent = '';
    poll();
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(); });

  sync();
  if (id) poll();
})();
