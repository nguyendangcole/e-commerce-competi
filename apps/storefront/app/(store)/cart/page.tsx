import type { Metadata } from 'next';
import { getSettings } from '@/lib/data/queries';
import { getCart } from '@/lib/cart';
import { imgUrl, money } from '@/lib/liquid';
import { pageMetadata } from '@/lib/seo';
import FbOpenGraphTags from '@/components/FbOpenGraphTags';
import StructuredData from '@/components/StructuredData';

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata('Giỏ hàng');
}

// Ajax steppers, per-row removal and the live shipping bar; the form still posts without JS.
const SCRIPT = `
  (function () {
    'use strict';
    /* theme.js is deferred, so theme.cart does not exist while this parses. */
    document.addEventListener('DOMContentLoaded', function () {
      var root = document.querySelector('[data-cart-page]');
      if (!root || root.dataset.initialized || !window.theme || !theme.cart) return;
      root.dataset.initialized = 'true';

      /* JS is on: steppers and per-row removal take over, the manual update button retires. */
      root.querySelectorAll('[data-row-minus], [data-row-plus], [data-row-remove]').forEach(function (btn) {
        btn.hidden = false;
      });
      var updateBtn = root.querySelector('[data-cart-update]');
      if (updateBtn) updateBtn.hidden = true;

      var busy = false;
      function change(id, qty) {
        if (busy) return;
        busy = true;
        root.classList.add('is-updating');
        theme.cart.change(id, Math.max(0, qty)).catch(function () {}).then(function () {
          busy = false;
          root.classList.remove('is-updating');
        });
      }

      root.addEventListener('click', function (event) {
        var minus = event.target.closest('[data-row-minus]');
        var plus = event.target.closest('[data-row-plus]');
        var remove = event.target.closest('[data-row-remove]');
        var btn = minus || plus || remove;
        if (!btn) return;
        var row = btn.closest('[data-cart-row]');
        if (!row) return;
        var input = row.querySelector('[data-row-qty]');
        var qty = parseInt(input && input.value, 10) || 0;
        change(row.getAttribute('data-id'), remove ? 0 : plus ? qty + 1 : qty - 1);
      });
      root.addEventListener('change', function (event) {
        var input = event.target.closest('[data-row-qty]');
        if (!input) return;
        var row = input.closest('[data-cart-row]');
        if (row) change(row.getAttribute('data-id'), parseInt(input.value, 10) || 0);
      });

      var noteEl = root.querySelector('[data-cart-page-note]');
      if (noteEl) {
        noteEl.addEventListener('change', function () {
          theme.cart.update({ note: noteEl.value });
        });
      }

      var subtotalEl = root.querySelector('[data-cart-page-subtotal]');
      var bar = root.querySelector('[data-shipping-bar]');
      document.addEventListener('cart:updated', function (event) {
        var cart = event.detail;
        if (!cart || !cart.items) return;
        /* The empty state and the item list are different layouts - let the server render it. */
        if (cart.item_count === 0) { window.location.reload(); return; }
        var byId = {};
        cart.items.forEach(function (item) {
          byId[String(item.variant_id || item.id)] = item;
        });
        root.querySelectorAll('[data-cart-row]').forEach(function (row) {
          var item = byId[row.getAttribute('data-id')];
          if (!item) { row.remove(); return; }
          var input = row.querySelector('[data-row-qty]');
          if (input && document.activeElement !== input) input.value = item.quantity;
          var total = row.querySelector('[data-row-total]');
          if (total) total.textContent = theme.formatMoney(item.line_price);
        });
        if (subtotalEl) subtotalEl.textContent = theme.formatMoney(cart.total_price);
        if (bar) {
          var threshold = parseInt(bar.getAttribute('data-threshold'), 10) || 0;
          var msg = bar.querySelector('[data-shipping-msg]');
          var fill = bar.querySelector('[data-shipping-fill]');
          var pct = threshold > 0 ? Math.min(100, Math.round((cart.total_price / threshold) * 100)) : 0;
          if (fill) fill.style.width = pct + '%';
          if (msg) {
            msg.innerHTML = cart.total_price >= threshold
              ? '🎉 Bạn đã được <strong>miễn phí giao hàng</strong>!'
              : 'Mua thêm <strong>' + theme.formatMoney(threshold - cart.total_price) + '</strong> để được <strong>miễn phí giao hàng</strong>';
          }
        }
      });
    });
  })();
`;

/**
 * templates/cart.liquid — fallback cart page (the drawer cart is primary).
 * The free-shipping threshold setting is in VND; the cart is in subunits.
 */
export default async function CartPage() {
  const [settings, cart] = await Promise.all([getSettings(), getCart()]);
  const threshold = (parseInt(String(settings.free_shipping_threshold ?? '0'), 10) || 0) * 100;
  const remaining = threshold - cart.total_price;
  const pct = threshold > 0 ? Math.min(100, Math.floor((cart.total_price * 100) / threshold)) : 0;

  return (
    <>
      <FbOpenGraphTags title="Giỏ hàng" />
      <StructuredData />
      <section className="page-container section-pad cart-page" data-cart-page="">
        <h1 className="section-title">Giỏ hàng của bạn</h1>

        {cart.item_count === 0 ? (
          <div className="cart-page__empty">
            <p>Giỏ hàng của bạn đang trống.</p>
            <a className="btn btn--primary" href="/collections/all">Tiếp tục mua sắm</a>
          </div>
        ) : (
          <>
            {settings.enable_free_shipping_bar !== false && threshold > 0 ? (
              <div className="cart-page__shipping" data-shipping-bar="" data-threshold={threshold}>
                <p className="cart-page__shipping-msg" data-shipping-msg="">
                  {remaining > 0 ? (
                    <>Mua thêm <strong>{money(remaining)}</strong> để được <strong>miễn phí giao hàng</strong></>
                  ) : (
                    <>🎉 Bạn đã được <strong>miễn phí giao hàng</strong>!</>
                  )}
                </p>
                <div className="cart-page__shipping-track">
                  <span className="cart-page__shipping-fill" data-shipping-fill="" style={{ width: `${pct}%` }}></span>
                </div>
              </div>
            ) : null}

            <form action="/cart" method="post">
              <div className="cart-page__items">
                {cart.items.map((item) => (
                  <div key={item.key} className="cart-page__row" data-cart-row="" data-id={item.variant_id || item.id}>
                    <a href={item.url} className="cart-page__media">
                      <img src={imgUrl(item.image, 'compact')} width={72} height={96} alt={item.product_title} loading="lazy" decoding="async" />
                    </a>
                    <div className="cart-page__info">
                      <a className="cart-page__name" href={item.url}>{item.product_title}</a>
                      {item.variant_title && !item.variant_title.includes('Default') ? <p className="cart-page__variant">{item.variant_title}</p> : null}
                      <span className="cart-page__unit">{money(item.price)}</span>
                    </div>
                    <div className="qty cart-page__stepper">
                      <button type="button" className="qty__btn" data-row-minus="" aria-label="Giảm số lượng" hidden>−</button>
                      <input className="qty__input" type="number" name="updates[]" defaultValue={item.quantity} min="0" inputMode="numeric" data-row-qty="" aria-label={`Số lượng ${item.product_title}`} />
                      <button type="button" className="qty__btn" data-row-plus="" aria-label="Tăng số lượng" hidden>+</button>
                    </div>
                    <span className="cart-page__line" data-row-total="">{money(item.line_price)}</span>
                    <button type="button" className="cart-page__remove" data-row-remove="" aria-label={`Xóa ${item.product_title}`} hidden>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M6 18 18 6M6 6l12 12" /></svg>
                    </button>
                  </div>
                ))}
              </div>

              <div className="cart-page__foot">
                <textarea className="input cart-page__note" name="note" rows={3} placeholder="Ghi chú đơn hàng (không bắt buộc)" data-cart-page-note="" aria-label="Ghi chú đơn hàng" defaultValue={cart.note ?? ''} />
                <div className="cart-page__summary">
                  <p className="cart-page__total"><span>Tạm tính</span><strong data-cart-page-subtotal="">{money(cart.total_price)}</strong></p>
                  <p className="cart-page__hint">Phí giao hàng được tính ở bước thanh toán.</p>
                  <div className="cart-page__actions">
                    <button type="submit" name="update" className="btn btn--secondary" data-cart-update="">Cập nhật giỏ hàng</button>
                    <button type="submit" name="checkout" className="btn btn--accent">Thanh toán</button>
                  </div>
                </div>
              </div>
            </form>
          </>
        )}
      </section>
      <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
    </>
  );
}
