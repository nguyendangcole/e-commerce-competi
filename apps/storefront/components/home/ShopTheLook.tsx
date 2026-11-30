import { getSettings } from '@/lib/data/queries';
import { imageSrcset, imgUrl, isBlank } from '@/lib/liquid';
import PlaceholderMark from '../PlaceholderMark';
import LookbookPin from './LookbookPin';

const SCRIPT = `
  (function () {
    'use strict';
    document.querySelectorAll('[data-stl]').forEach(function (root) {
      if (root.dataset.initialized) return;
      root.dataset.initialized = 'true';

      var pins = root.querySelectorAll('[data-stl-pin]');

      function closeAll(except) {
        pins.forEach(function (pin) {
          if (pin === except) return;
          pin.setAttribute('aria-expanded', 'false');
          pin.parentElement.classList.remove('is-open');
          var tip = pin.parentElement.querySelector('[data-stl-tooltip]');
          if (tip) tip.hidden = true;
        });
      }

      function escapeHtml(value) {
        var div = document.createElement('div');
        div.textContent = value == null ? '' : String(value);
        return div.innerHTML;
      }

      function productHtml(product) {
        var image = product.featured_image || (product.images && product.images[0]) || '';
        if (image) image = theme.imageSize(image, 'compact');
        var variant = null;
        (product.variants || []).some(function (v) {
          if (v.available) { variant = v; return true; }
          return false;
        });
        var url = '/products/' + product.handle;
        return (
          '<div class="stl__product">' +
            (image ? '<img class="stl__product-img" src="' + image + '" width="56" height="72" alt="' + escapeHtml(product.title) + '" loading="lazy" decoding="async">' : '') +
            '<div class="stl__product-info">' +
              '<a class="stl__product-title" href="' + url + '">' + escapeHtml(product.title) + '</a>' +
              '<p class="stl__product-price">' + theme.formatMoney(product.price) + '</p>' +
            '</div>' +
          '</div>' +
          '<div class="stl__actions">' +
            (variant
              ? '<button type="button" class="btn btn--primary" data-quick-add="' + variant.id + '">Thêm nhanh</button>'
              : '<span class="btn btn--secondary" style="pointer-events:none;opacity:.5">Hết hàng</span>') +
            '<a class="btn btn--secondary" href="' + url + '">Xem</a>' +
          '</div>'
        );
      }

      pins.forEach(function (pin) {
        pin.addEventListener('click', function () {
          var tooltip = pin.parentElement.querySelector('[data-stl-tooltip]');
          var body = tooltip.querySelector('[data-stl-body]');
          var open = pin.getAttribute('aria-expanded') === 'true';
          closeAll(pin);
          pin.setAttribute('aria-expanded', String(!open));
          // Lifts this pin's stacking context so the panel clears the other pins.
          pin.parentElement.classList.toggle('is-open', !open);
          tooltip.hidden = open;
          if (open || pin.dataset.loaded) return;

          var handle = pin.getAttribute('data-handle');
          if (!handle) {
            body.innerHTML = '<span class="stl__loading">Chưa gắn sản phẩm cho điểm này.</span>';
            return;
          }
          fetch('/products/' + handle + '.js')
            .then(function (res) {
              if (!res.ok) throw new Error(res.statusText);
              return res.json();
            })
            .then(function (product) {
              pin.dataset.loaded = 'true';
              body.innerHTML = productHtml(product);
            })
            .catch(function () {
              body.innerHTML = '<a class="stl__product-title" href="/products/' + encodeURIComponent(handle) + '">Xem sản phẩm →</a>';
            });
        });
      });

      document.addEventListener('click', function (event) {
        if (!root.contains(event.target)) closeAll(null);
      });
      document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') closeAll(null);
      });
    });
  })();
`;

/**
 * snippets/shop-the-look.liquid — lookbook image with up to four product pins
 * (stl_* settings); hidden until an image or a pin is set.
 */
export default async function ShopTheLook() {
  const settings = await getSettings();
  const pins = [1, 2, 3, 4];
  const show = !!settings.stl_image || pins.some((n) => !isBlank(settings[`stl_pin${n}_product`]));
  if (!show) return null;

  return (
    <>
      <section className="section-pad section--tint" data-stl="">
        <div className="page-container">
          {!isBlank(settings.stl_title) ? (
            <div className="section-head section-head--center" data-reveal="">
              {!isBlank(settings.stl_eyebrow) ? <p className="section-eyebrow">{settings.stl_eyebrow}</p> : null}
              <h2 className="section-title">{settings.stl_title}</h2>
              {!isBlank(settings.stl_subtitle) ? <p className="section-sub">{settings.stl_subtitle}</p> : null}
            </div>
          ) : null}

          <div className="stl__canvas" data-reveal="">
            {settings.stl_image ? (
              <img className="stl__img" src={imgUrl(settings.stl_image, '1024x1024')} srcSet={imageSrcset(settings.stl_image, 21, 10)} sizes="(min-width: 1024px) 70vw, 100vw" width={1024} height={488} alt={settings.stl_title ?? ''} loading="lazy" decoding="async" />
            ) : (
              <div className="stl__img stl__img--placeholder">
                <PlaceholderMark />
              </div>
            )}

            {pins.map((n) => (
              <LookbookPin key={n} product={settings[`stl_pin${n}_product`]} left={settings[`stl_pin${n}_x`]} top={settings[`stl_pin${n}_y`]} />
            ))}
          </div>
        </div>
      </section>
      <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
    </>
  );
}
