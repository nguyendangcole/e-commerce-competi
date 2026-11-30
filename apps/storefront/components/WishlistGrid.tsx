const script = (active: boolean) => `
  (function () {
    'use strict';
    var autoRender = ${active ? 'true' : 'false'};

    function boot() {
      var grid = document.querySelector('[data-wishlist-grid]');
      var empty = document.querySelector('[data-wishlist-empty]');
      var status = document.querySelector('[data-wishlist-status]');
      if (!grid || !empty || !status || !window.theme || !theme.wishlist) return;

      function escapeHtml(value) {
        var div = document.createElement('div');
        div.textContent = value == null ? '' : String(value);
        return div.innerHTML;
      }

      function cardHtml(product) {
        var url = '/products/' + product.handle;
        var image = product.featured_image || (product.images && product.images[0]) || '';
        if (image) image = theme.imageSize(image, 'grande');
        var variant = null;
        (product.variants || []).some(function (v) {
          if (v.available) { variant = v; return true; }
          return false;
        });
        var onSale = product.compare_at_price && product.compare_at_price > product.price;
        var priceHtml = '<span class="price' + (onSale ? ' price--sale' : '') + '">' + theme.formatMoney(product.price) + '</span>';
        if (onSale) {
          priceHtml += ' <s class="price--compare">' + theme.formatMoney(product.compare_at_price) + '</s>';
        }
        var action;
        if (!product.available) {
          action = '<span class="product-card__quick product-card__quick--soldout">Hết hàng</span>';
        } else if (product.variants && product.variants.length === 1 && variant) {
          action = '<button type="button" class="product-card__quick" data-quick-add="' + variant.id + '">Thêm vào giỏ</button>';
        } else {
          action = '<a class="product-card__quick" href="' + url + '">Chọn phân loại</a>';
        }
        return (
          '<article class="product-card" data-product-card>' +
            '<div class="product-card__media">' +
              '<a class="product-card__media-link" href="' + url + '" aria-label="' + escapeHtml(product.title) + '" tabindex="-1">' +
                (image ? '<img class="product-card__img" src="' + image + '" width="600" height="800" alt="' + escapeHtml(product.title) + '" loading="lazy" decoding="async">' : '') +
              '</a>' +
              '<button type="button" class="product-card__wishlist is-active" data-wishlist-toggle="' + escapeHtml(product.handle) + '" aria-label="Bỏ khỏi danh sách yêu thích: ' + escapeHtml(product.title) + '" aria-pressed="true">' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12z"/></svg>' +
              '</button>' +
              action +
            '</div>' +
            '<div class="product-card__info">' +
              '<a class="product-card__title" href="' + url + '">' + escapeHtml(product.title) + '</a>' +
              '<div class="product-card__prices">' + priceHtml + '</div>' +
            '</div>' +
          '</article>'
        );
      }

      var rendering = false;

      function showEmpty() {
        status.hidden = true;
        grid.hidden = true;
        grid.innerHTML = '';
        empty.hidden = false;
      }

      function render() {
        if (rendering) return;
        var handles = theme.wishlist.list();
        if (!handles.length) { showEmpty(); return; }

        rendering = true;
        Promise.all(
          handles.map(function (handle) {
            return fetch('/products/' + encodeURIComponent(handle) + '.js')
              .then(function (res) {
                if (res.status === 404) return { __prune: handle };
                if (!res.ok) return null;
                return res.json();
              })
              .catch(function () { return null; });
          })
        ).then(function (results) {
          rendering = false;
          var products = [];
          results.forEach(function (item) {
            if (!item) return;
            if (item.__prune) { theme.wishlist.remove(item.__prune); return; }
            products.push(item);
          });

          status.hidden = true;
          if (!products.length) { showEmpty(); return; }
          empty.hidden = true;
          grid.innerHTML = products.map(cardHtml).join('');
          grid.hidden = false;
        });
      }

      /* Un-hearting a card here removes it from the grid in place. */
      document.addEventListener('wishlist:updated', function () {
        if (grid.hidden) return;
        var saved = {};
        theme.wishlist.list().forEach(function (handle) { saved[handle] = true; });
        grid.querySelectorAll('[data-wishlist-toggle]').forEach(function (btn) {
          var card = btn.closest('[data-product-card]');
          if (card && !saved[btn.getAttribute('data-wishlist-toggle')]) card.remove();
        });
        if (!grid.children.length) showEmpty();
      });

      theme.wishlistGrid = { render: render };
      if (autoRender) render();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
  })();
`;

/**
 * snippets/wishlist-grid.liquid — the visitor's saved products. The list lives
 * in localStorage (theme.wishlist); the inline script fetches each handle's
 * /products/<handle>.js and prunes the ones that 404. active renders on load;
 * otherwise it waits for theme.wishlistGrid.render() (the 404 page's fallback).
 */
export default async function WishlistGrid({ active }: { active: boolean }) {
  return (
    <>
      <p className="wishlist-page__status" data-wishlist-status="">
        Đang tải danh sách yêu thích…
      </p>

      {/* Filled by the script, possibly before hydration: opaque to React so the extra children cannot fail it. */}
      <div className="product-grid" data-wishlist-grid="" hidden dangerouslySetInnerHTML={{ __html: '' }} />

      <div className="wishlist-page__empty" data-wishlist-empty="" hidden>
        <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12z" />
        </svg>
        <p>Danh sách yêu thích của bạn đang trống. Chạm vào biểu tượng trái tim trên sản phẩm bất kỳ để lưu lại tại đây.</p>
        <a className="btn btn--primary" href="/collections/all">
          Tiếp tục mua sắm
        </a>
      </div>
      <script dangerouslySetInnerHTML={{ __html: script(active) }} />
    </>
  );
}
