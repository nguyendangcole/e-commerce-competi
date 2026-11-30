import type { Cart } from '@/lib/types';
import { getSettings } from '@/lib/data/queries';
import { imgUrl, money } from '@/lib/liquid';

const SCRIPT = `
  (function () {
    'use strict';

    var drawer = document.querySelector('[data-cart-drawer]');
    var overlay = document.querySelector('[data-cart-overlay]');
    if (!drawer || drawer.dataset.initialized) return;
    drawer.dataset.initialized = 'true';

    var itemsEl = drawer.querySelector('[data-cart-items]');
    var emptyEl = drawer.querySelector('[data-cart-empty]');
    var footEl = drawer.querySelector('[data-cart-foot]');
    var countEl = drawer.querySelector('[data-cart-drawer-count]');
    var subtotalEl = drawer.querySelector('[data-cart-subtotal]');
    var noteEl = drawer.querySelector('[data-cart-note]');
    var shippingBar = drawer.querySelector('[data-shipping-bar]');
    var lastFocused = null;

    /* ---- Open / close ---- */
    function trapFocus(event) {
      if (event.key !== 'Tab') return;
      /* offsetParent filters out whichever of the item list / empty state / footer is hidden right now. */
      var focusables = Array.prototype.filter.call(
        drawer.querySelectorAll('a[href], button:not([disabled]), textarea, input, summary'),
        function (el) { return el.offsetParent !== null; }
      );
      if (!focusables.length) return;
      var first = focusables[0];
      var last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    function setOpen(open) {
      drawer.classList.toggle('is-open', open);
      overlay.classList.toggle('is-open', open);
      document.documentElement.classList.toggle('no-scroll', open);
      if (open) {
        lastFocused = document.activeElement;
        drawer.addEventListener('keydown', trapFocus);
        drawer.focus({ preventScroll: true });
      } else {
        drawer.removeEventListener('keydown', trapFocus);
        if (lastFocused && lastFocused.focus) lastFocused.focus();
      }
    }
    document.addEventListener('cart:open', function () { setOpen(true); });
    overlay.addEventListener('click', function () { setOpen(false); });
    drawer.addEventListener('click', function (event) {
      if (event.target.closest('[data-cart-close]')) setOpen(false);
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && drawer.classList.contains('is-open')) setOpen(false);
    });

    /* ---- Rendering ---- */
    function escapeHtml(str) {
      return String(str == null ? '' : str)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function itemHtml(item) {
      var variantId = item.variant_id || item.id;
      var image = item.image ? theme.imageSize(item.image, 'compact') : '';
      var showVariant = item.variant_title && item.variant_title.indexOf('Default') === -1;
      return (
        '<div class="cart-item" data-cart-item>' +
          '<a href="' + escapeHtml(item.url) + '" class="cart-item__media">' +
            (image ? '<img src="' + escapeHtml(image) + '" width="72" height="96" alt="' + escapeHtml(item.product_title) + '" loading="lazy" decoding="async">' : '') +
          '</a>' +
          '<div class="cart-item__info">' +
            '<a class="cart-item__title" href="' + escapeHtml(item.url) + '">' + escapeHtml(item.product_title) + '</a>' +
            (showVariant ? '<p class="cart-item__variant">' + escapeHtml(item.variant_title) + '</p>' : '') +
            '<div class="cart-item__controls">' +
              '<div class="qty">' +
                '<button type="button" class="qty__btn" data-qty-minus data-id="' + variantId + '" data-qty="' + item.quantity + '" aria-label="Giảm số lượng">&minus;</button>' +
                '<span class="qty__value">' + item.quantity + '</span>' +
                '<button type="button" class="qty__btn" data-qty-plus data-id="' + variantId + '" data-qty="' + item.quantity + '" aria-label="Tăng số lượng">+</button>' +
              '</div>' +
              '<span class="cart-item__price">' + theme.formatMoney(item.line_price) + '</span>' +
            '</div>' +
          '</div>' +
          '<button type="button" class="cart-item__remove" data-remove data-id="' + variantId + '" aria-label="Xóa ' + escapeHtml(item.product_title) + '">' +
            '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M6 18 18 6M6 6l12 12"/></svg>' +
          '</button>' +
        '</div>'
      );
    }

    function render(cart) {
      itemsEl.innerHTML = cart.items.map(itemHtml).join('');
      itemsEl.classList.remove('is-updating');
      if (countEl) countEl.textContent = cart.item_count;
      if (subtotalEl) subtotalEl.textContent = theme.formatMoney(cart.total_price);
      if (emptyEl) emptyEl.hidden = cart.item_count > 0;
      if (footEl) footEl.hidden = cart.item_count === 0;
      if (shippingBar) {
        var threshold = parseInt(shippingBar.getAttribute('data-threshold'), 10) || 0;
        var msg = shippingBar.querySelector('[data-shipping-msg]');
        var fill = shippingBar.querySelector('[data-shipping-fill]');
        var pct = threshold > 0 ? Math.min(100, Math.round((cart.total_price / threshold) * 100)) : 0;
        if (fill) fill.style.width = pct + '%';
        if (msg) {
          msg.innerHTML = cart.total_price >= threshold
            ? '🎉 Bạn đã được <strong>miễn phí giao hàng</strong>!'
            : 'Mua thêm <strong>' + theme.formatMoney(threshold - cart.total_price) + '</strong> để được <strong>miễn phí giao hàng</strong>';
        }
      }
    }
    document.addEventListener('cart:updated', function (event) {
      if (event.detail && event.detail.items) render(event.detail);
    });

    /* ---- Quantity / remove (event delegation survives re-renders) ---- */
    itemsEl.addEventListener('click', function (event) {
      var minus = event.target.closest('[data-qty-minus]');
      var plus = event.target.closest('[data-qty-plus]');
      var remove = event.target.closest('[data-remove]');
      var btn = minus || plus || remove;
      if (!btn) return;
      var id = btn.getAttribute('data-id');
      var qty = parseInt(btn.getAttribute('data-qty'), 10) || 0;
      var next = remove ? 0 : plus ? qty + 1 : qty - 1;
      itemsEl.classList.add('is-updating');
      theme.cart.change(id, Math.max(0, next)).catch(function () {
        itemsEl.classList.remove('is-updating');
      });
    });

    /* ---- Order note (saved on change) ---- */
    if (noteEl) {
      noteEl.addEventListener('change', function () {
        theme.cart.update({ note: noteEl.value });
      });
    }
  })();
`;

const CLOSE_ICON = <path d="M6 18 18 6M6 6l12 12" />;

/**
 * snippets/drawer-cart.liquid — Ajax cart drawer, rendered once by the store
 * layout. The server paints the current cart; the inline script opens it on
 * 'cart:open' and re-renders it from the /cart.js payload on 'cart:updated'.
 */
export default async function DrawerCart({ cart }: { cart: Cart }) {
  const settings = await getSettings();
  // The setting is in whole VND, cart totals in subunits.
  const fsThreshold = (parseInt(String(settings.free_shipping_threshold ?? '0'), 10) || 0) * 100;
  const fsRemaining = fsThreshold - cart.total_price;
  const fsPct = fsThreshold > 0 ? Math.min(100, Math.floor((cart.total_price * 100) / fsThreshold)) : 0;

  return (
    <>
      <div className="cart-drawer-overlay" data-cart-overlay=""></div>

      <div className="cart-drawer" data-cart-drawer="" role="dialog" aria-modal="true" aria-label="Giỏ hàng" tabIndex={-1}>
        <header className="cart-drawer__head">
          <span className="cart-drawer__title">
            Giỏ hàng của bạn (<span data-cart-drawer-count="">{cart.item_count}</span>)
          </span>
          <button type="button" className="tap-target" data-cart-close="" aria-label="Đóng giỏ hàng">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
              {CLOSE_ICON}
            </svg>
          </button>
        </header>

        {settings.enable_free_shipping_bar !== false && fsThreshold > 0 ? (
          <div className="cart-drawer__shipping" data-shipping-bar="" data-threshold={fsThreshold}>
            <p className="cart-drawer__shipping-msg" data-shipping-msg="">
              {fsRemaining > 0 ? (
                <>
                  Mua thêm <strong>{money(fsRemaining)}</strong> để được <strong>miễn phí giao hàng</strong>
                </>
              ) : (
                <>
                  🎉 Bạn đã được <strong>miễn phí giao hàng</strong>!
                </>
              )}
            </p>
            <div className="cart-drawer__shipping-track">
              <span className="cart-drawer__shipping-fill" data-shipping-fill="" style={{ width: `${fsPct}%` }}></span>
            </div>
          </div>
        ) : null}

        <div className="cart-drawer__items" data-cart-items="">
          {cart.items.map((item) => {
            const id = item.variant_id || item.id;
            return (
              <div className="cart-item" data-cart-item="" key={item.key}>
                <a href={item.url} className="cart-item__media">
                  <img src={imgUrl(item.image, 'compact') || undefined} width={72} height={96} alt={item.product_title} loading="lazy" decoding="async" />
                </a>
                <div className="cart-item__info">
                  <a className="cart-item__title" href={item.url}>
                    {item.product_title}
                  </a>
                  {/* toCart() reports "Default Title" as null. */}
                  {item.variant_title && !item.variant_title.includes('Default') ? <p className="cart-item__variant">{item.variant_title}</p> : null}
                  <div className="cart-item__controls">
                    <div className="qty">
                      <button type="button" className="qty__btn" data-qty-minus="" data-id={id} data-qty={item.quantity} aria-label="Giảm số lượng">
                        &minus;
                      </button>
                      <span className="qty__value">{item.quantity}</span>
                      <button type="button" className="qty__btn" data-qty-plus="" data-id={id} data-qty={item.quantity} aria-label="Tăng số lượng">
                        +
                      </button>
                    </div>
                    <span className="cart-item__price">{money(item.line_price)}</span>
                  </div>
                </div>
                <button type="button" className="cart-item__remove" data-remove="" data-id={id} aria-label={`Xóa ${item.product_title}`}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
                    {CLOSE_ICON}
                  </svg>
                </button>
              </div>
            );
          })}
        </div>

        <div className="cart-drawer__empty" data-cart-empty="" hidden={cart.item_count > 0}>
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ opacity: 0.25 }}>
            <path d="M15.75 10.5V6a3.75 3.75 0 1 0-7.5 0v4.5m11.356-1.993 1.263 12c.07.665-.45 1.243-1.119 1.243H4.25a1.125 1.125 0 0 1-1.12-1.243l1.264-12A1.125 1.125 0 0 1 5.513 7.5h12.974c.576 0 1.059.435 1.119 1.007Z" />
          </svg>
          <p>Giỏ hàng của bạn đang trống.</p>
          <a className="btn btn--secondary" href="/collections/all" data-cart-close="">
            Tiếp tục mua sắm
          </a>
        </div>

        <footer className="cart-drawer__foot" data-cart-foot="" hidden={cart.item_count === 0}>
          <details className="cart-drawer__note">
            <summary>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
                <path d="M16.86 4.49a1.88 1.88 0 1 1 2.65 2.65L7.5 19.14 4 20l.86-3.5L16.86 4.49Z" />
              </svg> Thêm ghi chú đơn hàng
            </summary>
            <textarea data-cart-note="" rows={3} placeholder="Lời nhắn cho shop…" aria-label="Ghi chú đơn hàng" defaultValue={cart.note ?? ''} />
          </details>

          <div className="cart-drawer__subtotal">
            <span>Tạm tính</span>
            <strong data-cart-subtotal="">{money(cart.total_price)}</strong>
          </div>
          <p className="cart-drawer__hint">Phí giao hàng được tính ở bước thanh toán.</p>
          <a href="/checkout" className="btn btn--accent btn--full cart-drawer__checkout">
            Thanh toán
          </a>
        </footer>
      </div>
      <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
    </>
  );
}
