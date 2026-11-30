/*
 * MODA assistant tools — the tool cards inside the chat (size finder, colour
 * match, order tracking, return / exchange / cancellation requests, message
 * our team) and the style profile. Spec: docs/ASSISTANT-WORKSPACE.md.
 *
 * Runs after public/assistant.js and plugs into it through
 * window.modaAssistant (registerTool, registerBlock, startTool, finishTool,
 * addReply …). Talks to POST /api/assistant/tools/<tool>, and to
 * POST /api/verify for "Kiểm tra tin nhắn lạ" (Xác minh với chính chủ,
 * lib/verify): the tool card and the `verdict` block it shares with a
 * message pasted straight into the chat (app/api/assistant/route.ts).
 *
 * Colour match analyses the face in the browser with MediaPipe Face
 * Landmarker (loaded from jsDelivr only when the shopper starts it). Photos
 * and camera frames never leave the device; only the season is sent.
 *
 * Safety: server text is only ever set with textContent, and colours are
 * checked as #rrggbb before they become styles.
 */
(function () {
  'use strict';

  var api = window.modaAssistant;
  if (!api || api.toolsReady) return;
  api.toolsReady = true;

  /* ------------------------------------------------------------------ */
  /* Colour analysis: starting values, to be calibrated (spec § 5.1)     */
  /* ------------------------------------------------------------------ */
  var COLOUR = {
    HUE_NEUTRAL: 57,      // skin hue angle (°) between cool and warm
    HUE_SPAN: 8,          // degrees from neutral to a full warm / cool score
    L_NEUTRAL: 60,        // skin lightness (L*) between light and deep
    L_SPAN: 15,
    CONTRAST_NEUTRAL: 40, // skin L* minus hair / eye L*
    CONTRAST_SPAN: 20,
    L_MIN: 25,            // darker skin readings mean bad light
    L_MAX: 92,            // brighter ones mean overexposure
    CAST: 25              // frame a*/b* this far from neutral = coloured light
  };
  var MP_BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
  var MP_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

  var SEASON_NAMES = { spring: 'Xuân', summer: 'Hạ', autumn: 'Thu', winter: 'Đông' };
  var KIND_NAMES = { tops: 'áo', bottoms: 'quần', shoes: 'giày' };
  /* Labels for the codes kept in the profile and in saved replies (the codes themselves stay English). */
  var FIT_NAMES = { fitted: 'Ôm', regular: 'Vừa người', relaxed: 'Rộng rãi' };
  var UNDERTONE_NAMES = { warm: 'ấm', cool: 'lạnh' };
  var DEPTH_NAMES = { light: 'sáng', deep: 'đậm' };
  var CONFIDENCE_NAMES = { high: 'Cao', medium: 'Trung bình', low: 'Thấp' };
  var METHOD_NAMES = { 'photo and answers': 'ảnh và câu trả lời', photo: 'ảnh', answers: 'câu trả lời' };
  function nameOf(names, code) { return names[code] || cap(code); }
  var HEX = /^#[0-9a-f]{6}$/i;

  /* ------------------------------------------------------------------ */
  /* Helpers                                                             */
  /* ------------------------------------------------------------------ */
  var seq = 0;
  function uid(prefix) { return (prefix || 'at') + '-' + Date.now().toString(36) + (seq++).toString(36); }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }
  function button(label, cls, onClick) {
    var b = el('button', cls || 'assistant-tool__btn', label);
    b.type = 'button';
    if (onClick) b.addEventListener('click', onClick);
    return b;
  }
  function icon(paths, size) {
    var s = size || 18;
    var wrap = el('span', 'assistant-tool__icon');
    wrap.setAttribute('aria-hidden', 'true');
    wrap.innerHTML = '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + paths + '</svg>';
    return wrap;
  }
  var ICONS = {
    size: '<rect x="2.5" y="8.5" width="19" height="7" rx="1.5"/><path d="M6.5 8.5v3M10.25 8.5v2M14 8.5v3M17.75 8.5v2"/>',
    colour: '<path d="M12 3a9 9 0 1 0 0 18c1 0 1.6-.8 1.6-1.6 0-.5-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.7-1.6 1.6-1.6H16a5 5 0 0 0 5-5C21 6.6 17 3 12 3Z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10.5" cy="7" r="1.2"/><circle cx="15" cy="7.5" r="1.2"/>',
    order: '<path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5Z"/><path d="m3.5 7.5 8.5 4.5 8.5-4.5M12 12v9"/>',
    request: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    contact: '<path d="M21 11.5a8.38 8.38 0 0 1-8.5 8.5 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 8.5-8.5 8.38 8.38 0 0 1 8.5 8.5Z"/>',
    verify: '<path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6Z"/><path d="m9 12 2 2 4-4"/>',
    close: '<path d="M6 18 18 6M6 6l12 12"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>'
  };
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; }
  function clamp(v) { return Math.max(-1, Math.min(1, v)); }

  function post(tool, payload) {
    return fetch('/api/assistant/tools/' + tool, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(payload || {})
    }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (data) {
        return { ok: res.ok, status: res.status, data: data || {} };
      });
    }, function () {
      var offline = navigator.onLine === false;
      return { ok: false, status: 0, data: { error: { code: 'network', message: offline ? 'Bạn đang offline. Kiểm tra kết nối rồi thử lại nhé.' : 'Chưa kết nối được với shop, bạn thử lại nhé.' } } };
    });
  }

  /* ------------------------------------------------------------------ */
  /* Style profile (localStorage, this device only)                      */
  /* ------------------------------------------------------------------ */
  /* On the shared kiosk the profile lives in memory only and is cleared with the chat (assistant:reset). */
  var memoryProfile = api.kiosk ? {} : null;
  if (memoryProfile) api.root.addEventListener('assistant:reset', function () { memoryProfile = {}; });

  function getProfile() {
    if (memoryProfile) return memoryProfile;
    try {
      var p = JSON.parse(window.localStorage.getItem(api.profileKey));
      return p && typeof p === 'object' ? p : {};
    } catch (e) { return {}; }
  }
  function setProfile(patch) {
    var p = getProfile();
    Object.keys(patch).forEach(function (k) {
      if (patch[k] == null) delete p[k];
      else p[k] = patch[k];
    });
    p.updated = new Date().toISOString().slice(0, 10);
    if (memoryProfile) {
      memoryProfile = p;
      return renderProfile();
    }
    try { window.localStorage.setItem(api.profileKey, JSON.stringify(p)); } catch (e) {}
    renderProfile();
  }
  function clearProfile() {
    if (memoryProfile) memoryProfile = {};
    else try { window.localStorage.removeItem(api.profileKey); } catch (e) {}
    renderProfile();
    api.announce('Đã xóa hồ sơ phong cách');
  }
  function hasProfile(p) {
    return !!(p.season || p.fit || (p.sizes && Object.keys(p.sizes).length));
  }

  function swatchDots(hexes) {
    var dots = el('span', 'assistant-dots');
    dots.setAttribute('aria-hidden', 'true');
    (hexes || []).filter(function (h) { return HEX.test(h); }).slice(0, 8).forEach(function (h) {
      var d = el('span', 'assistant-dots__dot');
      d.style.backgroundColor = h;
      dots.appendChild(d);
    });
    return dots;
  }

  function renderProfile() {
    var p = getProfile();
    var has = hasProfile(p);
    var sizes = p.sizes || {};

    var line = api.root.querySelector('[data-assistant-profile-line]');
    if (line) {
      line.textContent = '';
      line.hidden = !has;
      if (has) {
        var parts = [];
        if (p.season && SEASON_NAMES[p.season]) parts.push(SEASON_NAMES[p.season]);
        ['tops', 'bottoms', 'shoes'].forEach(function (k) { if (sizes[k]) parts.push(cap(KIND_NAMES[k]) + ' ' + sizes[k]); });
        line.appendChild(el('span', 'assistant__profile-label', 'Hồ sơ của bạn'));
        if (p.season) line.appendChild(swatchDots(p.swatches));
        line.appendChild(el('span', 'assistant__profile-text', parts.join(' · ')));
        var clear = button('Xóa', 'assistant__profile-clear', clearProfile);
        clear.setAttribute('aria-label', 'Xóa hồ sơ phong cách của bạn');
        line.appendChild(clear);
      }
    }

    var card = document.querySelector('[data-assistant-profile-card]');
    if (!card) return;
    card.textContent = '';
    if (!has) {
      card.appendChild(el('p', 'assistant-page__note', 'Chưa có gì. Kết quả "Tìm màu hợp da" và "Tính size" sẽ hiện ở đây, chỉ lưu trên máy này.'));
      var start = el('div', 'assistant-page__actions');
      var c = button('Tìm màu hợp da', 'assistant-link');
      c.setAttribute('data-assistant-tool', 'colour');
      var s = button('Tính size', 'assistant-link');
      s.setAttribute('data-assistant-tool', 'size');
      start.appendChild(c);
      start.appendChild(s);
      card.appendChild(start);
      return;
    }
    var list = el('dl', 'assistant-profile');
    function row(label, value, extra) {
      var r = el('div', 'assistant-profile__row');
      r.appendChild(el('dt', null, label));
      var dd = el('dd', null);
      if (extra) dd.appendChild(extra);
      dd.appendChild(el('span', null, value));
      r.appendChild(dd);
      list.appendChild(r);
    }
    if (p.season && SEASON_NAMES[p.season]) row('Tông màu', SEASON_NAMES[p.season] + (p.undertone ? ' · ' + nameOf(UNDERTONE_NAMES, p.undertone) : ''), swatchDots(p.swatches));
    ['tops', 'bottoms', 'shoes'].forEach(function (k) { if (sizes[k]) row(cap(KIND_NAMES[k]), sizes[k]); });
    if (p.fit) row('Kiểu mặc', nameOf(FIT_NAMES, p.fit));
    card.appendChild(list);
    var actions = el('div', 'assistant-page__actions');
    var redo = button(p.season ? 'Tìm lại màu hợp da' : 'Tìm màu hợp da', 'assistant-link');
    redo.setAttribute('data-assistant-tool', 'colour');
    var size = button(Object.keys(sizes).length ? 'Tính lại size' : 'Tính size', 'assistant-link');
    size.setAttribute('data-assistant-tool', 'size');
    actions.appendChild(redo);
    actions.appendChild(size);
    actions.appendChild(button('Xóa hồ sơ', 'assistant-link assistant-link--quiet', clearProfile));
    card.appendChild(actions);
  }
  window.addEventListener('storage', function (e) { if (e.key === api.profileKey) renderProfile(); });

  /* ------------------------------------------------------------------ */
  /* Card scaffolding and form fields                                    */
  /* ------------------------------------------------------------------ */
  function scaffold(node, m, title, iconName) {
    var id = 'Tool-' + m.id;
    node.setAttribute('aria-labelledby', id);
    var head = el('div', 'assistant-tool__head');
    head.appendChild(icon(ICONS[iconName]));
    var h = el('h3', 'assistant-tool__title', title);
    h.id = id;
    head.appendChild(h);
    var close = el('button', 'assistant-tool__close');
    close.type = 'button';
    close.setAttribute('data-tool-close', '');
    close.setAttribute('aria-label', 'Đóng ' + title);
    close.appendChild(icon(ICONS.close, 18));
    close.addEventListener('click', function () { api.removeTool(m.id); });
    head.appendChild(close);
    node.appendChild(head);
    var body = el('div', 'assistant-tool__body');
    node.appendChild(body);
    return body;
  }

  function field(name, label, opts) {
    opts = opts || {};
    var id = uid('f');
    var wrap = el('div', 'assistant-field');
    var lab = el('label', 'assistant-field__label', label);
    lab.htmlFor = id;
    wrap.appendChild(lab);
    var box = el('div', 'assistant-field__box');
    var input;
    if (opts.multiline) {
      input = el('textarea', 'assistant-field__input');
      input.rows = opts.rows || 4;
      if (opts.max) input.maxLength = opts.max;
    } else if (opts.options) {
      input = el('select', 'assistant-field__input');
      opts.options.forEach(function (o) {
        var option = el('option', null, o[1]);
        option.value = o[0];
        input.appendChild(option);
      });
    } else {
      input = el('input', 'assistant-field__input');
      input.type = opts.type || 'text';
      if (opts.numeric) input.inputMode = 'decimal';
      if (opts.autocomplete) input.autocomplete = opts.autocomplete;
      else input.autocomplete = 'off';
      if (opts.max) input.maxLength = opts.max;
    }
    input.id = id;
    input.name = name;
    if (opts.value != null) input.value = opts.value;
    if (opts.placeholder) input.placeholder = opts.placeholder;
    box.appendChild(input);
    if (opts.unit) box.appendChild(el('span', 'assistant-field__unit', opts.unit));
    wrap.appendChild(box);
    var err = el('p', 'assistant-field__error');
    err.id = id + '-error';
    err.hidden = true;
    wrap.appendChild(err);
    input.setAttribute('aria-describedby', err.id);
    input.addEventListener('input', function () { setFieldError(input, null); });
    return { wrap: wrap, input: input };
  }
  function setFieldError(input, message) {
    var err = document.getElementById(input.id + '-error');
    if (!err) return;
    err.textContent = message || '';
    err.hidden = !message;
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }

  /* A row of pill radios: [[value, label], …]. */
  function choice(name, legend, options, value) {
    var set = el('fieldset', 'assistant-choice');
    set.appendChild(el('legend', 'assistant-field__label', legend));
    var row = el('div', 'assistant-choice__options');
    options.forEach(function (o) {
      var lab = el('label', 'assistant-choice__option');
      var input = el('input');
      input.type = 'radio';
      input.name = name;
      input.value = o[0];
      if (o[0] === value) input.checked = true;
      lab.appendChild(input);
      lab.appendChild(el('span', null, o[1]));
      row.appendChild(lab);
    });
    set.appendChild(row);
    return {
      wrap: set,
      value: function () {
        var c = set.querySelector('input:checked');
        return c ? c.value : '';
      }
    };
  }

  function checkbox(label, checked) {
    var lab = el('label', 'assistant-check');
    var input = el('input');
    input.type = 'checkbox';
    input.checked = !!checked;
    lab.appendChild(input);
    lab.appendChild(el('span', null, label));
    return { wrap: lab, input: input };
  }

  function formError(form) {
    var p = el('p', 'assistant-tool__error');
    p.setAttribute('role', 'alert');
    p.hidden = true;
    form.appendChild(p);
    return p;
  }
  /* Show a server error: on its field when it names one, else under the form. */
  function showError(form, errorNode, error) {
    var e = error || {};
    var message = e.message || 'Có lỗi xảy ra, bạn thử lại nhé.';
    var target = e.field && form.querySelector('[name="' + e.field + '"]');
    if (target) {
      setFieldError(target, message);
      target.focus();
      errorNode.hidden = true;
    } else {
      errorNode.textContent = message;
      errorNode.hidden = false;
    }
    api.announce(message);
  }
  function busy(btn, on, label) {
    if (on) {
      btn.dataset.label = btn.textContent;
      btn.textContent = label || 'Đang xử lý…';
      btn.disabled = true;
      btn.classList.add('is-loading');
    } else {
      btn.textContent = btn.dataset.label || btn.textContent;
      btn.disabled = false;
      btn.classList.remove('is-loading');
    }
  }
  function actions() { return el('div', 'assistant-tool__actions'); }
  function primary(label) {
    var b = el('button', 'assistant-tool__primary', label);
    b.type = 'submit';
    return b;
  }

  /* ------------------------------------------------------------------ */
  /* Size finder                                                         */
  /* ------------------------------------------------------------------ */
  api.registerTool('size', function (m, node) {
    var ctx = m.context || {};
    var body = scaffold(node, m, 'Tính size', 'size');
    var profile = getProfile();
    var saved = profile.measurements || {};
    var fixedKind = ctx.kind === 'tops' || ctx.kind === 'bottoms' || ctx.kind === 'shoes' ? ctx.kind : null;

    body.appendChild(el('p', 'assistant-tool__lead', ctx.product
      ? 'Mình tính size cho mẫu này theo bảng size của shop.'
      : 'Mình tính size theo bảng size của shop. Số đo của bạn chỉ nằm trên máy này.'));
    var form = el('form', 'assistant-tool__form');
    form.noValidate = true;

    var kind = null;
    if (!ctx.product) {
      kind = choice('kind', 'Bạn cần tính size gì?', [['tops', 'Áo'], ['bottoms', 'Quần'], ['shoes', 'Giày']], 'tops');
      form.appendChild(kind.wrap);
    }
    function currentKind() { return kind ? kind.value() : fixedKind || 'tops'; }

    var clothes = el('div', 'assistant-tool__grid');
    var height = field('height', 'Chiều cao', { unit: 'cm', numeric: true, value: saved.height });
    var weight = field('weight', 'Cân nặng', { unit: 'kg', numeric: true, value: saved.weight });
    clothes.appendChild(height.wrap);
    clothes.appendChild(weight.wrap);
    form.appendChild(clothes);

    var fit = choice('fit', 'Bạn thích mặc thế nào?', [['fitted', FIT_NAMES.fitted], ['regular', FIT_NAMES.regular], ['relaxed', FIT_NAMES.relaxed]], profile.fit || 'regular');
    form.appendChild(fit.wrap);

    var more = el('details', 'assistant-tool__more');
    more.appendChild(el('summary', null, 'Thêm số đo để chính xác hơn (không bắt buộc)'));
    var moreGrid = el('div', 'assistant-tool__grid assistant-tool__grid--3');
    var chest = field('chest', 'Vòng ngực', { unit: 'cm', numeric: true, value: saved.chest });
    var waist = field('waist', 'Vòng eo', { unit: 'cm', numeric: true, value: saved.waist });
    var hips = field('hips', 'Vòng mông', { unit: 'cm', numeric: true, value: saved.hips });
    moreGrid.appendChild(chest.wrap);
    moreGrid.appendChild(waist.wrap);
    moreGrid.appendChild(hips.wrap);
    more.appendChild(moreGrid);
    if (saved.chest || saved.waist || saved.hips) more.open = true;
    form.appendChild(more);

    var shoes = el('div', 'assistant-tool__grid');
    var foot = field('foot', 'Chiều dài bàn chân', { unit: 'cm', numeric: true, value: saved.foot });
    var euSizes = [['', '—']];
    for (var n = 34; n <= 45; n++) euSizes.push([String(n), 'EU ' + n]);
    var shoe = field('shoe', 'Hoặc size bạn hay mang', { options: euSizes });
    shoes.appendChild(foot.wrap);
    shoes.appendChild(shoe.wrap);
    form.appendChild(shoes);

    var remember = checkbox('Lưu số đo trên máy này', true);
    if (!api.kiosk) form.appendChild(remember.wrap);
    else remember.input.checked = false;

    var row = actions();
    var submit = primary('Tính size');
    row.appendChild(submit);
    form.appendChild(row);
    var errorNode = formError(form);
    body.appendChild(form);

    function syncKind() {
      var k = currentKind();
      shoes.hidden = k !== 'shoes';
      clothes.hidden = k === 'shoes';
      fit.wrap.hidden = k === 'shoes';
      more.hidden = k === 'shoes';
    }
    if (kind) kind.wrap.addEventListener('change', syncKind);
    syncKind();

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      errorNode.hidden = true;
      var k = currentKind();
      var payload = { product: ctx.product || undefined, kind: k, fit: fit.value() || 'regular' };
      var numbers = {};
      (k === 'shoes' ? [foot] : [height, weight, chest, waist, hips]).forEach(function (f) {
        var v = f.input.value.trim().replace(',', '.');
        if (v) payload[f.input.name] = numbers[f.input.name] = v;
      });
      if (k === 'shoes' && shoe.input.value) payload.shoe = shoe.input.value;
      busy(submit, true, 'Đang so với bảng size…');
      post('size', payload).then(function (r) {
        busy(submit, false);
        if (!r.ok) return showError(form, errorNode, r.data.error);
        var d = r.data;
        var patch = {};
        if (k !== 'shoes') patch.fit = payload.fit;
        if (d.size && !d.outside && d.kind) {
          var sizes = Object.assign({}, getProfile().sizes);
          sizes[d.kind] = d.size;
          patch.sizes = sizes;
        }
        if (remember.input.checked) {
          var keep = Object.assign({}, getProfile().measurements);
          Object.keys(numbers).forEach(function (key) { keep[key] = Number(numbers[key]); });
          patch.measurements = keep;
        } else {
          patch.measurements = null;
        }
        setProfile(patch);

        var what = d.product ? d.product.title : KIND_NAMES[d.kind] || KIND_NAMES.tops;
        api.finishTool(m.id, d.size && !d.outside ? 'Tính size · ' + d.size + ' cho ' + what : 'Tính size');
        var text = d.reply || '';
        if (d.reasons && d.reasons.length) text += '\n\n' + d.reasons.map(function (x) { return '• ' + x; }).join('\n');
        if (d.confidence && !d.outside) text += '\n\nĐộ chắc chắn: ' + nameOf(CONFIDENCE_NAMES, d.confidence) + (d.confidence === 'low' ? '. Bạn nhắn cho shop để được tư vấn thêm nha.' : '');
        var blocks = [];
        if (d.size && !d.outside && d.product) blocks.push({ type: 'select-size', data: { handle: d.product.handle, size: d.size, alternative: d.alternative || null } });
        api.addReply({
          reply: text,
          blocks: blocks,
          tools: d.outside || d.confidence === 'low' ? ['contact'] : [],
          links: d.product && !onProductPage(d.product.handle) ? [{ label: 'Xem ' + d.product.title, url: d.product.url }] : []
        });
      });
    });
  });

  /* The product page's size radio for a value, when this is that product's page. */
  function onProductPage(handle) {
    return new RegExp('/products/' + handle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$').test(window.location.pathname);
  }
  function sizeInput(value) {
    var sets = document.querySelectorAll('.pdp__option');
    for (var i = 0; i < sets.length; i++) {
      var legend = sets[i].querySelector('legend');
      if (!legend || !/size|kích|cỡ/i.test(legend.textContent)) continue;
      var inputs = sets[i].querySelectorAll('input.pdp__option-input');
      for (var j = 0; j < inputs.length; j++) if (inputs[j].value.toUpperCase() === String(value).toUpperCase()) return inputs[j];
    }
    return null;
  }

  api.registerBlock('select-size', function (data) {
    if (!data.handle || !onProductPage(data.handle)) return null;
    var row = el('div', 'assistant-links');
    [data.size, data.alternative].forEach(function (size) {
      if (!size) return;
      var input = sizeInput(size);
      if (!input) return;
      var b = button('Chọn size ' + size, 'assistant-link' + (size === data.size ? ' assistant-link--strong' : ''), function () {
        input.click();
        b.textContent = 'Đã chọn size ' + size + ' ✓';
        api.announce('Đã chọn size ' + size + ' trên trang này');
      });
      row.appendChild(b);
    });
    return row.childNodes.length ? row : null;
  });

  /* ------------------------------------------------------------------ */
  /* Colour match                                                        */
  /* ------------------------------------------------------------------ */
  var landmarker = null;
  function loadLandmarker() {
    if (!landmarker) {
      landmarker = import(MP_BASE + '/vision_bundle.mjs').then(function (vision) {
        return vision.FilesetResolver.forVisionTasks(MP_BASE + '/wasm').then(function (files) {
          return vision.FaceLandmarker.createFromOptions(files, {
            baseOptions: { modelAssetPath: MP_MODEL, delegate: 'CPU' },
            runningMode: 'IMAGE',
            numFaces: 1
          });
        });
      });
      landmarker.catch(function () { landmarker = null; });
    }
    return landmarker;
  }

  /* sRGB 0–255 → CIELAB (D65); the same formula as lib/colour-season.ts. */
  function toLab(r, g, b) {
    var lin = [r, g, b].map(function (v) {
      var c = v / 255;
      return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    var x = (lin[0] * 0.4124 + lin[1] * 0.3576 + lin[2] * 0.1805) / 0.95047;
    var y = lin[0] * 0.2126 + lin[1] * 0.7152 + lin[2] * 0.0722;
    var z = (lin[0] * 0.0193 + lin[1] * 0.1192 + lin[2] * 0.9505) / 1.08883;
    var f = function (t) { return t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116; };
    return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
  }
  function median(list) {
    var s = list.slice().sort(function (a, b) { return a - b; });
    return s.length ? s[Math.floor(s.length / 2)] : 0;
  }
  function deltaE(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }

  /*
   * Measures undertone (u: −1 cool … +1 warm) and depth (d: −1 light … +1 deep)
   * from a face: cheek and forehead patches for skin, the irises for the eyes,
   * a band above the forehead for hair (used only when it clearly differs from
   * the skin). Returns { problem } when the light makes the reading unreliable.
   */
  function measureFace(canvas, lm) {
    var W = canvas.width, H = canvas.height;
    var data = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
    function pt(i) { return { x: lm[i].x * W, y: lm[i].y * H }; }
    function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
    var faceW = dist(pt(234), pt(454));
    var faceH = dist(pt(10), pt(152));
    if (faceW < 70) return { problem: 'small' };

    function patch(c, r) {
      var rs = [], gs = [], bs = [];
      var r2 = r * r;
      for (var y = Math.max(0, Math.floor(c.y - r)); y <= Math.min(H - 1, Math.ceil(c.y + r)); y++) {
        for (var x = Math.max(0, Math.floor(c.x - r)); x <= Math.min(W - 1, Math.ceil(c.x + r)); x++) {
          if ((x - c.x) * (x - c.x) + (y - c.y) * (y - c.y) > r2) continue;
          var i = (y * W + x) * 4;
          var luma = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
          if (luma < 0.05 || luma > 0.95) continue; // shadows and highlights
          rs.push(data[i]); gs.push(data[i + 1]); bs.push(data[i + 2]);
        }
      }
      if (rs.length < 12) return null;
      return toLab(median(rs), median(gs), median(bs));
    }

    var skinR = faceW * 0.045;
    var spots = [205, 425, 50, 280, 151];
    var skins = spots.map(function (i) { return patch(pt(i), skinR); }).filter(Boolean);
    if (skins.length < 3) return { problem: 'light' };
    var skin = [0, 1, 2].map(function (k) { return median(skins.map(function (s) { return s[k]; })); });

    var irisR = Math.max(2, dist(pt(468), pt(469)) * 0.8);
    var eyes = [patch(pt(468), irisR), patch(pt(473), irisR)].filter(Boolean);
    var eyeL = eyes.length ? (eyes[0][0] + (eyes[1] || eyes[0])[0]) / 2 : null;

    var top = pt(10);
    var hairAt = { x: top.x, y: top.y - faceH * 0.12 };
    var hair = hairAt.y > 4 ? patch(hairAt, faceW * 0.06) : null;
    var hairValid = !!hair && hair[0] < skin[0] - 5 && deltaE(hair, skin) > 15;

    if (skin[0] < COLOUR.L_MIN) return { problem: 'dark' };
    if (skin[0] > COLOUR.L_MAX) return { problem: 'bright' };

    // Coloured light: the whole frame's median a*/b* far from neutral.
    var as = [], bs2 = [];
    var step = Math.max(4, Math.floor(Math.min(W, H) / 60));
    for (var y = 0; y < H; y += step) {
      for (var x = 0; x < W; x += step) {
        var i = (y * W + x) * 4;
        var lab = toLab(data[i], data[i + 1], data[i + 2]);
        as.push(lab[1]); bs2.push(lab[2]);
      }
    }
    if (Math.hypot(median(as), median(bs2)) > COLOUR.CAST) return { problem: 'cast' };

    var hue = Math.atan2(skin[2], skin[1]) * 180 / Math.PI;
    var dark = hairValid ? (eyeL != null ? 0.6 * hair[0] + 0.4 * eyeL : hair[0]) : eyeL;
    var contrast = dark != null ? skin[0] - dark : COLOUR.CONTRAST_NEUTRAL;
    return {
      u: clamp((hue - COLOUR.HUE_NEUTRAL) / COLOUR.HUE_SPAN),
      d: clamp(((COLOUR.L_NEUTRAL - skin[0]) / COLOUR.L_SPAN + (contrast - COLOUR.CONTRAST_NEUTRAL) / COLOUR.CONTRAST_SPAN) / 2),
      spots: spots.map(pt).concat([pt(468), pt(473)]).concat(hairValid ? [hairAt] : []),
      radius: skinR
    };
  }

  /* A small copy of the analysed photo with the sampled spots ringed, so the shopper sees what was measured. */
  function previewOf(canvas, a) {
    var scale = 220 / Math.max(canvas.width, canvas.height);
    var c = document.createElement('canvas');
    c.width = Math.round(canvas.width * scale);
    c.height = Math.round(canvas.height * scale);
    var ctx = c.getContext('2d');
    ctx.drawImage(canvas, 0, 0, c.width, c.height);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ffffff';
    (a.spots || []).forEach(function (p) {
      ctx.beginPath();
      ctx.arc(p.x * scale, p.y * scale, Math.max(3, a.radius * scale), 0, Math.PI * 2);
      ctx.stroke();
    });
    c.className = 'assistant-colour__preview';
    c.setAttribute('role', 'img');
    c.setAttribute('aria-label', 'Ảnh của bạn, có khoanh tròn những điểm mình đã đo trên má, trán và mắt');
    return c;
  }

  var QUESTIONS = [
    { name: 'veins', text: 'Gân ở mặt trong cổ tay bạn nhìn có màu gì?', options: [['green', 'Xanh lá hoặc xanh rêu', 1, 0], ['blue', 'Xanh dương hoặc tím', -1, 0], ['unsure', 'Không rõ lắm', 0, 0]] },
    { name: 'metal', text: 'Bạn đeo trang sức vàng hay bạc thì hợp hơn?', options: [['gold', 'Vàng', 1, 0], ['silver', 'Bạc', -1, 0], ['both', 'Cả hai, hoặc không chắc', 0, 0]] },
    { name: 'sun', text: 'Khi đi nắng, da bạn thường…', options: [['tans', 'Dễ rám nắng', 0.5, 0.5], ['both', 'Ửng đỏ rồi mới rám', 0, 0], ['burns', 'Dễ ửng đỏ, ít khi rám', -0.5, -0.5]] },
    { name: 'contrast', text: 'Màu tóc và mắt tự nhiên của bạn…', options: [['light', 'Sáng hoặc nhạt', 0, -1], ['medium', 'Vừa phải', 0, 0], ['dark', 'Đậm, nổi hẳn so với màu da', 0, 1]] }
  ];

  var PROBLEMS = {
    noface: 'Mình không thấy khuôn mặt nào trong ảnh. Bạn nhìn thẳng vào camera và để cả khuôn mặt trong khung nhé.',
    small: 'Mặt bạn hơi nhỏ trong khung, bạn đưa máy lại gần thêm chút nha.',
    light: 'Ánh sáng không đều nên mình chưa đọc được màu da. Bạn thử quay mặt về phía cửa sổ nhé.',
    dark: 'Ảnh tối quá nên mình chưa đọc được màu da. Bạn thử quay mặt về phía cửa sổ, lúc trời còn sáng nhé.',
    bright: 'Ảnh sáng quá. Bạn tránh chỗ đèn rọi thẳng vào mặt, hoặc tắt đèn flash nhé.',
    cast: 'Ánh sáng đang bị ám màu (đèn vàng hoặc ánh màn hình). Ánh sáng ban ngày từ cửa sổ là chuẩn nhất.',
    model: 'Chưa tải được phần phân tích khuôn mặt. Bạn kiểm tra kết nối, hoặc trả lời mấy câu hỏi thay nhé.',
    webgl: 'Trình duyệt này chưa chạy được phần phân tích khuôn mặt (cần WebGL). Bạn trả lời mấy câu hỏi thay nhé, kết quả cũng chuẩn không kém.'
  };

  api.registerTool('colour', function (m, node) {
    var body = scaffold(node, m, 'Tìm màu hợp da', 'colour');
    var stream = null;
    var photo = null;      // { u, d } from the face
    var previewNode = null;

    function stopCamera() {
      if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
      stream = null;
    }
    function clear() { stopCamera(); body.textContent = ''; }

    var fileInput = el('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/jpeg,image/png,image/webp';
    fileInput.hidden = true;
    fileInput.addEventListener('change', function () {
      var file = fileInput.files && fileInput.files[0];
      fileInput.value = '';
      if (file) fromFile(file);
    });
    node.appendChild(fileInput);

    function intro(note) {
      clear();
      body.appendChild(el('p', 'assistant-tool__lead', 'Mình tìm giúp bạn những màu tôn da nhất. Bạn dùng camera hoặc ảnh selfie (ảnh chỉ nằm trên máy bạn, không bị tải lên), hoặc chỉ cần trả lời 4 câu hỏi.'));
      if (note) {
        var n = el('p', 'assistant-tool__error', note);
        n.setAttribute('role', 'alert');
        body.appendChild(n);
      }
      var row = actions();
      var cam = button('Dùng camera', 'assistant-tool__primary', camera);
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) cam.disabled = true;
      row.appendChild(cam);
      row.appendChild(button('Tải ảnh selfie', 'assistant-tool__btn', function () { fileInput.click(); }));
      row.appendChild(button('Trả lời 4 câu hỏi', 'assistant-tool__btn', function () { photo = null; quiz(); }));
      body.appendChild(row);
      body.appendChild(el('p', 'assistant-tool__hint', 'Chuẩn nhất khi có ánh sáng ban ngày, quay mặt về phía cửa sổ và tắt chế độ làm đẹp.'));
      // Start fetching the model while the shopper decides.
      loadLandmarker().catch(function () {});
    }

    function working(text) {
      clear();
      var p = el('p', 'assistant-tool__working', text);
      p.setAttribute('role', 'status');
      body.appendChild(p);
    }

    function camera() {
      clear();
      body.appendChild(el('p', 'assistant-tool__lead', 'Bạn quay mặt về phía cửa sổ, nhìn thẳng vào camera và để khuôn mặt vừa trong khung bầu dục.'));
      var stage = el('div', 'assistant-camera');
      var video = el('video');
      video.playsInline = true;
      video.muted = true;
      video.setAttribute('playsinline', '');
      video.setAttribute('aria-label', 'Hình xem trước từ camera');
      stage.appendChild(video);
      var guide = el('div', 'assistant-camera__guide');
      guide.setAttribute('aria-hidden', 'true');
      stage.appendChild(guide);
      body.appendChild(stage);
      var status = el('p', 'assistant-tool__hint', 'Đang mở camera…');
      status.setAttribute('role', 'status');
      body.appendChild(status);
      var row = actions();
      var capture = button('Chụp', 'assistant-tool__primary', function () {
        if (!video.videoWidth) return;
        var c = document.createElement('canvas');
        var scale = Math.min(1, 1024 / Math.max(video.videoWidth, video.videoHeight));
        c.width = Math.round(video.videoWidth * scale);
        c.height = Math.round(video.videoHeight * scale);
        c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
        stopCamera();
        analyse(c);
      });
      capture.disabled = true;
      row.appendChild(capture);
      row.appendChild(button('Quay lại', 'assistant-tool__btn', function () { intro(); }));
      body.appendChild(row);

      navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }).then(function (s) {
        if (!body.contains(video)) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
        stream = s;
        video.srcObject = s;
        video.play().catch(function () {});
        video.addEventListener('loadeddata', function () {
          capture.disabled = false;
          status.textContent = 'Sẵn sàng rồi. Khi mặt bạn nằm gọn trong khung bầu dục thì bấm Chụp nhé.';
          capture.focus({ preventScroll: true });
        }, { once: true });
      }, function (err) {
        var blocked = err && (err.name === 'NotAllowedError' || err.name === 'SecurityError');
        intro(blocked ? 'Camera đang bị chặn. Bạn có thể tải ảnh selfie hoặc trả lời mấy câu hỏi thay nhé.' : 'Mình chưa mở được camera trên máy này. Bạn tải ảnh selfie hoặc trả lời mấy câu hỏi thay nhé.');
      });
    }

    function fromFile(file) {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return intro('Mình chỉ đọc được ảnh JPEG, PNG hoặc WebP thôi.');
      working('Đang đọc ảnh…');
      var decode = window.createImageBitmap ? createImageBitmap(file) : Promise.reject(new Error('decode'));
      decode.then(function (bitmap) {
        var scale = Math.min(1, 1024 / Math.max(bitmap.width, bitmap.height));
        var c = document.createElement('canvas');
        c.width = Math.round(bitmap.width * scale);
        c.height = Math.round(bitmap.height * scale);
        c.getContext('2d').drawImage(bitmap, 0, 0, c.width, c.height);
        if (bitmap.close) bitmap.close();
        analyse(c);
      }, function () { intro('Mình không mở được ảnh này. Bạn thử ảnh JPEG hoặc PNG nhé.'); });
    }

    function analyse(canvas) {
      working('Đang phân tích màu da… (ảnh vẫn chỉ nằm trên máy bạn)');
      loadLandmarker().then(function (lm) {
        var faces, a;
        try {
          var result = lm.detect(canvas);
          faces = (result && result.faceLandmarks) || [];
          if (faces.length) a = measureFace(canvas, faces[0]);
        } catch (e) {
          // MediaPipe needs WebGL; some browsers or locked-down devices don't have it.
          return intro(PROBLEMS.webgl);
        }
        if (!faces.length) return intro(PROBLEMS.noface);
        if (a.problem) return intro(PROBLEMS[a.problem]);
        photo = { u: a.u, d: a.d };
        previewNode = previewOf(canvas, a);
        quiz();
      }, function () { intro(PROBLEMS.model); });
    }

    function quiz() {
      clear();
      if (photo && previewNode) {
        var done = el('div', 'assistant-colour__done');
        done.appendChild(previewNode);
        done.appendChild(el('p', 'assistant-tool__lead', 'Đã phân tích xong ảnh. Bạn trả lời thêm 4 câu hỏi nhanh để kết quả chắc hơn, hoặc bỏ qua cũng được.'));
        body.appendChild(done);
      } else {
        body.appendChild(el('p', 'assistant-tool__lead', 'Câu nào biết thì bạn trả lời, không chắc cũng không sao.'));
      }
      var form = el('form', 'assistant-tool__form');
      form.noValidate = true;
      var sets = QUESTIONS.map(function (q) {
        var c = choice(q.name, q.text, q.options.map(function (o) { return [o[0], o[1]]; }), null);
        c.wrap.classList.add('assistant-choice--stack');
        form.appendChild(c.wrap);
        return c;
      });
      var row = actions();
      var submit = primary('Xem màu hợp với mình');
      row.appendChild(submit);
      if (photo) row.appendChild(button('Bỏ qua, chỉ dùng ảnh', 'assistant-tool__btn', function () { result(null, submit); }));
      form.appendChild(row);
      var errorNode = formError(form);
      body.appendChild(form);
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var su = 0, sd = 0, answered = 0;
        QUESTIONS.forEach(function (q, i) {
          var v = sets[i].value();
          var o = q.options.filter(function (x) { return x[0] === v; })[0];
          if (!o) return;
          answered++;
          su += o[2];
          sd += o[3];
        });
        if (!answered && !photo) {
          errorNode.textContent = 'Bạn trả lời ít nhất một câu, hoặc dùng ảnh nhé.';
          errorNode.hidden = false;
          api.announce(errorNode.textContent);
          return;
        }
        result(answered ? { u: clamp(su / 2), d: clamp(sd / 1.25) } : null, submit, form, errorNode);
      });
    }

    function result(answers, submit, form, errorNode) {
      var u, d, conflict = false;
      if (photo && answers) {
        u = (photo.u + answers.u) / 2;
        d = (photo.d + answers.d) / 2;
        conflict = (photo.u * answers.u < 0 && Math.abs(photo.u) > 0.2 && Math.abs(answers.u) > 0.2) ||
          (photo.d * answers.d < 0 && Math.abs(photo.d) > 0.2 && Math.abs(answers.d) > 0.2);
      } else if (photo) {
        u = photo.u; d = photo.d;
      } else {
        u = answers.u; d = answers.d;
      }
      var season = u >= 0 ? (d >= 0 ? 'autumn' : 'spring') : (d >= 0 ? 'winter' : 'summer');
      var strength = Math.min(Math.abs(u), Math.abs(d));
      var confidence = conflict ? 'low' : strength > 0.5 ? 'high' : strength > 0.2 ? 'medium' : 'low';
      var method = photo && answers ? 'photo and answers' : photo ? 'photo' : 'answers';
      var reason = conflict
        ? 'Ảnh và câu trả lời của bạn đang cho kết quả khác nhau. Chụp lại dưới ánh sáng ban ngày sẽ chuẩn hơn.'
        : confidence === 'low'
          ? 'Bạn nằm gần ranh giới giữa hai mùa, nên màu của mùa bên cạnh cũng có thể hợp.'
          : confidence === 'medium' ? 'Kết quả nghiêng khá rõ về một phía, nhưng chưa thật đậm.' : 'Kết quả rõ ràng.';

      if (submit) busy(submit, true, 'Đang tìm màu cho bạn…');
      var p = getProfile();
      post('colours', { season: season, profile: { season: season, sizes: p.sizes || {}, fit: p.fit || null } }).then(function (r) {
        if (submit) busy(submit, false);
        if (!r.ok || !r.data.palette) {
          if (form && errorNode) return showError(form, errorNode, r.data.error);
          return intro((r.data.error && r.data.error.message) || 'Có lỗi xảy ra, bạn thử lại nhé.');
        }
        var palette = r.data.palette;
        setProfile({
          season: season,
          undertone: u >= 0 ? 'warm' : 'cool',
          swatches: (palette.wear || []).map(function (s) { return s.hex; }).filter(function (h) { return HEX.test(h); })
        });
        stopCamera();
        api.finishTool(m.id, 'Tìm màu hợp da · ' + palette.name + ' (' + UNDERTONE_NAMES[u >= 0 ? 'warm' : 'cool'] + ', ' + nameOf(DEPTH_NAMES, palette.depth) + ')');
        api.addReply({
          reply: 'Bạn thuộc tông ' + palette.name + '. ' + palette.description,
          blocks: [{ type: 'palette', data: { name: palette.name, wear: palette.wear, avoid: palette.avoid, confidence: confidence, reason: reason, method: method } }]
        });
        var picks = r.data;
        delete picks.palette;
        api.addReply(picks);
      });
    }

    intro();
    return {
      destroy: stopCamera,
      // Closing the chat or hiding the tab turns the camera off and goes back to the start.
      pause: function () { if (stream) intro('Camera đã tắt khi bạn đóng khung chat. Lúc nào sẵn sàng thì bật lại nhé.'); }
    };
  });

  api.registerBlock('palette', function (data) {
    var wrap = el('div', 'assistant-palette');
    function group(label, list) {
      var ok = (list || []).filter(function (s) { return s && HEX.test(s.hex) && s.name; });
      if (!ok.length) return;
      wrap.appendChild(el('p', 'assistant-palette__label', label));
      var ul = el('ul', 'assistant-palette__swatches');
      ok.forEach(function (s) {
        var li = el('li', 'assistant-palette__swatch');
        var chip = el('span', 'assistant-palette__chip');
        chip.style.backgroundColor = s.hex;
        chip.setAttribute('aria-hidden', 'true');
        li.appendChild(chip);
        li.appendChild(el('span', null, s.name));
        ul.appendChild(li);
      });
      wrap.appendChild(ul);
    }
    group('Nên mặc', data.wear);
    group('Hạn chế', data.avoid);
    if (data.confidence) {
      wrap.appendChild(el('p', 'assistant-palette__meta', 'Độ chắc chắn: ' + nameOf(CONFIDENCE_NAMES, data.confidence) + (data.method ? ' · dựa trên ' + (METHOD_NAMES[data.method] || data.method) : '') + '. ' + (data.reason || '')));
    }
    return wrap;
  });

  /* ------------------------------------------------------------------ */
  /* Orders: lookup, status, requests                                    */
  /* ------------------------------------------------------------------ */
  /* Emails that verified an order this page view ('' = the signed-in customer's own order). Not stored. */
  var verified = {};

  /*
   * Finds an order: the signed-in customer's recent orders to pick from, or
   * order number + email. Calls onFound(orderView, email) when verified.
   */
  function lookup(body, ctx, lead, onFound) {
    body.textContent = '';
    var status = el('p', 'assistant-tool__working', 'Đang tìm đơn hàng của bạn…');
    status.setAttribute('role', 'status');
    body.appendChild(status);
    post('orders', {}).then(function (r) {
      if (r.ok && r.data.orders && r.data.orders.length && !ctx.number) return pick(r.data.orders);
      form();
    });

    function pick(orders) {
      body.textContent = '';
      body.appendChild(el('p', 'assistant-tool__lead', lead + ' Đơn gần đây của bạn:'));
      var list = el('ul', 'assistant-orders');
      orders.forEach(function (o) {
        var li = el('li');
        var b = button('', 'assistant-orders__item', function () {
          b.disabled = true;
          b.setAttribute('aria-busy', 'true');
          post('order', { number: o.number }).then(function (r) {
            b.disabled = false;
            b.removeAttribute('aria-busy');
            if (!r.ok) return api.announce((r.data.error && r.data.error.message) || 'Mình chưa mở được đơn này, bạn thử lại nhé.');
            verified[o.number] = '';
            onFound(r.data, '');
          });
        });
        b.appendChild(el('strong', null, o.name));
        b.appendChild(el('span', null, o.date + ' · ' + o.total));
        b.appendChild(el('span', 'assistant-orders__status', o.status));
        li.appendChild(b);
        list.appendChild(li);
      });
      body.appendChild(list);
      var row = actions();
      row.appendChild(button('Đơn khác', 'assistant-tool__btn', form));
      body.appendChild(row);
    }

    function form() {
      body.textContent = '';
      body.appendChild(el('p', 'assistant-tool__lead', lead + ' Bạn nhập mã đơn và email đã dùng khi đặt hàng nhé.'));
      var f = el('form', 'assistant-tool__form');
      f.noValidate = true;
      var grid = el('div', 'assistant-tool__grid');
      var number = field('number', 'Mã đơn hàng', { placeholder: '#1003', value: ctx.number ? '#' + ctx.number : '', max: 12 });
      var email = field('email', 'Email', { type: 'email', autocomplete: 'email', max: 200 });
      grid.appendChild(number.wrap);
      grid.appendChild(email.wrap);
      f.appendChild(grid);
      var row = actions();
      var submit = primary('Tìm đơn');
      row.appendChild(submit);
      f.appendChild(row);
      var errorNode = formError(f);
      body.appendChild(f);
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        errorNode.hidden = true;
        busy(submit, true, 'Đang tìm…');
        var mail = email.input.value.trim();
        post('order', { number: number.input.value, email: mail }).then(function (r) {
          busy(submit, false);
          if (!r.ok) return showError(f, errorNode, r.data.error);
          verified[r.data.order.number] = mail;
          onFound(r.data, mail);
        });
      });
      (ctx.number ? email : number).input.focus({ preventScroll: true });
    }
  }

  api.registerTool('order', function (m, node) {
    var body = scaffold(node, m, 'Tra cứu đơn hàng', 'order');
    lookup(body, m.context || {}, 'Mình xem tình trạng đơn cho bạn nha.', function (data) {
      var o = data.order;
      api.finishTool(m.id, 'Tra cứu đơn hàng · ' + o.name + ' · ' + o.status_label);
      api.addReply({ reply: data.reply, blocks: [{ type: 'order', data: o }] });
    });
  });

  api.registerBlock('order', function (o) {
    var wrap = el('div', 'assistant-order');
    var head = el('div', 'assistant-order__head');
    head.appendChild(el('strong', null, o.name));
    head.appendChild(el('span', 'assistant-order__badge is-' + String(o.status || '').replace(/[^a-z_]/g, ''), o.status_label));
    wrap.appendChild(head);
    var steps = el('ol', 'assistant-order__steps');
    steps.setAttribute('aria-label', 'Tiến độ đơn hàng');
    (o.steps || []).forEach(function (s) {
      var li = el('li', 'assistant-order__step' + (s.done ? ' is-done' : ''));
      var dot = el('span', 'assistant-order__dot');
      dot.setAttribute('aria-hidden', 'true');
      if (s.done) dot.appendChild(icon(ICONS.check, 12));
      li.appendChild(dot);
      var text = el('span', 'assistant-order__label');
      text.appendChild(el('span', null, s.label + (s.done ? '' : ' (đang chờ)')));
      if (s.detail) text.appendChild(el('small', null, s.detail));
      li.appendChild(text);
      steps.appendChild(li);
    });
    wrap.appendChild(steps);
    var items = el('ul', 'assistant-order__items');
    (o.items || []).forEach(function (it) {
      items.appendChild(el('li', null, it.title + (it.variant_title ? ' (' + it.variant_title + ')' : '') + ' × ' + it.quantity));
    });
    wrap.appendChild(items);
    wrap.appendChild(el('p', 'assistant-order__total', 'Tổng ' + o.total + (o.payment ? ' · ' + o.payment : '')));
    var row = el('div', 'assistant-links');
    function act(label, ctx) {
      var b = button(label, 'assistant-link');
      b.setAttribute('data-assistant-tool', ctx.tool);
      Object.keys(ctx).forEach(function (k) { if (k !== 'tool') b.setAttribute('data-ctx-' + k, String(ctx[k])); });
      row.appendChild(b);
    }
    if (o.can_return) act('Đổi hoặc trả hàng', { tool: 'request', number: o.number, type: 'return' });
    if (o.can_cancel) act('Yêu cầu hủy đơn', { tool: 'request', number: o.number, type: 'cancel' });
    act('Nhắn cho shop', { tool: 'contact', number: o.number });
    wrap.appendChild(row);
    return wrap;
  });

  var REQUEST_LABELS = { return: 'Trả hàng', exchange: 'Đổi hàng', cancel: 'Hủy đơn' };
  /* [code, label]: the code is what the server checks (REASONS in lib/assistant-tools.ts). */
  var REASONS = [['too_small', 'Bị chật'], ['too_large', 'Bị rộng'], ['not_as_pictured', 'Không giống hình'], ['faulty', 'Bị lỗi hoặc hư hỏng'], ['changed_mind', 'Đổi ý'], ['other', 'Lý do khác']];

  api.registerTool('request', function (m, node) {
    var ctx = m.context || {};
    var body = scaffold(node, m, 'Yêu cầu đổi trả', 'request');
    var number = ctx.number ? String(ctx.number).replace(/[^\d]/g, '') : '';

    if (number && Object.prototype.hasOwnProperty.call(verified, number)) {
      requestForm(number, verified[number], null, ctx.type);
    } else {
      lookup(body, { number: number }, 'Trước tiên, mình tìm đơn hàng đã nhé.', function (data, email) {
        requestForm(String(data.order.number), email, data.order, ctx.type);
      });
    }

    function requestForm(num, email, order, preferred) {
      body.textContent = '';
      var types = ['return', 'exchange', 'cancel'];
      if (order) types = types.filter(function (t) { return t === 'cancel' ? order.can_cancel : order.can_return; });
      if (!types.length) {
        body.appendChild(el('p', 'assistant-tool__lead', 'Đơn #' + num + (order && order.status === 'cancelled' ? ' đã hủy rồi nên' : '') + ' không đổi trả hay hủy ở đây được. Bạn nhắn cho shop để được hỗ trợ nhé.'));
        var r0 = actions();
        var c0 = button('Nhắn cho shop', 'assistant-tool__primary');
        c0.setAttribute('data-assistant-tool', 'contact');
        c0.setAttribute('data-ctx-number', num);
        r0.appendChild(c0);
        body.appendChild(r0);
        return;
      }
      body.appendChild(el('p', 'assistant-tool__lead', 'Đơn #' + num + '. Bạn được đổi hoặc trả trong 7 ngày kể từ khi nhận hàng, với đồ chưa mặc và còn nguyên tem mác. Đơn chỉ hủy được trước khi shop gửi hàng. Yêu cầu nào cũng được nhân viên shop xác nhận lại.'));
      var f = el('form', 'assistant-tool__form');
      f.noValidate = true;
      var type = choice('type', 'Bạn muốn làm gì với đơn này?', types.map(function (t) { return [t, REQUEST_LABELS[t]]; }), types.indexOf(preferred) >= 0 ? preferred : types[0]);
      f.appendChild(type.wrap);
      var reason = field('reason', 'Lý do', { options: [['', 'Chọn lý do']].concat(REASONS) });
      f.appendChild(reason.wrap);
      var note = field('note', 'Bạn muốn nhắn thêm gì cho shop không? (không bắt buộc)', { multiline: true, rows: 3, max: 500 });
      f.appendChild(note.wrap);
      var row = actions();
      var submit = primary('Gửi yêu cầu');
      row.appendChild(submit);
      f.appendChild(row);
      var errorNode = formError(f);
      body.appendChild(f);
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        errorNode.hidden = true;
        if (!reason.input.value) {
          setFieldError(reason.input, 'Bạn chọn giúp mình lý do nhé.');
          reason.input.focus();
          return;
        }
        busy(submit, true, 'Đang gửi…');
        var t = type.value();
        post('request', { number: num, email: email, type: t, reason: reason.input.value, note: note.input.value }).then(function (r) {
          busy(submit, false);
          if (!r.ok) return showError(f, errorNode, r.data.error);
          api.finishTool(m.id, 'Đã gửi yêu cầu ' + REQUEST_LABELS[t].toLowerCase() + ' · #' + num);
          api.addReply({ reply: r.data.reply, links: [{ label: 'Chính sách đổi trả', url: '/pages/returns-policy' }] });
        });
      });
    }
  });

  /* ------------------------------------------------------------------ */
  /* Message our team                                                    */
  /* ------------------------------------------------------------------ */
  api.registerTool('contact', function (m, node) {
    var ctx = m.context || {};
    var body = scaffold(node, m, 'Nhắn cho shop', 'contact');
    body.appendChild(el('p', 'assistant-tool__lead', 'Nhân viên shop sẽ trả lời bạn qua email trong vòng 1 ngày làm việc.'));
    var f = el('form', 'assistant-tool__form');
    f.noValidate = true;
    var grid = el('div', 'assistant-tool__grid');
    var name = field('name', 'Tên', { autocomplete: 'name', max: 80 });
    var email = field('email', 'Email', { type: 'email', autocomplete: 'email', max: 200 });
    grid.appendChild(name.wrap);
    grid.appendChild(email.wrap);
    f.appendChild(grid);
    var phone = field('phone', 'Số điện thoại (không bắt buộc)', { type: 'tel', autocomplete: 'tel', max: 20 });
    f.appendChild(phone.wrap);
    var last = api.lastQuestion();
    var start = ctx.number ? 'Chào shop, mình muốn hỏi về đơn #' + ctx.number + '. ' : last ? 'Chào shop, mình vừa hỏi trợ lý: “' + last + '”. ' : '';
    var message = field('message', 'Nội dung', { multiline: true, rows: 4, max: 1000, value: start });
    f.appendChild(message.wrap);
    var transcript = api.transcript(10);
    var include = checkbox('Gửi kèm cuộc trò chuyện này để bạn khỏi phải kể lại', !!transcript);
    if (!transcript) include.wrap.hidden = true;
    f.appendChild(include.wrap);
    var row = actions();
    var submit = primary('Gửi tin nhắn');
    row.appendChild(submit);
    f.appendChild(row);
    var errorNode = formError(f);
    body.appendChild(f);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      errorNode.hidden = true;
      busy(submit, true, 'Đang gửi…');
      post('contact', {
        name: name.input.value,
        email: email.input.value,
        phone: phone.input.value,
        message: message.input.value,
        transcript: include.input.checked ? transcript : ''
      }).then(function (r) {
        busy(submit, false);
        if (!r.ok) return showError(f, errorNode, r.data.error);
        api.finishTool(m.id, 'Đã gửi tin nhắn cho shop');
        api.addReply({ reply: r.data.reply });
      });
    });
  });

  /* ------------------------------------------------------------------ */
  /* Kiểm tra tin nhắn lạ ("Xác minh với chính chủ", lib/verify)         */
  /* ------------------------------------------------------------------ */
  var VERIFY_MAX = 3000;
  var SHIELD = '<path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6Z"/>';
  var VERDICT_ICONS = {
    scam: SHIELD + '<path d="m9.5 9.5 5 5M14.5 9.5l-5 5"/>',
    suspicious: '<path d="M10.3 4.2 2.6 17.5a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z"/><path d="M12 9.5v4M12 17h.01"/>',
    consistent: SHIELD + '<path d="m9 12 2 2 4-4"/>',
    unknown: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.2a2.5 2.5 0 0 1 4.8 1c0 1.7-2.4 2.3-2.4 3.6M12 17h.01"/>'
  };
  var LEVEL_ICONS = {
    danger: '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>',
    warning: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5M12 16h.01"/>',
    ok: '<circle cx="12" cy="12" r="9"/><path d="m8.5 12.5 2.5 2.5 4.5-5"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'
  };
  /* Read out before each finding: the colour and icon alone say nothing to a screen reader. */
  var LEVEL_NAMES = { danger: 'Nguy hiểm', warning: 'Cảnh báo', ok: 'Khớp', info: 'Lưu ý' };
  var TOPIC_NAMES = { refund: 'Hoàn tiền', order_problem: 'Đơn hàng gặp sự cố', delivery: 'Giao hàng', payment: 'Thanh toán', prize: 'Trúng thưởng, quà tặng', account: 'Tài khoản' };
  var REQUEST_NAMES = { otp: 'Đọc mã OTP', transfer: 'Chuyển tiền', credentials: 'Mật khẩu, thông tin thẻ', install_app: 'Cài ứng dụng' };
  /* Which verdict cards have "what I read" open, so a re-render keeps it open. */
  var claimsOpen = {};

  var samplesPromise = null;
  function samples() {
    samplesPromise = samplesPromise || fetch('/demo/tin-nhan-mau.json', { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { return d && Array.isArray(d.messages) ? d.messages.filter(function (m) { return m && typeof m.text === 'string' && typeof m.label === 'string'; }) : []; })
      .catch(function () { return []; });
    return samplesPromise;
  }

  function postVerify(payload, signal) {
    return fetch('/api/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(payload),
      signal: signal
    }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (data) {
        return { ok: res.ok && !!(data && data.verdict), status: res.status, data: data || {} };
      });
    }, function (err) {
      if (err && err.name === 'AbortError') return { ok: false, aborted: true, data: {} };
      var offline = navigator.onLine === false;
      return { ok: false, status: 0, data: { error: { code: 'network', message: offline ? 'Bạn đang offline. Kiểm tra kết nối rồi thử lại nhé.' : 'Chưa kết nối được với shop, bạn thử lại nhé.' } } };
    });
  }

  /* "0912345678" → "0912 345 678", "19001234" → "1900 1234". */
  function phoneText(p) {
    var d = String(p || '');
    if (/^1[89]00\d{4}$/.test(d)) return d.slice(0, 4) + ' ' + d.slice(4);
    if (/^0\d{9}$/.test(d)) return d.slice(0, 4) + ' ' + d.slice(4, 7) + ' ' + d.slice(7);
    return d;
  }

  api.registerTool('verify', function (m, node) {
    var ctx = m.context || {};
    var body = scaffold(node, m, 'Kiểm tra tin nhắn lạ', 'verify');
    body.appendChild(el('p', 'assistant-tool__lead', 'Dán nguyên văn tin nhắn, email hay lời nhắn bạn nhận được, hoặc kể lại cuộc gọi. Mình đối chiếu với đơn hàng của bạn, kênh liên hệ chính thức và chính sách của shop.'));
    var f = el('form', 'assistant-tool__form');
    f.noValidate = true;
    var text = field('message', 'Nội dung tin nhắn', { multiline: true, rows: 6, max: VERIFY_MAX, value: ctx.text || '', placeholder: 'Ví dụ: Đơn #1003 của quý khách bị lỗi, bấm link để nhận hoàn tiền…' });
    f.appendChild(text.wrap);
    // The demo's sample messages (public/demo/tin-nhan-mau.json), when the site has them: for judges trying it.
    samples().then(function (list) {
      if (!list.length || !f.isConnected) return;
      var pick = field('sample', 'Hoặc thử với tin mẫu (dữ liệu demo)', { options: [['', 'Chọn một tin mẫu…']] });
      // Grouped by kind of scam when the file says so ("group"); in file order otherwise.
      var groups = {};
      list.forEach(function (m, i) {
        var parent = pick.input;
        if (typeof m.group === 'string' && m.group) {
          if (!groups[m.group]) {
            groups[m.group] = document.createElement('optgroup');
            groups[m.group].label = m.group;
            pick.input.appendChild(groups[m.group]);
          }
          parent = groups[m.group];
        }
        var option = el('option', null, m.label);
        option.value = String(i);
        parent.appendChild(option);
      });
      pick.input.addEventListener('change', function () {
        var m = list[Number(pick.input.value)];
        if (!m) return;
        text.input.value = m.text;
        setFieldError(text.input, null);
        text.input.focus();
      });
      f.insertBefore(pick.wrap, text.wrap.nextSibling);
    });
    var row = actions();
    var submit = primary('Kiểm tra');
    row.appendChild(submit);
    f.appendChild(row);
    f.appendChild(el('p', 'assistant-tool__hint', 'Trong lúc chờ kết quả, đừng bấm link hay gọi vào số trong tin nhắn.'));
    // What the pasted text is sent to (the Gemini free tier may use inputs to improve Google's products).
    f.appendChild(el('p', 'assistant-tool__hint', 'Tin bạn dán được gửi tới AI (Google Gemini) để đọc và đối chiếu.'));
    var errorNode = formError(f);
    body.appendChild(f);

    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    // Ctrl/⌘ + Enter sends; Enter alone is a new line, as in the pasted message.
    text.input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing) {
        e.preventDefault();
        if (!submit.disabled) f.requestSubmit ? f.requestSubmit() : submit.click();
      }
    });
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      errorNode.hidden = true;
      var message = text.input.value.trim();
      if (!message) {
        setFieldError(text.input, 'Dán nội dung tin nhắn cần kiểm tra.');
        text.input.focus();
        return;
      }
      busy(submit, true, 'Đang đối chiếu…');
      text.input.readOnly = true;
      // The chat's conversation, so staff who take it see what was checked.
      api.conversationId()
        .then(function (cid) { return postVerify({ message: message, conversation_id: cid || undefined }, controller && controller.signal); })
        .then(function (r) {
          if (r.aborted) return;
          busy(submit, false);
          text.input.readOnly = false;
          if (!r.ok) {
            var err = r.data.error || {};
            if (err.code === 'empty' || err.code === 'too_long') err.field = 'message';
            return showError(f, errorNode, err);
          }
          api.finishTool(m.id, 'Đã kiểm tra một tin nhắn · ' + (r.data.label || ''));
          api.addReply({ reply: (r.data.explanation && r.data.explanation.text) || r.data.headline, blocks: [{ type: 'verdict', data: r.data }], bubble: false });
        });
    });
    // Closed before the answer came: drop it.
    return { destroy: function () { if (controller) controller.abort(); } };
  });

  /*
   * The verdict of a message check: the label and headline, the explanation,
   * the evidence (each finding with the words it is about and what it rests
   * on), what to do, and what was read from the message.
   * Everything is plain text: a scam link or number in a quote never becomes
   * a link (and app/layout.tsx turns off phone-number detection).
   */
  api.registerBlock('verdict', function (v, m) {
    var code = VERDICT_ICONS[v.verdict] ? v.verdict : 'unknown';
    var findings = Array.isArray(v.findings) ? v.findings : [];
    var wrap = el('section', 'assistant-verdict is-' + code);
    wrap.setAttribute('aria-label', 'Kết quả kiểm tra tin nhắn: ' + (v.label || ''));

    var head = el('div', 'assistant-verdict__head');
    head.appendChild(icon(VERDICT_ICONS[code], 22));
    var titles = el('div', 'assistant-verdict__titles');
    titles.appendChild(el('span', 'assistant-verdict__label', v.label || ''));
    titles.appendChild(el('p', 'assistant-verdict__headline', v.headline || ''));
    head.appendChild(titles);
    wrap.appendChild(head);

    // The template explanation only strings the findings together: the lists below already say it.
    var explanation = v.explanation && v.explanation.source === 'llm' ? String(v.explanation.text || '') : '';
    if (explanation) wrap.appendChild(el('p', 'assistant-verdict__explain', explanation));

    if (findings.length) {
      var evidence = el('div', 'assistant-verdict__section');
      evidence.appendChild(el('h4', 'assistant-verdict__heading', 'Bằng chứng'));
      var list = el('ul', 'assistant-verdict__findings');
      findings.forEach(function (f) {
        var level = LEVEL_ICONS[f.level] ? f.level : 'info';
        var li = el('li', 'assistant-verdict__finding is-' + level);
        li.appendChild(icon(LEVEL_ICONS[level], 16));
        var textBox = el('div', 'assistant-verdict__finding-text');
        var line = el('p');
        line.appendChild(el('span', 'visually-hidden', LEVEL_NAMES[level] + ': '));
        line.appendChild(document.createTextNode(String(f.text || '')));
        textBox.appendChild(line);
        if (f.quote && String(f.text || '').indexOf(f.quote) < 0) textBox.appendChild(el('p', 'assistant-verdict__quote', 'Trong tin: “' + f.quote + '”'));
        if (f.basis) textBox.appendChild(el('p', 'assistant-verdict__basis', 'Căn cứ: ' + f.basis));
        li.appendChild(textBox);
        list.appendChild(li);
      });
      evidence.appendChild(list);
      wrap.appendChild(evidence);
    }

    if (Array.isArray(v.advice) && v.advice.length) {
      var todo = el('div', 'assistant-verdict__section');
      todo.appendChild(el('h4', 'assistant-verdict__heading', 'Bạn nên làm gì'));
      var steps = el('ul', 'assistant-verdict__advice');
      v.advice.forEach(function (a) { steps.appendChild(el('li', null, String(a))); });
      todo.appendChild(steps);
      wrap.appendChild(todo);
    }

    var c = v.claims || {};
    var rows = [];
    if (c.claimedSender) rows.push(['Tự nhận là', c.claimedSender]);
    if (TOPIC_NAMES[c.topic]) rows.push(['Nói về', TOPIC_NAMES[c.topic]]);
    if (c.orderNumbers && c.orderNumbers.length) rows.push(['Mã đơn', c.orderNumbers.map(function (n) { return '#' + n; }).join(', ')]);
    if (c.amounts && c.amounts.length) rows.push(['Số tiền', c.amounts.map(function (a) { return a.text; }).join(', ')]);
    if (c.links && c.links.length) rows.push(['Link', c.links.map(function (l) { return l.text; }).join(', ')]);
    if (c.phones && c.phones.length) rows.push(['Số điện thoại', c.phones.map(phoneText).join(', ')]);
    if (c.bankAccounts && c.bankAccounts.length) rows.push(['Số tài khoản', c.bankAccounts.map(function (a) { return [a.number, a.bank, a.holder].filter(Boolean).join(' · '); }).join(', ')]);
    var asked = Object.keys(c.requests || {}).filter(function (k) { return c.requests[k] && REQUEST_NAMES[k]; }).map(function (k) { return REQUEST_NAMES[k]; });
    if (asked.length) rows.push(['Yêu cầu bạn', asked.join(', ')]);
    if (c.urgency) rows.push(['Hối thúc', '“' + c.urgency + '”']);
    if (rows.length || v.message) {
      var details = el('details', 'assistant-verdict__claims');
      if (claimsOpen[m.id]) details.open = true;
      details.addEventListener('toggle', function () { claimsOpen[m.id] = details.open; });
      details.appendChild(el('summary', null, 'Những gì mình đọc được từ tin nhắn'));
      if (v.message) details.appendChild(el('p', 'assistant-verdict__message', v.message));
      if (rows.length) {
        var dl = el('dl', 'assistant-verdict__facts');
        rows.forEach(function (r) {
          dl.appendChild(el('dt', null, r[0]));
          dl.appendChild(el('dd', null, r[1]));
        });
        details.appendChild(dl);
      }
      details.appendChild(el('p', 'assistant-verdict__fine', v.source === 'llm'
        ? 'AI đọc tin nhắn; mỗi giá trị đều được dò lại trong nguyên văn, không có thì bỏ.'
        : 'AI đang bận, nên mình đọc tin nhắn bằng quy tắc có sẵn.'));
      wrap.appendChild(details);
    }

    var row = el('div', 'assistant-links assistant-verdict__actions');
    if ((code === 'scam' || code === 'suspicious') && !api.kiosk) {
      var human = api.humanState();
      var talk = button(human === 'staff' ? 'Nhân viên đang hỗ trợ bạn' : human === 'waiting' ? 'Đã báo nhân viên' : 'Gặp nhân viên', 'assistant-link assistant-link--strong', function () {
        api.requestHuman('verify:' + code);
      });
      if (human) talk.disabled = true;
      row.appendChild(talk);
    }
    if (findings.some(function (f) { return f.rule === 'order_unverified'; }) && !api.kiosk) {
      var signIn = el('a', 'assistant-link', 'Đăng nhập để đối chiếu đơn');
      signIn.href = '/account/login';
      row.appendChild(signIn);
    }
    var again = button('Kiểm tra tin khác', 'assistant-link');
    again.setAttribute('data-assistant-tool', 'verify');
    row.appendChild(again);
    wrap.appendChild(row);

    wrap.appendChild(el('p', 'assistant-verdict__fine', 'Kết luận do quy tắc cố định đưa ra, từ hồ sơ đơn hàng, kênh liên hệ chính thức và chính sách của shop, không phải do AI đoán.' +
      (explanation ? ' AI chỉ viết lại lời giải thích.' : '')));
    return wrap;
  });

  renderProfile();
})();
