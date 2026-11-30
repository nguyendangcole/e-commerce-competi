import { Fragment } from 'react';
import type { Product, Variant } from '@/lib/types';
import { getSettings, getShop } from '@/lib/data/queries';
import { imgUrl, isBlank, json, money, newlineToBr } from '@/lib/liquid';
import { swatchColor } from '@/lib/swatch-color';
import { sizeGuideKind } from '@/lib/size-guide';
import ProductGallery, { ProductLightbox } from './product/ProductGallery';
import SizeGuide from './product/SizeGuide';
import BackInStock from './product/BackInStock';
import { FrequentlyBoughtTogether, RelatedProducts } from './product/ProductRecommendations';
import ShareButtons from './ShareButtons';
import RecentlyViewed from './RecentlyViewed';

/** `product.selected_or_first_available_variant` for ?variant=<id>. */
export function selectedOrFirstAvailableVariant(product: Product, variantParam?: string | null): Variant {
  const selected = variantParam ? product.variants.find((v) => String(v.id) === variantParam) : undefined;
  return selected ?? product.variants.find((v) => v.available) ?? product.variants[0];
}

const optionValue = (v: Variant, index: number) => (index === 1 ? v.option1 : index === 2 ? v.option2 : v.option3) ?? '';

/**
 * snippets/main-product.liquid — product detail page: gallery + lightbox,
 * variant picker, scarcity, Ajax add to cart / buy now, back-in-stock form,
 * accordions, FBT, related rail, size guide modal and mobile sticky bar. The
 * inline script below drives all of it; it reads the variant JSON (prices in
 * subunits) and finds everything through data-* attributes.
 */
export default async function MainProduct({ product, variant }: { product: Product; variant: Variant }) {
  const [settings, shop] = await Promise.all([getSettings(), getShop()]);
  const current = variant;

  const hasOnlyDefault = product.variants.length === 1 && current.title.includes('Default');
  const onSale = current.compare_at_price > current.price;
  // Unset outside a sale, so the hidden badge reads "Giảm %" as in the Liquid.
  const savePct = onSale ? String(Math.round(((current.compare_at_price - current.price) * 100) / current.compare_at_price)) : '';

  const zoom = settings.pdp_zoom_enable !== false;
  const sizeGuide = settings.pdp_size_guide_enable !== false;
  // The assistant's size finder lives in the chat, so it needs the chat (components/ContactBubble).
  const sizeFinder = settings.cb_enable !== false;

  const scarMax = Number(isBlank(settings.pdp_scarcity_threshold) ? '5' : settings.pdp_scarcity_threshold) || 0;
  const scarQty = current.inventory_quantity || 0;
  const scarShow = current.available && !isBlank(current.inventory_management) && scarQty > 0 && scarQty <= scarMax;

  const shareImageRaw = product.featured_image ? imgUrl(product.featured_image, '1024x1024') : '';
  // Haravan's img_url was protocol-relative, hence the theme's "https:" prefix.
  const shareImage = shareImageRaw.startsWith('//') ? `https:${shareImageRaw}` : shareImageRaw;

  const variantJson = product.variants.map((v) => ({
    id: v.id,
    available: v.available,
    price: v.price || 0,
    compare_at_price: v.compare_at_price || 0,
    sku: v.sku ?? '',
    inventory_quantity: v.inventory_quantity || 0,
    inventory_management: v.inventory_management ?? null,
    options: [v.option1 ?? null, v.option2 ?? null, v.option3 ?? null],
    image: v.image ? imgUrl(v.image, 'grande') : null,
  }));

  const accordions: [string, unknown][] = [
    ['Chất liệu & form dáng', settings.pdp_material_text],
    ['Bảo quản', settings.pdp_care_text],
    ['Giao hàng & đổi trả', settings.pdp_shipping_text],
  ];

  return (
    <>
      <section className="pdp page-container" data-product="">
        <div className="pdp__layout">
          <ProductGallery product={product} zoom={zoom} />

          <div className="pdp__info">
            {settings.pdp_show_vendor !== false && !isBlank(product.vendor) ? <p className="pdp__vendor">{product.vendor}</p> : null}
            <h1 className="pdp__title">{product.title}</h1>

            <div className="pdp__meta">
              {settings.pdp_show_sku !== false ? (
                <span className="pdp__sku">
                  Mã sản phẩm: <span data-sku="">{current.sku || '—'}</span>
                </span>
              ) : null}
              <span className={`pdp__stock${current.available ? '' : ' is-soldout'}`} data-availability="">
                {current.available ? 'Còn hàng' : 'Hết hàng'}
              </span>
            </div>

            <div className="pdp__prices">
              <span className={`pdp__price${onSale ? ' price--sale' : ''}`} data-price="">
                {money(current.price)}
              </span>
              <s className="pdp__compare" data-compare="" hidden={!onSale}>
                {money(current.compare_at_price)}
              </s>
              <span className="badge badge--sale" data-save="" hidden={!onSale}>
                {`Giảm ${savePct}%`}
              </span>
            </div>

            {settings.pdp_scarcity_enable !== false ? (
              <p className="pdp__scarcity" data-scarcity="" data-scarcity-max={scarMax} hidden={!scarShow}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M13.5 1.5s.75 2.25.75 4.5c0 2.16-1.35 3.75-3.53 3.75-2.19 0-3.72-1.59-3.72-3.75l.03-.36C4.9 8.16 3.75 10.84 3.75 13.5A8.25 8.25 0 0 0 12 21.75a8.25 8.25 0 0 0 8.25-8.25c0-6.51-6.75-12-6.75-12Z" />
                </svg>
                {' '}Chỉ còn <strong data-scarcity-count="">{scarQty}</strong> sản phẩm — đặt ngay kẻo hết!
              </p>
            ) : null}

            <form action="/cart/add" method="post" className="pdp__form" data-product-form="">
              <input type="hidden" name="id" value={current.id} data-variant-id="" />

              {!hasOnlyDefault
                ? product.options.map((option, i) => {
                    const index = i + 1;
                    const down = option.toLowerCase();
                    const isColor = down.includes('color') || down.includes('colour') || down.includes('màu');
                    const isSize = down.includes('size') || down.includes('kích');
                    const currentVal = optionValue(current, index);
                    const seen = new Set<string>();
                    const values = product.variants.filter((v) => {
                      const val = optionValue(v, index);
                      if (seen.has(val)) return false;
                      seen.add(val);
                      return true;
                    });
                    return (
                      <fieldset key={index} className="pdp__option" data-option-index={index}>
                        <legend className="pdp__option-legend">
                          <span>
                            {`${option}: `}
                            <strong data-selected-value="">{currentVal}</strong>
                          </span>
                          {isSize && (sizeGuide || sizeFinder) ? (
                            <span className="pdp__size-links">
                              {/* Opens the assistant's size finder for this product (public/assistant-tools.js). */}
                              {sizeFinder ? (
                                <button type="button" className="pdp__size-guide-btn" data-assistant-tool="size" data-product={product.handle} data-ctx-kind={sizeGuideKind(product)}>
                                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true">
                                    <path d="M12 3.5 13.9 9l5.6 2-5.6 2L12 18.5 10.1 13l-5.6-2 5.6-2L12 3.5Z" />
                                  </svg>
                                  {' '}Tính size
                                </button>
                              ) : null}
                              {sizeGuide ? (
                                <button type="button" className="pdp__size-guide-btn" data-size-guide-open="">
                                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
                                    <rect x="2.5" y="8.5" width="19" height="7" rx="1.5" />
                                    <path d="M6.5 8.5v3M10.25 8.5v2M14 8.5v3M17.75 8.5v2" />
                                  </svg>
                                  {' '}Bảng size
                                </button>
                              ) : null}
                            </span>
                          ) : null}
                        </legend>

                        <div className={`pdp__option-values${isColor ? ' pdp__option-values--color' : ''}`}>
                          {values.map((v) => {
                            const val = optionValue(v, index);
                            const id = `Opt-${index}-${v.id}`;
                            return (
                              <Fragment key={id}>
                                <input
                                  type="radio"
                                  className="pdp__option-input"
                                  name={`option-${index}`}
                                  id={id}
                                  value={val}
                                  aria-label={isColor ? `${option}: ${val}` : undefined}
                                  defaultChecked={val === currentVal}
                                />
                                {isColor ? (
                                  <label className="pdp__swatch" htmlFor={id} title={val}>
                                    <span style={{ backgroundColor: swatchColor(val) }}></span>
                                  </label>
                                ) : (
                                  <label className="pdp__pill" htmlFor={id}>
                                    {val}
                                  </label>
                                )}
                              </Fragment>
                            );
                          })}
                        </div>
                      </fieldset>
                    );
                  })
                : null}

              <div className="pdp__buy-row">
                <div className="qty qty--lg">
                  <button type="button" className="qty__btn" data-qty-minus="" aria-label="Giảm số lượng">
                    −
                  </button>
                  <input className="qty__input" type="number" name="quantity" defaultValue="1" min="1" inputMode="numeric" data-qty-input="" aria-label="Số lượng" />
                  <button type="button" className="qty__btn" data-qty-plus="" aria-label="Tăng số lượng">
                    +
                  </button>
                </div>
                <button type="submit" className="btn btn--secondary pdp__atc" data-atc="" disabled={!current.available}>
                  {current.available ? 'Thêm vào giỏ' : 'Hết hàng'}
                </button>
                <button type="button" className="pdp__wishlist" data-wishlist-toggle={product.handle} aria-label={`Thêm ${product.title} vào danh sách yêu thích`} aria-pressed="false">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12z" />
                  </svg>
                </button>
              </div>
              <button type="button" className="btn btn--accent btn--full pdp__buy-now" data-buy-now="" disabled={!current.available}>
                Mua ngay
              </button>
            </form>

            {settings.pdp_bis_enable !== false ? <BackInStock product={product} variant={current} /> : null}

            {settings.pdp_share_enable !== false ? <ShareButtons url={`${shop.url}${product.url}`} title={product.title} image={shareImage} /> : null}

            <div className="pdp__accordions">
              {!isBlank(product.description) ? (
                <details className="pdp__acc" open>
                  <summary>Mô tả</summary>
                  <div className="rte" dangerouslySetInnerHTML={{ __html: product.description }} />
                </details>
              ) : null}
              {accordions.map(([title, text]) =>
                !isBlank(text) ? (
                  <details key={title} className="pdp__acc">
                    <summary>{title}</summary>
                    <div className="rte" dangerouslySetInnerHTML={{ __html: newlineToBr(String(text)) }} />
                  </details>
                ) : null
              )}
            </div>
          </div>
        </div>

        {settings.pdp_fbt_enable ? <FrequentlyBoughtTogether product={product} variant={current} settings={settings} /> : null}
        {settings.pdp_related_enable !== false ? <RelatedProducts product={product} settings={settings} /> : null}

        <RecentlyViewed product={product} />
      </section>

      {sizeGuide ? <SizeGuide product={product} settings={settings} /> : null}
      {zoom ? <ProductLightbox product={product} /> : null}

      {settings.pdp_sticky_atc_enable !== false ? (
        <div className="pdp-sticky" data-sticky-atc="" hidden>
          <div className="pdp-sticky__info">
            <span className="pdp-sticky__title">{product.title}</span>
            <span className="pdp-sticky__price" data-sticky-price="">
              {money(current.price)}
            </span>
          </div>
          <button type="button" className="btn btn--accent pdp-sticky__btn" data-sticky-add="" disabled={!current.available}>
            Thêm vào giỏ
          </button>
        </div>
      ) : null}

      <script type="application/json" data-variant-json="" dangerouslySetInnerHTML={{ __html: json(variantJson) }} />
      <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />

      {settings.pdp_fb_comments ? (
        <section className="page-container section-pad pdp__fb-comments">
          <h2 className="section-title pdp__section-title">Bình luận</h2>
          <div id="fb-root"></div>
          <script
            async
            defer
            crossOrigin="anonymous"
            src={`https://connect.facebook.net/en_US/sdk.js#xfbml=1&version=v19.0${!isBlank(settings.fb_app_id) ? `&appId=${settings.fb_app_id}` : ''}`}
          />
          <div className="fb-comments" data-href={`${shop.url}${product.url}`} data-width="100%" data-numposts={settings.pdp_fb_comments_count || '5'} data-lazy="true"></div>
        </section>
      ) : null}
    </>
  );
}

const SCRIPT = `
  (function () {
    'use strict';
    var root = document.querySelector('[data-product]');
    if (!root || root.dataset.initialized) return;
    root.dataset.initialized = 'true';

    var variants = [];
    try {
      variants = JSON.parse(document.querySelector('[data-variant-json]').textContent);
    } catch (err) { /* no variants — leave the native form fallback */ }

    var form = root.querySelector('[data-product-form]');
    var variantInput = root.querySelector('[data-variant-id]');
    var qtyInput = root.querySelector('[data-qty-input]');
    var priceEl = root.querySelector('[data-price]');
    var compareEl = root.querySelector('[data-compare]');
    var saveEl = root.querySelector('[data-save]');
    var skuEl = root.querySelector('[data-sku]');
    var availEl = root.querySelector('[data-availability]');
    var atcBtn = root.querySelector('[data-atc]');
    var buyNowBtn = root.querySelector('[data-buy-now]');
    var stickyBar = document.querySelector('[data-sticky-atc]');
    var stickyPrice = document.querySelector('[data-sticky-price]');
    var stickyAdd = document.querySelector('[data-sticky-add]');
    var scarcityEl = root.querySelector('[data-scarcity]');
    var scarcityCount = root.querySelector('[data-scarcity-count]');
    var scarcityMax = scarcityEl ? parseInt(scarcityEl.getAttribute('data-scarcity-max'), 10) || 5 : 5;
    var bisEl = root.querySelector('[data-bis]');
    var bisBody = root.querySelector('[data-bis-body]');
    var bisBase = bisBody ? bisBody.value : '';

    /* ---- Gallery ---- */
    var track = root.querySelector('[data-gallery-track]');
    var slides = root.querySelectorAll('[data-slide]');
    var thumbs = root.querySelectorAll('[data-thumb]');
    var counter = root.querySelector('[data-gallery-current]');
    var desktop = window.matchMedia('(min-width: 1024px)');

    function goTo(index) {
      index = Math.max(0, Math.min(index, slides.length - 1));
      if (desktop.matches) {
        slides.forEach(function (slide, i) { slide.classList.toggle('is-active', i === index); });
      } else if (track) {
        track.scrollTo({ left: track.clientWidth * index, behavior: 'smooth' });
      }
      thumbs.forEach(function (thumb, i) { thumb.classList.toggle('is-active', i === index); });
      if (counter) counter.textContent = index + 1;
    }
    thumbs.forEach(function (thumb) {
      thumb.addEventListener('click', function () {
        goTo(parseInt(thumb.getAttribute('data-thumb'), 10));
      });
    });
    if (track) {
      var galleryTicking = false;
      track.addEventListener('scroll', function () {
        if (desktop.matches || galleryTicking) return;
        galleryTicking = true;
        window.requestAnimationFrame(function () {
          var i = Math.round(track.scrollLeft / track.clientWidth);
          if (counter) counter.textContent = i + 1;
          thumbs.forEach(function (thumb, t) { thumb.classList.toggle('is-active', t === i); });
          galleryTicking = false;
        });
      }, { passive: true });
    }
    function goToImage(url) {
      if (!url) return;
      for (var i = 0; i < slides.length; i++) {
        if (slides[i].getAttribute('data-image-url') === url) { goTo(i); return; }
      }
    }

    /* ---- Lightbox / zoom ---- */
    var lightbox = document.querySelector('[data-lightbox]');
    if (lightbox && slides.length) {
      var lbImg = lightbox.querySelector('[data-lightbox-img]');
      var lbCounter = lightbox.querySelector('[data-lightbox-current]');
      var lbStage = lightbox.querySelector('[data-lightbox-stage]');
      var lbIndex = 0;
      var lbOpener = null;

      function lbShow(index) {
        lbIndex = (index + slides.length) % slides.length;
        var slide = slides[lbIndex];
        // The 2048 file can weigh megabytes, so it only loads once zoomed in.
        lbStage.classList.remove('is-zoomed');
        lbImg.src = slide.getAttribute('data-zoom-url') || slide.getAttribute('data-image-url');
        if (lbCounter) lbCounter.textContent = lbIndex + 1;
      }
      function lbOpen(index) {
        lbOpener = document.activeElement;
        lbShow(index);
        lightbox.hidden = false;
        document.documentElement.classList.add('no-scroll');
        var close = lightbox.querySelector('[data-lightbox-close]');
        if (close) close.focus();
      }
      function lbClose() {
        lightbox.hidden = true;
        lbStage.classList.remove('is-zoomed');
        document.documentElement.classList.remove('no-scroll');
        if (lbOpener && lbOpener.focus) lbOpener.focus();
      }

      function currentSlideIndex() {
        if (desktop.matches) {
          for (var i = 0; i < slides.length; i++) {
            if (slides[i].classList.contains('is-active')) return i;
          }
          return 0;
        }
        return track ? Math.round(track.scrollLeft / track.clientWidth) : 0;
      }

      root.querySelectorAll('[data-lightbox-open]').forEach(function (btn) {
        btn.addEventListener('click', function () { lbOpen(currentSlideIndex()); });
      });
      slides.forEach(function (slide, i) {
        var image = slide.querySelector('img');
        if (image) image.addEventListener('click', function () { lbOpen(i); });
      });
      lightbox.querySelectorAll('[data-lightbox-close]').forEach(function (el) {
        el.addEventListener('click', lbClose);
      });
      var lbPrev = lightbox.querySelector('[data-lightbox-prev]');
      var lbNext = lightbox.querySelector('[data-lightbox-next]');
      if (lbPrev) lbPrev.addEventListener('click', function () { lbShow(lbIndex - 1); });
      if (lbNext) lbNext.addEventListener('click', function () { lbShow(lbIndex + 1); });

      /* Click to magnify: swap in the full-resolution file and pan from the
         point that was clicked. Clicking again returns to fit. */
      lbStage.addEventListener('click', function (event) {
        if (event.target !== lbImg) return;
        var zoomed = lbStage.classList.toggle('is-zoomed');
        if (!zoomed) {
          lbImg.style.transformOrigin = '';
          return;
        }
        var hi = slides[lbIndex].getAttribute('data-zoom-hi');
        if (hi) lbImg.src = hi;
        var box = lbImg.getBoundingClientRect();
        var x = ((event.clientX - box.left) / box.width) * 100;
        var y = ((event.clientY - box.top) / box.height) * 100;
        lbImg.style.transformOrigin = x + '% ' + y + '%';
      });

      document.addEventListener('keydown', function (event) {
        if (lightbox.hidden) return;
        if (event.key === 'Escape') lbClose();
        else if (event.key === 'ArrowLeft') lbShow(lbIndex - 1);
        else if (event.key === 'ArrowRight') lbShow(lbIndex + 1);
        else if (event.key === 'Tab') {
          // Keep focus inside the dialog while it is open.
          var focusable = lightbox.querySelectorAll('button');
          if (!focusable.length) return;
          var first = focusable[0];
          var last = focusable[focusable.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        }
      });
    }

    /* ---- Variant matching ---- */
    function selectedOptions() {
      var values = [];
      root.querySelectorAll('[data-option-index]').forEach(function (fieldset) {
        var checked = fieldset.querySelector('input:checked');
        values[parseInt(fieldset.getAttribute('data-option-index'), 10) - 1] = checked ? checked.value : null;
      });
      return values;
    }
    function findVariant() {
      var selected = selectedOptions();
      if (!selected.length) return variants[0] || null;
      for (var i = 0; i < variants.length; i++) {
        var match = true;
        for (var o = 0; o < selected.length; o++) {
          if (selected[o] !== null && variants[i].options[o] !== selected[o]) { match = false; break; }
        }
        if (match) return variants[i];
      }
      return null;
    }
    /* Grey out option values that lead to no purchasable variant given the
       other current selections, so a shopper sees "sold out" before the
       click - the same treatment the quick-view modal already has. */
    function optionValueAvailable(optIndex, value) {
      var selected = selectedOptions();
      for (var i = 0; i < variants.length; i++) {
        var v = variants[i];
        if (!v.available || v.options[optIndex - 1] !== value) continue;
        var ok = true;
        for (var o = 0; o < selected.length; o++) {
          if (o === optIndex - 1 || selected[o] === null) continue;
          if (v.options[o] !== selected[o]) { ok = false; break; }
        }
        if (ok) return true;
      }
      return false;
    }
    function updateOptionStates() {
      if (!variants.length) return;
      root.querySelectorAll('[data-option-index]').forEach(function (fieldset) {
        var idx = parseInt(fieldset.getAttribute('data-option-index'), 10);
        fieldset.querySelectorAll('.pdp__option-input').forEach(function (input) {
          var label = fieldset.querySelector('label[for="' + input.id + '"]');
          if (label) label.classList.toggle('is-unavailable', !optionValueAvailable(idx, input.value));
        });
      });
    }
    function updateUI(variant) {
      var available = !!(variant && variant.available);
      if (variantInput && variant) variantInput.value = variant.id;
      if (priceEl && variant) priceEl.textContent = theme.formatMoney(variant.price);
      if (stickyPrice && variant) stickyPrice.textContent = theme.formatMoney(variant.price);
      var onSale = variant && variant.compare_at_price > variant.price;
      if (compareEl) {
        compareEl.hidden = !onSale;
        if (onSale) compareEl.textContent = theme.formatMoney(variant.compare_at_price);
      }
      if (priceEl) priceEl.classList.toggle('price--sale', !!onSale);
      if (saveEl) {
        saveEl.hidden = !onSale;
        if (onSale) {
          saveEl.textContent = 'Giảm ' + Math.round(((variant.compare_at_price - variant.price) / variant.compare_at_price) * 100) + '%';
        }
      }
      if (skuEl) skuEl.textContent = (variant && typeof variant.sku === 'string' && variant.sku) || '—';
      if (availEl) {
        availEl.textContent = variant ? (available ? 'Còn hàng' : 'Hết hàng') : 'Không có sẵn';
        availEl.classList.toggle('is-soldout', !available);
      }
      [atcBtn, buyNowBtn, stickyAdd].forEach(function (btn) {
        if (btn) btn.disabled = !available;
      });
      if (atcBtn) atcBtn.textContent = variant ? (available ? 'Thêm vào giỏ' : 'Hết hàng') : 'Không có sẵn';
      if (variant && variant.image) goToImage(variant.image);
      if (variant && window.history.replaceState) {
        var url = new URL(window.location.href);
        url.searchParams.set('variant', variant.id);
        window.history.replaceState({}, '', url.toString());
      }
      root.querySelectorAll('[data-option-index]').forEach(function (fieldset) {
        var checked = fieldset.querySelector('input:checked');
        var label = fieldset.querySelector('[data-selected-value]');
        if (checked && label) label.textContent = checked.value;
      });
      if (scarcityEl) {
        var stock = variant ? variant.inventory_quantity : 0;
        var lowStock = !!(variant && variant.available && variant.inventory_management && stock > 0 && stock <= scarcityMax);
        scarcityEl.hidden = !lowStock;
        if (lowStock && scarcityCount) scarcityCount.textContent = stock;
      }
      /* Stock is the only thing that opens this block. Anything else and an
         in-stock product ends up announcing that it is sold out. */
      if (bisEl) bisEl.hidden = !variant || variant.available;
      if (bisBody && variant) {
        var bisOpts = (variant.options || []).filter(Boolean).join(' / ');
        bisBody.value = bisOpts && bisOpts !== 'Default Title' ? bisBase + ' — ' + bisOpts : bisBase;
      }
    }
    root.querySelectorAll('.pdp__option-input').forEach(function (input) {
      input.addEventListener('change', function () {
        updateUI(findVariant());
        updateOptionStates();
      });
    });
    updateOptionStates();

    /* ---- Quantity ---- */
    function stepQty(delta) {
      if (!qtyInput) return;
      qtyInput.value = Math.max(1, (parseInt(qtyInput.value, 10) || 1) + delta);
    }
    root.querySelectorAll('[data-qty-minus]').forEach(function (btn) {
      btn.addEventListener('click', function () { stepQty(-1); });
    });
    root.querySelectorAll('[data-qty-plus]').forEach(function (btn) {
      btn.addEventListener('click', function () { stepQty(1); });
    });

    /* ---- Add to cart / Buy now ---- */
    function currentQty() { return Math.max(1, parseInt(qtyInput && qtyInput.value, 10) || 1); }
    function addToCart(button) {
      var id = variantInput ? variantInput.value : null;
      if (!id) return Promise.reject();
      if (button) { button.disabled = true; button.classList.add('is-loading'); }
      return theme.cart.add(id, currentQty()).then(function (cart) {
        if (button) { button.disabled = false; button.classList.remove('is-loading'); }
        return cart;
      }, function (err) {
        if (button) { button.disabled = false; button.classList.remove('is-loading'); }
        window.alert((err && (err.description || err.message)) || 'Không thể thêm sản phẩm này vào giỏ hàng.');
        return Promise.reject(err);
      });
    }
    if (form) {
      form.addEventListener('submit', function (event) {
        if (!window.theme || !theme.cart) return; // native fallback
        event.preventDefault();
        addToCart(atcBtn).then(function () {
          document.dispatchEvent(new CustomEvent('cart:open'));
        }).catch(function () {});
      });
    }
    if (buyNowBtn) {
      buyNowBtn.addEventListener('click', function () {
        addToCart(buyNowBtn).then(function () {
          window.location.href = '/checkout';
        }).catch(function () {});
      });
    }
    if (stickyAdd) {
      stickyAdd.addEventListener('click', function () {
        addToCart(stickyAdd).then(function () {
          document.dispatchEvent(new CustomEvent('cart:open'));
        }).catch(function () {});
      });
    }

    /* ---- Sticky bar visibility ---- */
    if (stickyBar && form && 'IntersectionObserver' in window) {
      var observer = new IntersectionObserver(function (entries) {
        var entry = entries[0];
        stickyBar.hidden = entry.isIntersecting || entry.boundingClientRect.top > 0;
      }, { threshold: 0 });
      observer.observe(form);
    }

    /* ---- Size guide modal ---- */
    var modal = document.querySelector('[data-size-guide]');
    if (modal) {
      var sgOpener = null;
      function sgOpen() {
        sgOpener = document.activeElement;
        modal.hidden = false;
        document.documentElement.classList.add('no-scroll');
        var sgClose = modal.querySelector('button[data-size-guide-close]');
        if (sgClose) sgClose.focus();
      }
      function sgShut() {
        modal.hidden = true;
        document.documentElement.classList.remove('no-scroll');
        if (sgOpener && sgOpener.focus) sgOpener.focus();
      }
      root.querySelectorAll('[data-size-guide-open]').forEach(function (btn) {
        btn.addEventListener('click', sgOpen);
      });
      modal.querySelectorAll('[data-size-guide-close]').forEach(function (el) {
        el.addEventListener('click', sgShut);
      });
      document.addEventListener('keydown', function (event) {
        if (modal.hidden) return;
        if (event.key === 'Escape') { sgShut(); return; }
        if (event.key !== 'Tab') return;
        var focusable = modal.querySelectorAll('button, a[href]');
        if (!focusable.length) return;
        var first = focusable[0];
        var last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      });
    }

    /* ---- Frequently bought together ---- */
    var fbt = root.querySelector('[data-fbt]');
    if (fbt) {
      var fbtTotal = fbt.querySelector('[data-fbt-total]');
      var basePriceAttr = function () {
        var v = findVariant() || variants[0];
        return v ? v.price : 0;
      };
      function updateFbtTotal() {
        // theme.js is deferred, so this can fire before formatMoney exists;
        // the DOMContentLoaded call below then does the real work.
        if (!window.theme || typeof theme.formatMoney !== 'function') return;
        var total = basePriceAttr();
        fbt.querySelectorAll('[data-fbt-item]:checked').forEach(function (box) {
          total += parseInt(box.getAttribute('data-price'), 10) || 0;
        });
        if (fbtTotal) fbtTotal.textContent = theme.formatMoney(total);
      }
      fbt.querySelectorAll('[data-fbt-item]').forEach(function (box) {
        box.addEventListener('change', updateFbtTotal);
      });
      document.addEventListener('DOMContentLoaded', updateFbtTotal);
      window.setTimeout(updateFbtTotal, 0);

      var fbtAdd = fbt.querySelector('[data-fbt-add]');
      if (fbtAdd) {
        fbtAdd.addEventListener('click', function () {
          fbtAdd.disabled = true;
          fbtAdd.classList.add('is-loading');
          var chain = theme.cart.add(variantInput.value, 1);
          fbt.querySelectorAll('[data-fbt-item]:checked').forEach(function (box) {
            chain = chain.then(function () {
              return theme.cart.add(box.getAttribute('data-variant'), 1);
            });
          });
          chain.then(function () {
            document.dispatchEvent(new CustomEvent('cart:open'));
          }).catch(function (err) {
            window.alert((err && (err.description || err.message)) || 'Không thể thêm sản phẩm này vào giỏ hàng.');
          }).then(function () {
            fbtAdd.disabled = false;
            fbtAdd.classList.remove('is-loading');
          });
        });
      }
    }
  })();
`;
