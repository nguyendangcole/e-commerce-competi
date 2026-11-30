const SCRIPT = `
  (function () {
    'use strict';

    function boot() {
      var modal = document.querySelector('[data-quick-view-modal]');
      if (!modal || modal.dataset.initialized) return;
      modal.dataset.initialized = 'true';

      var body = modal.querySelector('[data-qv-body]');
      var panel = modal.querySelector('.qv__panel');
      var lastFocus = null;
      var product = null;
      var selection = [];

      function escapeHtml(value) {
        var div = document.createElement('div');
        div.textContent = value == null ? '' : String(value);
        return div.innerHTML;
      }

      function optionValues(index) {
        var seen = [];
        product.variants.forEach(function (v) {
          var val = v.options ? v.options[index] : v['option' + (index + 1)];
          if (val != null && seen.indexOf(val) === -1) seen.push(val);
        });
        return seen;
      }

      /* The variant whose options match every current selection. */
      function currentVariant() {
        return product.variants.filter(function (v) {
          return selection.every(function (val, i) {
            var vv = v.options ? v.options[i] : v['option' + (i + 1)];
            return val == null || vv === val;
          });
        })[0] || null;
      }

      /* Is any variant with this value at this position in stock? */
      function valueAvailable(index, value) {
        return product.variants.some(function (v) {
          var vv = v.options ? v.options[index] : v['option' + (index + 1)];
          if (vv !== value) return false;
          return v.available && selection.every(function (sel, i) {
            if (i === index || sel == null) return true;
            var other = v.options ? v.options[i] : v['option' + (i + 1)];
            return other === sel;
          });
        });
      }

      function render() {
        var variant = currentVariant();
        var image = (variant && variant.featured_image && variant.featured_image.src) || product.featured_image || (product.images || [])[0] || '';
        if (image) image = theme.imageSize(image, 'grande');
        var price = variant ? variant.price : product.price;
        var compare = variant ? variant.compare_at_price : product.compare_at_price;
        var onSale = compare && compare > price;
        var available = variant ? variant.available : product.available;
        var url = '/products/' + product.handle;

        var optionsHtml = '';
        var names = product.options || [];
        names.forEach(function (name, index) {
          var label = typeof name === 'string' ? name : name.name;
          var values = optionValues(index);
          /* Haravan localises the placeholder option name ("Tiêu đề"), so key
             off the value sentinel instead of the label. */
          if (values.length === 1 && String(values[0]).toLowerCase() === 'default title') return;
          optionsHtml +=
            '<fieldset class="qv__option">' +
              '<legend class="qv__option-legend">' + escapeHtml(label) + '</legend>' +
              '<div class="qv__values">' +
                values.map(function (val) {
                  var cls = 'qv__value';
                  if (selection[index] === val) cls += ' is-active';
                  if (!valueAvailable(index, val)) cls += ' is-unavailable';
                  return '<button type="button" class="' + cls + '" data-qv-option="' + index + '" data-qv-value="' + escapeHtml(val) + '">' + escapeHtml(val) + '</button>';
                }).join('') +
              '</div>' +
            '</fieldset>';
        });

        body.innerHTML =
          '<div class="qv__grid">' +
            '<div class="qv__media">' +
              (image ? '<img src="' + image + '" width="600" height="800" alt="' + escapeHtml(product.title) + '" decoding="async">' : '') +
            '</div>' +
            '<div class="qv__info">' +
              (product.vendor ? '<p class="qv__vendor">' + escapeHtml(product.vendor) + '</p>' : '') +
              '<h2 class="qv__title"><a href="' + url + '">' + escapeHtml(product.title) + '</a></h2>' +
              '<p class="qv__prices">' +
                '<span class="qv__price' + (onSale ? ' is-sale' : '') + '">' + theme.formatMoney(price) + '</span>' +
                (onSale ? '<s class="qv__compare">' + theme.formatMoney(compare) + '</s>' : '') +
              '</p>' +
              '<span class="qv__stock' + (available ? '' : ' is-soldout') + '">' + (available ? 'Còn hàng' : 'Hết hàng') + '</span>' +
              optionsHtml +
              '<div class="qv__actions">' +
                '<div class="qv__qty">' +
                  '<button type="button" data-qv-minus aria-label="Giảm số lượng">&minus;</button>' +
                  '<input type="number" min="1" value="1" inputmode="numeric" data-qv-qty aria-label="Số lượng">' +
                  '<button type="button" data-qv-plus aria-label="Tăng số lượng">+</button>' +
                '</div>' +
                '<button type="button" class="btn btn--primary qv__add" data-qv-add' + (available && variant ? '' : ' disabled') + '>' +
                  (available && variant ? 'Thêm vào giỏ' : 'Hết hàng') +
                '</button>' +
              '</div>' +
              '<a class="qv__full" href="' + url + '">Xem chi tiết sản phẩm</a>' +
            '</div>' +
          '</div>';
      }

      function open(handle, trigger) {
        lastFocus = trigger || document.activeElement;
        modal.hidden = false;
        document.body.style.overflow = 'hidden';
        body.innerHTML = '<p class="qv__loading">Đang tải…</p>';

        fetch('/products/' + encodeURIComponent(handle) + '.js')
          .then(function (res) {
            if (!res.ok) throw new Error(res.statusText);
            return res.json();
          })
          .then(function (data) {
            product = data;
            var first = product.variants.filter(function (v) { return v.available; })[0] || product.variants[0];
            selection = (product.options || []).map(function (_, i) {
              return first ? (first.options ? first.options[i] : first['option' + (i + 1)]) : null;
            });
            render();
            var focusable = panel.querySelector('button:not([disabled]), a[href]');
            if (focusable) focusable.focus();
          })
          .catch(function () {
            body.innerHTML = '<p class="qv__loading">Không tải được sản phẩm này. <a href="/products/' + encodeURIComponent(handle) + '">Xem trang sản phẩm</a>.</p>';
          });
      }

      function close() {
        modal.hidden = true;
        document.body.style.overflow = '';
        product = null;
        if (lastFocus && lastFocus.focus) lastFocus.focus();
      }

      document.addEventListener('click', function (event) {
        var trigger = event.target.closest('[data-quick-view]');
        if (trigger) {
          event.preventDefault();
          open(trigger.getAttribute('data-quick-view'), trigger);
          return;
        }
        if (event.target.closest('[data-qv-close]')) { close(); return; }
        if (modal.hidden) return;

        var optionBtn = event.target.closest('[data-qv-option]');
        if (optionBtn) {
          selection[parseInt(optionBtn.getAttribute('data-qv-option'), 10)] = optionBtn.getAttribute('data-qv-value');
          render();
          return;
        }

        var qtyInput = body.querySelector('[data-qv-qty]');
        if (event.target.closest('[data-qv-minus]') && qtyInput) {
          qtyInput.value = Math.max(1, (parseInt(qtyInput.value, 10) || 1) - 1);
          return;
        }
        if (event.target.closest('[data-qv-plus]') && qtyInput) {
          qtyInput.value = (parseInt(qtyInput.value, 10) || 1) + 1;
          return;
        }

        var addBtn = event.target.closest('[data-qv-add]');
        if (addBtn && !addBtn.disabled) {
          var variant = currentVariant();
          if (!variant) return;
          addBtn.disabled = true;
          addBtn.classList.add('is-loading');
          theme.cart
            .add(variant.id, parseInt(qtyInput && qtyInput.value, 10) || 1)
            .then(function () {
              close();
              document.dispatchEvent(new CustomEvent('cart:open'));
            })
            .catch(function (err) {
              window.alert((err && (err.description || err.message)) || 'Không thể thêm vào giỏ hàng.');
            })
            .then(function () {
              addBtn.disabled = false;
              addBtn.classList.remove('is-loading');
            });
        }
      });

      document.addEventListener('keydown', function (event) {
        if (modal.hidden) return;
        if (event.key === 'Escape') { close(); return; }
        if (event.key !== 'Tab') return;
        var items = panel.querySelectorAll('button:not([disabled]), a[href], input');
        if (!items.length) return;
        var first = items[0];
        var last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
  })();
`;

/**
 * snippets/quick-view.liquid — quick view modal, rendered once by the store
 * layout. Any [data-quick-view="<handle>"] opens it; the inline script fetches
 * /products/<handle>.js and renders a compact buy box into [data-qv-body].
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export default async function QuickView(_props: {}) {
  return (
    <>
      <div className="qv" data-quick-view-modal="" hidden>
        <div className="qv__overlay" data-qv-close=""></div>
        <div className="qv__panel" role="dialog" aria-modal="true" aria-label="Xem nhanh">
          <button type="button" className="tap-target qv__close" data-qv-close="" aria-label="Đóng xem nhanh">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
              <path d="M6 18 18 6M6 6l12 12" />
            </svg>
          </button>
          {/* Rewritten by the script: opaque to React so an early open cannot fail hydration. */}
          <div className="qv__body" data-qv-body="" dangerouslySetInnerHTML={{ __html: '<p class="qv__loading">Đang tải…</p>' }} />
        </div>
      </div>
      <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
    </>
  );
}
