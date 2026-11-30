import type { Product } from '@/lib/types';
import { getSettings } from '@/lib/data/queries';

const SCRIPT = `
    document.addEventListener('DOMContentLoaded', function () {
      'use strict';
      var root = document.querySelector('[data-recently-viewed]');
      if (!root || !window.theme || !theme.recentlyViewed) return;
      var track = root.querySelector('[data-recent-track]');
      var handle = root.getAttribute('data-handle');

      /* Returns the list as it was before this page view, so the product on
         screen is never offered back to the visitor. */
      var previous = theme.recentlyViewed.record(handle).filter(function (h) {
        return h && h !== handle;
      }).slice(0, 8);
      if (!previous.length) return;

      function escapeHtml(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
          return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
      }

      function cardHtml(product) {
        var url = '/products/' + product.handle;
        var image = product.featured_image || (product.images && product.images[0]) || '';
        if (image) image = theme.imageSize(image, 'grande');
        var onSale = product.compare_at_price && product.compare_at_price > product.price;
        var price = '<span class="price' + (onSale ? ' price--sale' : '') + '">' + theme.formatMoney(product.price) + '</span>';
        if (onSale) price += ' <s class="price--compare">' + theme.formatMoney(product.compare_at_price) + '</s>';
        return (
          '<div class="pdp__related-item">' +
            '<article class="product-card" data-product-card>' +
              '<div class="product-card__media">' +
                '<a class="product-card__media-link" href="' + url + '" aria-label="' + escapeHtml(product.title) + '" tabindex="-1">' +
                  (image ? '<img class="product-card__img" src="' + image + '" width="600" height="800" alt="' + escapeHtml(product.title) + '" loading="lazy" decoding="async">' : '') +
                '</a>' +
              '</div>' +
              '<div class="product-card__info">' +
                '<h3 class="product-card__title"><a href="' + url + '">' + escapeHtml(product.title) + '</a></h3>' +
                '<div class="product-card__prices">' + price + '</div>' +
              '</div>' +
            '</article>' +
          '</div>'
        );
      }

      Promise.all(previous.map(function (h) {
        return fetch('/products/' + encodeURIComponent(h) + '.js')
          .then(function (res) { return res.ok ? res.json() : null; })
          .catch(function () { return null; });
      })).then(function (products) {
        var html = products.filter(Boolean).map(cardHtml).join('');
        if (!html) return;
        track.innerHTML = html;
        root.hidden = false;
        /* The rail measured itself while this section was still hidden. */
        document.dispatchEvent(new CustomEvent('rail:refresh'));
      });
    });
  `;

/**
 * snippets/recently-viewed.liquid — "Recently viewed" rail on the product page.
 * The history lives in localStorage (theme.recentlyViewed); the section stays
 * hidden until the inline script has fetched at least one earlier product.
 */
export default async function RecentlyViewed({ product }: { product: Product }) {
  const settings = await getSettings();
  if (settings.pdp_recently_enable === false) return null;

  return (
    <>
      <section className="pdp__recent" data-recently-viewed="" data-handle={product.handle} hidden>
        <h2 className="section-title pdp__section-title">{settings.pdp_recently_title || 'Đã xem gần đây'}</h2>
        <div className="rail" data-rail="">
          {/* Filled by the script, possibly before hydration: opaque to React so the extra children cannot fail it. */}
          <div className="pdp__related-track" data-rail-track="" data-recent-track="" dangerouslySetInnerHTML={{ __html: '' }} />
          <button type="button" className="rail__arrow rail__arrow--prev" data-rail-prev="" aria-label="Sản phẩm trước">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15.75 19.5 8.25 12l7.5-7.5" />
            </svg>
          </button>
          <button type="button" className="rail__arrow rail__arrow--next" data-rail-next="" aria-label="Sản phẩm tiếp theo">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m8.25 4.5 7.5 7.5-7.5 7.5" />
            </svg>
          </button>
        </div>
      </section>
      <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
    </>
  );
}
