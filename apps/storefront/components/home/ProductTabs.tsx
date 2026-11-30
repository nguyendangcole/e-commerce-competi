import { getCollection, getCollectionProducts, getSettings } from '@/lib/data/queries';
import { isBlank } from '@/lib/liquid';
import ProductCard from '../ProductCard';

const SCRIPT = `
  (function () {
    'use strict';
    document.querySelectorAll('[data-product-tabs]').forEach(function (root) {
      if (root.dataset.initialized) return;
      root.dataset.initialized = 'true';

      /* Tabs */
      var buttons = root.querySelectorAll('[data-tab-btn]');
      var panels = root.querySelectorAll('[data-tab-panel]');
      buttons.forEach(function (btn) {
        btn.addEventListener('click', function () {
          var id = btn.getAttribute('data-tab-btn');
          buttons.forEach(function (other) {
            var active = other === btn;
            other.classList.toggle('is-active', active);
            other.setAttribute('aria-selected', String(active));
          });
          panels.forEach(function (panel) {
            panel.hidden = panel.getAttribute('data-tab-panel') !== id;
          });
          /* A rail inside a hidden panel measured as zero-width; now it can. */
          document.dispatchEvent(new CustomEvent('rail:refresh'));
        });
      });

      /* Countdown */
      var countdown = root.querySelector('[data-countdown]');
      if (!countdown) return;
      var endRaw = String(countdown.getAttribute('data-end')).trim().replace(' ', 'T');
      /* A bare date means "through the end of that day" for the shopper, not
         UTC midnight - which would stop the clock at 07:00 in Viet Nam. */
      if (/^\\d{4}-\\d{2}-\\d{2}$/.test(endRaw)) endRaw += 'T23:59:59';
      var end = new Date(endRaw);
      if (isNaN(end.getTime())) { countdown.hidden = true; return; }
      var fields = {
        d: countdown.querySelector('[data-cd-days]'),
        h: countdown.querySelector('[data-cd-hours]'),
        m: countdown.querySelector('[data-cd-mins]'),
        s: countdown.querySelector('[data-cd-secs]')
      };
      function pad(n) { return n < 10 ? '0' + n : String(n); }
      function tick() {
        var diff = end.getTime() - Date.now();
        if (diff <= 0) {
          countdown.hidden = true;
          window.clearInterval(timer);
          return;
        }
        var secs = Math.floor(diff / 1000);
        fields.d.textContent = pad(Math.floor(secs / 86400));
        fields.h.textContent = pad(Math.floor((secs % 86400) / 3600));
        fields.m.textContent = pad(Math.floor((secs % 3600) / 60));
        fields.s.textContent = pad(secs % 60);
      }
      var timer = window.setInterval(tick, 1000);
      tick();
    });
  })();
`;

/**
 * snippets/product-tabs.liquid — three collection tabs plus an optional
 * flash-sale countdown, as a grid or a [data-rail]. A tab shows only with a
 * label and a non-empty collection; with no tab left the section hides.
 */
export default async function ProductTabs() {
  const settings = await getSettings();
  const limit = Number(settings.ptabs_products_limit) || 0;
  const rail = settings.ptabs_layout === 'rail';

  const tabs = await Promise.all(
    [1, 2, 3].map(async (i) => {
      const key: string | null = settings[`ptabs_tab${i}_collection`]?.handle || settings[`ptabs_tab${i}_collection`] || null;
      const label: string | null = settings[`ptabs_tab${i}_label`];
      const collection = await getCollection(key);
      const products = collection ? await getCollectionProducts(collection.handle) : [];
      return { i, label, collection, products, ok: !isBlank(label) && products.length > 0 };
    })
  );
  const first = tabs.find((t) => t.ok)?.i ?? 0;
  if (first === 0) return null;

  return (
    <>
      <section className="section-pad" data-product-tabs="">
        <div className="page-container">
          <div className="section-head ptabs__head" data-reveal="">
            <div>
              {!isBlank(settings.ptabs_eyebrow) ? <p className="section-eyebrow">{settings.ptabs_eyebrow}</p> : null}
              {!isBlank(settings.ptabs_title) ? <h2 className="section-title">{settings.ptabs_title}</h2> : null}
              {settings.ptabs_countdown_enable && !isBlank(settings.ptabs_countdown_end) ? (
                <div className="ptabs__countdown" data-countdown="" data-end={settings.ptabs_countdown_end}>
                  {!isBlank(settings.ptabs_countdown_label) ? <span className="ptabs__countdown-label">{settings.ptabs_countdown_label}</span> : null}
                  <span className="ptabs__countdown-boxes">
                    <span className="ptabs__cd-box"><strong data-cd-days="">00</strong><small>Ngày</small></span>
                    <span className="ptabs__cd-box"><strong data-cd-hours="">00</strong><small>Giờ</small></span>
                    <span className="ptabs__cd-box"><strong data-cd-mins="">00</strong><small>Phút</small></span>
                    <span className="ptabs__cd-box"><strong data-cd-secs="">00</strong><small>Giây</small></span>
                  </span>
                </div>
              ) : null}
            </div>
          </div>

          <div className="ptabs__tabs" role="tablist" aria-label={settings.ptabs_title ?? ''}>
            {tabs
              .filter((t) => t.ok)
              .map((t) => (
                <button
                  key={t.i}
                  type="button"
                  className={`ptabs__tab${t.i === first ? ' is-active' : ''}`}
                  role="tab"
                  data-tab-btn={t.i}
                  aria-selected={t.i === first ? 'true' : 'false'}
                  aria-controls={`TabPanel-${t.i}`}
                >
                  {t.label}
                </button>
              ))}
          </div>

          {tabs
            .filter((t) => t.ok)
            .map((t) => {
              const grid = (
                <div className={`product-grid${rail ? ' product-grid--rail' : ''}`} {...(rail ? { 'data-rail-track': '' } : {})} data-reveal-list="">
                  {t.products.slice(0, limit).map((product) => (
                    <ProductCard key={product.id} product={product} eager={false} />
                  ))}
                </div>
              );
              return (
                <div key={t.i} className="ptabs__panel" id={`TabPanel-${t.i}`} role="tabpanel" data-tab-panel={t.i} hidden={t.i !== first}>
                  {rail ? (
                    <div className="rail" data-rail="">
                      {grid}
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
                  ) : (
                    grid
                  )}
                  <div className="ptabs__more">
                    <a className="section-link" href={t.collection!.url}>
                      Xem tất cả
                    </a>
                  </div>
                </div>
              );
            })}
        </div>
      </section>
      <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
    </>
  );
}
