/**
 * assets/theme.js — global helpers (vanilla ES6, no jQuery).
 *
 * Ajax cart core + money formatting + delegated quick-add and card swatches.
 *
 * Event contract (used across the theme):
 *   'cart:updated'  detail = full /cart.js payload (includes item_count)
 *   'cart:open'     → opens the drawer cart (snippets/drawer-cart.liquid)
 */
window.theme = window.theme || {};

(function () {
  'use strict';

  var settings = (theme.settings = theme.settings || {});

  /* ---------------------------------------------------------------------- */
  /* Money                                                                   */
  /* ---------------------------------------------------------------------- */
  // Haravan's JSON APIs report prices in subunits: /products/test.js returns
  // 1000000 where the storefront renders 10,000₫ (verified live 2026-08-27).
  var DIVISOR = 100;

  theme.formatMoney = function (amount, format) {
    format = format || settings.moneyFormat || '{{amount_no_decimals_with_comma_separator}}₫';
    var value = (typeof amount === 'string' ? parseFloat(amount) : amount) / DIVISOR;
    if (isNaN(value)) value = 0;

    // Haravan renders {{amount}} without decimals on VND stores (10,000₫, not
    // 10,000.00₫). Set theme.settings.moneyDecimals = 2 for a currency with cents.
    var decimals = typeof settings.moneyDecimals === 'number' ? settings.moneyDecimals : 0;

    function delimit(number, precision, thousands, decimal) {
      var fixed = Math.abs(number).toFixed(precision);
      var parts = fixed.split('.');
      var whole = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, thousands);
      return (number < 0 ? '-' : '') + whole + (parts[1] ? decimal + parts[1] : '');
    }

    return format.replace(/\{\{\s*(\w+)\s*\}\}/, function (_, placeholder) {
      switch (placeholder) {
        case 'amount':
          return delimit(value, decimals, ',', '.');
        case 'amount_no_decimals':
          return delimit(value, 0, ',', '.');
        case 'amount_with_comma_separator':
          return delimit(value, decimals, '.', ',');
        case 'amount_no_decimals_with_comma_separator':
          return delimit(value, 0, '.', ',');
        default:
          return delimit(value, 0, ',', '.');
      }
    });
  };

  /** Insert a Haravan CDN size suffix before the file extension. */
  // Client twin of imgUrl() in lib/liquid.ts. Only Haravan's CDN resizes by a
  // filename suffix; photos uploaded with a w480 copy swap /w1000/ for /w480/
  // at small sizes; any other URL is returned as it is.
  var SMALL_SIZES = ['pico', 'icon', 'thumb', 'small', 'compact', 'medium', 'large'];
  var W1000 = /\/w1000\/(?=[^?#]+\.webp(?:[?#]|$))/;
  theme.imageSize = function (url, size) {
    if (!url) return '';
    if (/(^|\/\/)[^/]*hstatic\.net\//.test(url)) {
      return url.replace(/(\.(jpg|jpeg|gif|png|webp))(\?.*)?$/i, '_' + size + '$1$3');
    }
    if (SMALL_SIZES.indexOf(size) !== -1 && W1000.test(url)) return url.replace(W1000, '/w480/');
    return url;
  };

  /* ---------------------------------------------------------------------- */
  /* Ajax cart API                                                           */
  /* ---------------------------------------------------------------------- */
  function post(url, params) {
    var body = new URLSearchParams();
    Object.keys(params).forEach(function (key) {
      body.append(key, params[key]);
    });
    return fetch(url, {
      method: 'POST',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
      body: body
    }).then(function (res) {
      if (!res.ok) {
        return res.json().then(
          function (err) { return Promise.reject(err); },
          function () { return Promise.reject({ message: res.statusText }); }
        );
      }
      return res.json();
    });
  }

  theme.cart = {
    get: function () {
      return fetch('/cart.js', { headers: { 'X-Requested-With': 'XMLHttpRequest' } }).then(function (res) {
        return res.json();
      });
    },
    /** Add a variant, then broadcast the fresh cart. */
    add: function (variantId, quantity) {
      return post('/cart/add.js', { id: variantId, quantity: quantity || 1 }).then(theme.cart.refresh);
    },
    /** Set the quantity for a variant id (0 removes it). */
    change: function (variantId, quantity) {
      return post('/cart/change.js', { id: variantId, quantity: quantity }).then(theme.cart.refresh);
    },
    /** e.g. theme.cart.update({ note: '...' }) */
    update: function (params) {
      return post('/cart/update.js', params).then(theme.cart.refresh);
    },
    refresh: function () {
      return theme.cart.get().then(function (cart) {
        document.dispatchEvent(new CustomEvent('cart:updated', { detail: cart }));
        return cart;
      });
    }
  };

  /* ---------------------------------------------------------------------- */
  /* Quick add — any element with [data-quick-add="<variant id>"]           */
  /* ---------------------------------------------------------------------- */
  document.addEventListener('click', function (event) {
    var btn = event.target.closest('[data-quick-add]');
    if (!btn || btn.disabled) return;
    event.preventDefault();
    btn.disabled = true;
    btn.classList.add('is-loading');
    theme.cart
      .add(btn.getAttribute('data-quick-add'), parseInt(btn.getAttribute('data-quantity'), 10) || 1)
      .then(function () {
        document.dispatchEvent(new CustomEvent('cart:open'));
      })
      .catch(function (err) {
        window.alert((err && (err.description || err.message)) || 'Không thể thêm vào giỏ hàng.');
      })
      .then(function () {
        btn.disabled = false;
        btn.classList.remove('is-loading');
      });
  });

  /* ---------------------------------------------------------------------- */
  /* Wishlist — localStorage list of product handles                         */
  /*   theme.wishlist.{list,count,has,toggle,remove}                         */
  /*   [data-wishlist-toggle="<handle>"] hearts sync everywhere              */
  /*   [data-wishlist-count] badges show the live count                      */
  /*   Event: 'wishlist:updated' detail = { handles, count }                 */
  /* ---------------------------------------------------------------------- */
  var WISHLIST_KEY = 'theme:wishlist';

  function wishlistRead() {
    try {
      var value = JSON.parse(window.localStorage.getItem(WISHLIST_KEY));
      return Array.isArray(value) ? value : [];
    } catch (e) {
      return [];
    }
  }

  function wishlistWrite(handles) {
    try {
      window.localStorage.setItem(WISHLIST_KEY, JSON.stringify(handles));
    } catch (e) {
      /* private mode / storage blocked — hearts still work for this page */
    }
    document.dispatchEvent(
      new CustomEvent('wishlist:updated', { detail: { handles: handles, count: handles.length } })
    );
  }

  theme.wishlist = {
    list: wishlistRead,
    count: function () {
      return wishlistRead().length;
    },
    has: function (handle) {
      return wishlistRead().indexOf(handle) !== -1;
    },
    /** Add if absent, remove if present. Returns true when the item was added. */
    toggle: function (handle) {
      var handles = wishlistRead();
      var index = handles.indexOf(handle);
      if (index === -1) handles.unshift(handle);
      else handles.splice(index, 1);
      wishlistWrite(handles);
      return index === -1;
    },
    remove: function (handle) {
      var handles = wishlistRead();
      var index = handles.indexOf(handle);
      if (index !== -1) {
        handles.splice(index, 1);
        wishlistWrite(handles);
      }
    }
  };

  function wishlistSync() {
    var handles = wishlistRead();
    document.querySelectorAll('[data-wishlist-toggle]').forEach(function (btn) {
      var active = handles.indexOf(btn.getAttribute('data-wishlist-toggle')) !== -1;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    document.querySelectorAll('[data-wishlist-count]').forEach(function (el) {
      el.textContent = handles.length;
      el.classList.toggle('is-empty', handles.length === 0);
    });
  }

  document.addEventListener('click', function (event) {
    var btn = event.target.closest('[data-wishlist-toggle]');
    if (!btn) return;
    event.preventDefault();
    theme.wishlist.toggle(btn.getAttribute('data-wishlist-toggle'));
  });

  document.addEventListener('wishlist:updated', wishlistSync);
  /* Another tab changed the list — mirror it here. */
  window.addEventListener('storage', function (event) {
    if (event.key === WISHLIST_KEY) wishlistSync();
  });
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wishlistSync);
  } else {
    wishlistSync();
  }

  /* ---------------------------------------------------------------------- */
  /* Recently viewed — localStorage list of handles, newest first            */
  /*   theme.recentlyViewed.{list,record}                                    */
  /*   record() returns the list as it stood BEFORE this call, which is what  */
  /*   lets a product page show everything except the product being viewed.   */
  /* ---------------------------------------------------------------------- */
  var RECENT_KEY = 'theme:recently-viewed';
  var RECENT_MAX = 12;

  function recentRead() {
    try {
      var value = JSON.parse(window.localStorage.getItem(RECENT_KEY));
      return Array.isArray(value) ? value : [];
    } catch (e) {
      return [];
    }
  }

  theme.recentlyViewed = {
    list: recentRead,
    record: function (handle) {
      var before = recentRead();
      if (!handle) return before;
      var next = before.filter(function (h) { return h !== handle; });
      next.unshift(handle);
      try {
        window.localStorage.setItem(RECENT_KEY, JSON.stringify(next.slice(0, RECENT_MAX)));
      } catch (e) {
        /* private mode — the rail simply stays empty next visit */
      }
      return before;
    }
  };

  /* ---------------------------------------------------------------------- */
  /* Product card color swatches — swap the card thumbnail                   */
  /* ---------------------------------------------------------------------- */
  document.addEventListener('click', function (event) {
    var swatch = event.target.closest('[data-swatch]');
    if (!swatch) return;
    var card = swatch.closest('[data-product-card]');
    if (!card) return;
    event.preventDefault();
    card.querySelectorAll('[data-swatch].is-active').forEach(function (active) {
      active.classList.remove('is-active');
    });
    swatch.classList.add('is-active');
    var image = swatch.getAttribute('data-image');
    var primary = card.querySelector('[data-primary-image]');
    if (image && primary) {
      // The srcset ladder belongs to the old image, so drop it before swapping.
      primary.removeAttribute('srcset');
      primary.removeAttribute('sizes');
      primary.src = image;
    }
  });

  /* ---------------------------------------------------------------------- */
  /* Predictive search                                                       */
  /* ---------------------------------------------------------------------- */
  /*
     Haravan has no search JSON endpoint: /search/suggest.json is a 404, and
     an alternate ?view= template is ignored (both probed live 2026-08-28).
     So this fetches the ordinary search page and reads the product cards out
     of it with DOMParser. That is a ~43 KB response, hence the debounce, the
     in-flight abort and the per-query cache. Fields are copied with
     textContent, never innerHTML. */
  var searchInput = document.querySelector('[data-search-input]');
  var searchResults = document.querySelector('[data-search-results]');
  if (searchInput && searchResults) {
    var searchHits = searchResults.querySelector('[data-search-hits]');
    var searchStatus = searchResults.querySelector('[data-search-status]');
    var searchAll = searchResults.querySelector('[data-search-all]');
    var searchTimer = null;
    var searchAbort = null;
    var searchCache = {};
    var SEARCH_LIMIT = 6;
    var SEARCH_MIN = 2;

    function searchUrl(query) {
      return '/search?type=product&q=' + encodeURIComponent(query);
    }
    function hideResults() {
      searchResults.hidden = true;
      searchInput.setAttribute('aria-expanded', 'false');
    }
    function showResults() {
      searchResults.hidden = false;
      searchInput.setAttribute('aria-expanded', 'true');
    }

    function renderResults(query, html) {
      var doc = new DOMParser().parseFromString(html, 'text/html');
      var cards = doc.querySelectorAll('[data-product-card]');
      var countEl = doc.querySelector('[data-search-count]');
      var total = countEl ? parseInt(countEl.getAttribute('data-search-count'), 10) : cards.length;

      searchHits.textContent = '';
      if (!cards.length) {
        searchStatus.textContent = 'Không tìm thấy sản phẩm nào cho “' + query + '”.';
        searchAll.hidden = true;
        showResults();
        return;
      }

      for (var i = 0; i < cards.length && i < SEARCH_LIMIT; i++) {
        var card = cards[i];
        var titleLink = card.querySelector('.product-card__title a');
        if (!titleLink) continue;
        var thumb = card.querySelector('[data-primary-image]');
        var price = card.querySelector('.price');

        var hit = document.createElement('a');
        hit.className = 'search-hit';
        hit.href = titleLink.getAttribute('href');

        var media = document.createElement('span');
        media.className = 'search-hit__media';
        if (thumb) {
          var img = document.createElement('img');
          img.src = thumb.getAttribute('src');
          img.alt = '';
          img.loading = 'lazy';
          media.appendChild(img);
        }
        hit.appendChild(media);

        var text = document.createElement('span');
        text.className = 'search-hit__text';
        var name = document.createElement('span');
        name.className = 'search-hit__title';
        name.textContent = titleLink.textContent.trim();
        text.appendChild(name);
        if (price) {
          var cost = document.createElement('span');
          cost.className = 'search-hit__price';
          cost.textContent = price.textContent.trim();
          text.appendChild(cost);
        }
        hit.appendChild(text);

        var li = document.createElement('li');
        li.appendChild(hit);
        searchHits.appendChild(li);
      }

      searchStatus.textContent = total + ' kết quả';
      searchAll.hidden = false;
      searchAll.href = searchUrl(query);
      searchAll.textContent = total > SEARCH_LIMIT ? 'Xem tất cả ' + total + ' kết quả' : 'Xem trang kết quả';
      showResults();
    }

    function runSearch(query) {
      if (searchCache[query]) {
        renderResults(query, searchCache[query]);
        return;
      }
      searchStatus.textContent = 'Đang tìm…';
      searchHits.textContent = '';
      searchAll.hidden = true;
      showResults();

      if (searchAbort) searchAbort.abort();
      searchAbort = typeof AbortController === 'function' ? new AbortController() : null;
      fetch(searchUrl(query), {
        signal: searchAbort ? searchAbort.signal : undefined,
        headers: { 'X-Requested-With': 'XMLHttpRequest' }
      })
        .then(function (res) { return res.text(); })
        .then(function (html) {
          searchCache[query] = html;
          if (searchInput.value.trim() === query) renderResults(query, html);
        })
        .catch(function (err) {
          if (err && err.name === 'AbortError') return;
          // A failed lookup should never block the real search form.
          hideResults();
        });
    }

    searchInput.addEventListener('input', function () {
      var query = searchInput.value.trim();
      window.clearTimeout(searchTimer);
      if (query.length < SEARCH_MIN) {
        if (searchAbort) searchAbort.abort();
        hideResults();
        return;
      }
      searchTimer = window.setTimeout(function () { runSearch(query); }, 350);
    });

    searchInput.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && !searchResults.hidden) {
        // Close the suggestions first; a second Escape closes the panel.
        event.stopPropagation();
        hideResults();
      } else if (event.key === 'ArrowDown' && !searchResults.hidden) {
        var first = searchHits.querySelector('.search-hit');
        if (first) {
          event.preventDefault();
          first.focus();
        }
      }
    });

    searchHits.addEventListener('keydown', function (event) {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      var hits = Array.prototype.slice.call(searchHits.querySelectorAll('.search-hit'));
      var index = hits.indexOf(document.activeElement);
      if (index === -1) return;
      event.preventDefault();
      var next = index + (event.key === 'ArrowDown' ? 1 : -1);
      if (next < 0) searchInput.focus();
      else if (hits[next]) hits[next].focus();
    });
  }

  /* ---------------------------------------------------------------------- */
  /* Copy link — [data-copy-link="<url>"]                                    */
  /* ---------------------------------------------------------------------- */
  document.addEventListener('click', function (event) {
    var btn = event.target.closest('[data-copy-link]');
    if (!btn) return;
    event.preventDefault();
    var url = btn.getAttribute('data-copy-link');

    function copied() {
      btn.classList.add('is-copied');
      window.setTimeout(function () { btn.classList.remove('is-copied'); }, 1800);
    }
    // The Clipboard API needs a secure context; fall back to a hidden field.
    function legacyCopy() {
      var field = document.createElement('textarea');
      field.value = url;
      field.setAttribute('readonly', '');
      field.style.position = 'fixed';
      field.style.opacity = '0';
      document.body.appendChild(field);
      field.select();
      try {
        document.execCommand('copy');
        copied();
      } catch (e) {
        window.prompt('Sao chép liên kết:', url);
      }
      document.body.removeChild(field);
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(url).then(copied, legacyCopy);
    } else {
      legacyCopy();
    }
  });

  /* ---------------------------------------------------------------------- */
  /* Policy page contents list                                               */
  /* ---------------------------------------------------------------------- */
  /* Built from the headings the merchant actually wrote, so a policy page
     needs no configuration. Below three headings a contents list is just
     clutter, so it stays hidden.

     Haravan's rich-text editor never emits an h2: a section heading comes out
     as a paragraph that is entirely bold. Checked against the policy pages of
     a real store, where every heading was written that way — matching only
     real headings would mean the contents list never appeared. */
  var policyToc = document.querySelector('[data-policy-toc]');
  var policyBody = document.querySelector('[data-policy-body]');
  if (policyToc && policyBody) {
    var policyList = policyToc.querySelector('[data-policy-toc-list]');
    var policyHeadings = [];
    policyBody.querySelectorAll('h2, h3, p').forEach(function (node) {
      if (node.tagName === 'H2' || node.tagName === 'H3') {
        policyHeadings.push({ el: node, sub: node.tagName === 'H3' });
        return;
      }
      var text = node.textContent.trim();
      if (!text || text.length > 90) return;
      var bold = node.querySelector('strong, b');
      if (bold && bold.textContent.trim() === text) {
        node.classList.add('policy__heading');
        policyHeadings.push({ el: node, sub: false });
      }
    });

    if (policyList && policyHeadings.length >= 3) {
      policyHeadings.forEach(function (heading, index) {
        if (!heading.el.id) heading.el.id = 'section-' + (index + 1);
        var link = document.createElement('a');
        link.href = '#' + heading.el.id;
        link.textContent = heading.el.textContent.trim();
        var item = document.createElement('li');
        if (heading.sub) item.className = 'is-sub';
        item.appendChild(link);
        policyList.appendChild(item);
      });
      policyToc.hidden = false;
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Back to top                                                             */
  /* ---------------------------------------------------------------------- */
  var toTop = document.querySelector('[data-to-top]');
  if (toTop) {
    var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    var toTopTicking = false;
    var syncToTop = function () {
      toTop.hidden = (window.pageYOffset || document.documentElement.scrollTop) < 600;
    };
    window.addEventListener('scroll', function () {
      if (toTopTicking) return;
      toTopTicking = true;
      window.requestAnimationFrame(function () {
        syncToTop();
        toTopTicking = false;
      });
    }, { passive: true });
    toTop.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
    });
    syncToTop();
  }

  /* ---------------------------------------------------------------------- */
  /* Promo popup — opt-in, dismissal remembered in localStorage              */
  /* ---------------------------------------------------------------------- */
  var popup = document.querySelector('[data-promo-popup]');
  if (popup) {
    var POPUP_KEY = 'theme:popup-dismissed';
    var popupDays = parseInt(popup.getAttribute('data-days'), 10) || 7;
    var popupDelay = parseInt(popup.getAttribute('data-delay'), 10);
    var popupOpener = null;

    function popupSuppressed() {
      try {
        var until = parseInt(window.localStorage.getItem(POPUP_KEY), 10);
        return !!until && until > Date.now();
      } catch (e) {
        return false;
      }
    }
    function openPopup() {
      if (!popup.hidden) return;
      popupOpener = document.activeElement;
      popup.hidden = false;
      document.documentElement.classList.add('no-scroll');
      var focusable = popup.querySelector('input, a, button');
      if (focusable) focusable.focus({ preventScroll: true });
    }
    function closePopup() {
      popup.hidden = true;
      document.documentElement.classList.remove('no-scroll');
      try {
        window.localStorage.setItem(POPUP_KEY, String(Date.now() + popupDays * 86400000));
      } catch (e) {
        /* private mode — it will simply show again next visit */
      }
      if (popupOpener && popupOpener.focus) popupOpener.focus();
    }

    popup.querySelectorAll('[data-promo-close]').forEach(function (el) {
      el.addEventListener('click', closePopup);
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && !popup.hidden) closePopup();
    });

    // Haravan reloads the page after the newsletter form posts, so a result
    // message has to be shown straight away or it would never be seen.
    if (popup.querySelector('.form-success, .form-errors')) {
      openPopup();
    } else if (!popupSuppressed()) {
      window.setTimeout(openPopup, (isNaN(popupDelay) ? 5 : popupDelay) * 1000);
    }
  }
  /* ---------------------------------------------------------------------- */
  /* Scroll reveal                                                           */
  /*   [data-reveal]       fades one element up as it enters the viewport    */
  /*   [data-reveal-list]  staggers its own children (delays live in CSS)    */
  /* ---------------------------------------------------------------------- */
  // The hidden starting state is applied by CSS only under .reveal-ready, a
  // class the inline head script adds and only when motion is welcome. So with
  // JavaScript off, or with prefers-reduced-motion set, nothing is ever hidden
  // — the page just renders. Each element is unobserved once shown.
  (function () {
    if (!document.documentElement.classList.contains('reveal-ready')) return;
    var targets = document.querySelectorAll('[data-reveal], [data-reveal-list]');
    if (!targets.length) return;

    function showAll(instant) {
      Array.prototype.forEach.call(targets, function (el) {
        el.classList.add(instant ? 'is-instant' : 'is-revealed');
      });
    }
    if (!('IntersectionObserver' in window)) { showAll(false); return; }

    // Whatever is already on screen must not animate. An observer only ever
    // calls back after the first paint, so animating it would blank the top of
    // every page for a frame and then fade it in — on each navigation, on the
    // content the visitor is already looking at. .is-instant skips straight to
    // the finished state; only what is still below the fold gets the reveal.
    var fold = window.innerHeight;
    var pending = [];
    Array.prototype.forEach.call(targets, function (el) {
      if (el.getBoundingClientRect().top < fold) el.classList.add('is-instant');
      else pending.push(el);
    });
    if (!pending.length) return;

    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-revealed');
        observer.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.04 });

    pending.forEach(function (el) { observer.observe(el); });
  })();

  /* ---------------------------------------------------------------------- */
  /* Horizontal rails — [data-rail] wrapping [data-rail-track] + arrows      */
  /*   Arrows disable at each end; a track that fits gets .rail--static so    */
  /*   the arrows can be hidden entirely.                                     */
  /*   Listens for 'rail:refresh' — a rail inside a hidden tab panel measures  */
  /*   as zero-width until that panel is shown.                               */
  /* ---------------------------------------------------------------------- */
  document.querySelectorAll('[data-rail]').forEach(function (rail) {
    var track = rail.querySelector('[data-rail-track]');
    if (!track) return;
    var prev = rail.querySelector('[data-rail-prev]');
    var next = rail.querySelector('[data-rail-next]');

    function step() {
      return Math.max(220, Math.round(track.clientWidth * 0.8));
    }
    function sync() {
      var max = track.scrollWidth - track.clientWidth;
      rail.classList.toggle('rail--static', max <= 4);
      if (prev) prev.disabled = track.scrollLeft <= 4;
      if (next) next.disabled = track.scrollLeft >= max - 4;
    }
    if (prev) prev.addEventListener('click', function () { track.scrollBy({ left: -step(), behavior: 'smooth' }); });
    if (next) next.addEventListener('click', function () { track.scrollBy({ left: step(), behavior: 'smooth' }); });

    var railTicking = false;
    track.addEventListener('scroll', function () {
      if (railTicking) return;
      railTicking = true;
      window.requestAnimationFrame(function () { sync(); railTicking = false; });
    }, { passive: true });

    window.addEventListener('resize', sync);
    document.addEventListener('rail:refresh', sync);
    sync();
  });

  /* ---------------------------------------------------------------------- */
  /* reCAPTCHA rescue                                                        */
  /* ---------------------------------------------------------------------- */
  /* Haravan injects one script per Liquid form, each declaring the same
     top-level `let recaptchaElm` - so from the second form on, the block is a
     SyntaxError that never runs and its form submits with no token
     (HANDOVER 3.9d). Re-running each dead block inside a Function gives its
     `let`s a private scope, wiring that form after all. The redeclaration
     guarantees every block after the first failed, so a re-run cannot
     double-bind. The theme still renders one signup form per page as defense
     in depth; this covers the pages that legitimately need two, such as
     login + password recovery. */
  (function () {
    var blocks = Array.prototype.filter.call(
      document.querySelectorAll('script:not([src])'),
      function (script) { return /^\s*let\s+recaptchaElm\b/.test(script.textContent); }
    );
    for (var i = 1; i < blocks.length; i++) {
      try {
        new Function(blocks[i].textContent)();
      } catch (e) {
        /* leave that form exactly as it was */
      }
    }
  })();
})();
