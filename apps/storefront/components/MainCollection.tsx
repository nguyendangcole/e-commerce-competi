import type { CollectionView } from '@/lib/data/queries';
import { getCollections, getLinklist, getSettings, getShop, SORT_OPTIONS } from '@/lib/data/queries';
import { handleize, imageSrcset, imgUrl, isBlank } from '@/lib/liquid';
import { capitalize, groupTags, removeFirst } from '@/lib/collection-helpers';
import ProductCard from './ProductCard';
import FilterTag from './FilterTag';
import DefaultPagination from './DefaultPagination';

/**
 * snippets/main-collection.liquid — the collection page: banner or heading,
 * category rail, toolbar with sort, active-filter chips, the filter sidebar
 * (drawer on mobile) and the product grid.
 *
 * The current sort is `view.sort_by`: the ?sort_by= the shopper chose, else the
 * collection's own default order (e.g. /collections/all is newest first), so
 * the dropdown shows the order the grid is actually in. The inline script is
 * the theme's filter engine;
 * it re-fetches this same page at tag-path URLs and lifts [data-collection-grid]
 * cards, [data-count], [data-paging-slot] and [data-load-more] out of the HTML.
 */
export default async function MainCollection({ view }: { view: CollectionView; sortBy?: string | null }) {
  const [settings, shop] = await Promise.all([getSettings(), getShop()]);
  const { collection, current_tags: currentTags, products, paginate } = view;

  const groups = groupTags(view.all_tags);
  const hasFilters = settings.coll_show_filters !== false && view.all_tags.length > 0;
  const hasTags = currentTags.length > 0;

  const baseUrl = collection.url || '/collections/all';
  const curTagPath = currentTags.map((t) => handleize(t)).join('+');
  const sortBase = curTagPath ? `${baseUrl}/${curTagPath}` : baseUrl;
  const sortNow = view.sort_by || 'manual';
  const sortNowLabel = SORT_OPTIONS.find(([v]) => v === sortNow)?.[1] ?? '';

  const collTitle = collection.handle === 'all' ? 'All products' : collection.title;
  const showDesc = !isBlank(collection.description) && !hasTags;
  const banner = settings.coll_show_banner !== false && !!collection.image;

  // Category rail: the merchant's menu when set, else the store's own collections.
  const catMenu = await getLinklist(settings.coll_category_menu);
  const catLinks: { title: string; url: string; current: boolean }[] = [];
  if (catMenu && catMenu.links.length > 0) {
    for (const link of catMenu.links) catLinks.push({ title: link.title, url: link.url, current: link.url === collection.url });
  } else {
    for (const c of await getCollections()) {
      if (c.handle === 'frontpage' || c.handle === 'all' || c.products_count === 0) continue;
      catLinks.push({ title: c.title, url: c.url, current: c.handle === collection.handle });
    }
  }
  const railHasAll = catLinks.some((l) => l.url === '/collections/all');

  return (
    <>
      <section className="coll page-container" data-collection="" data-base-url={baseUrl} data-tag-path={curTagPath} data-sort-by={sortNow}>
        {banner && collection.image ? (
          <div className="coll__banner">
            <img
              className="coll__banner-img"
              src={imgUrl(collection.image, '1024x1024')}
              srcSet={imageSrcset(collection.image, 1, 1)}
              sizes="100vw"
              width={1024}
              height={1024}
              alt={collection.title || shop.name}
              aria-hidden="true"
              loading="eager"
              fetchPriority="high"
              decoding="async"
            />
            <div className="coll__banner-body">
              <h1 className="coll__title coll__title--onbanner">{collTitle}</h1>
              {showDesc ? <div className="coll__desc coll__desc--onbanner rte" dangerouslySetInnerHTML={{ __html: collection.description }} /> : null}
            </div>
          </div>
        ) : (
          <header className="coll__header">
            <h1 className="coll__title">{collTitle}</h1>
            {showDesc ? <div className="coll__desc rte" dangerouslySetInnerHTML={{ __html: collection.description }} /> : null}
          </header>
        )}

        {catLinks.length > 0 ? (
          <nav className="coll__cats" aria-label="Product categories">
            <div className="coll__cats-track">
              {!railHasAll ? (
                <a className={`coll__cat${collection.handle === 'all' ? ' is-current' : ''}`} href="/collections/all" aria-current={collection.handle === 'all' ? 'page' : undefined}>
                  All
                </a>
              ) : null}
              {catLinks.map((l, i) => (
                <a key={i} className={`coll__cat${l.current ? ' is-current' : ''}`} href={l.url} aria-current={l.current ? 'page' : undefined}>
                  {l.title}
                </a>
              ))}
            </div>
          </nav>
        ) : null}

        <div className="coll__toolbar">
          <button type="button" className="coll__filter-btn" data-filters-open="" hidden={!hasFilters}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
              <path d="M4 6h16M7 12h10M10 18h4" />
            </svg>
            {' Filter '}
            <span className="coll__filter-count" data-filter-count="" hidden={!hasTags}>
              {currentTags.length}
            </span>
          </button>
          <span className="coll__count" data-count="">{`${collection.products_count} ${collection.products_count === 1 ? 'product' : 'products'}`}</span>
          <div className="coll__sort" hidden={settings.coll_show_sort === false}>
            <span className="coll__sort-label">Sort by</span>
            <details className="csort" data-sort="">
              <summary className="csort__toggle" aria-label="Sort products">
                <span className="csort__value">{sortNowLabel}</span>
                <svg className="csort__chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </summary>
              <div className="csort__panel" role="listbox" aria-label="Sort products">
                {SORT_OPTIONS.map(([value, label]) => (
                  <a
                    key={value}
                    className={`csort__opt${value === sortNow ? ' is-active' : ''}`}
                    role="option"
                    aria-selected={value === sortNow ? 'true' : 'false'}
                    href={`${sortBase}?sort_by=${value}`}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="m4.5 12.75 6 6 9-13.5" />
                    </svg>
                    <span>{label}</span>
                  </a>
                ))}
              </div>
            </details>
          </div>
        </div>

        {/* Always rendered: the script adds a chip here for every ticked box. */}
        <div className="coll__active" data-active-row="" hidden={!hasTags}>
          {currentTags.map((tag) => {
            const removePath = currentTags.filter((t) => t !== tag).map((t) => handleize(t)).join('+');
            return (
              <a key={tag} className="coll__chip" data-tag-chip={handleize(tag)} href={`${baseUrl}${removePath ? `/${removePath}` : ''}`}>
                {`${tag} `}
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <path d="M6 18 18 6M6 6l12 12" />
                </svg>
              </a>
            );
          })}
          <a className="coll__clear" href={baseUrl} data-clear-all="" hidden={!hasTags}>
            Clear all
          </a>
        </div>

        <div className={`coll__layout${hasFilters ? '' : ' coll__layout--full'}`}>
          {hasFilters ? (
            <>
              <div className="coll__filters-overlay" data-filters-overlay="" />
              <aside className="coll__filters" data-filters="" aria-label="Filter">
                <div className="coll__filters-head">
                  <strong>Filter</strong>
                  <button type="button" className="tap-target" data-filters-close="" aria-label="Close filters">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
                      <path d="M6 18 18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>

                {settings.coll_show_price_filter !== false ? (
                  <details className="cgroup" open>
                    <summary>Price</summary>
                    <div className="cgroup__body">
                      <div className="cprice" data-price-range="">
                        <p className="cprice__readout">
                          <span data-price-out-min="">—</span>{' '}
                          <span className="cprice__dash" aria-hidden="true">–</span>{' '}
                          <span data-price-out-max="">—</span>
                        </p>
                        <div className="cprice__slider">
                          <span className="cprice__rail" aria-hidden="true" />
                          <span className="cprice__fill" data-price-fill="" aria-hidden="true" />
                          <input className="cprice__input" type="range" defaultValue="0" min="0" max="100" step="1" data-price-min="" aria-label="Minimum price" />
                          <input className="cprice__input" type="range" defaultValue="100" min="0" max="100" step="1" data-price-max="" aria-label="Maximum price" />
                        </div>
                      </div>
                      <div className="cprice__actions">
                        <button type="button" className="btn btn--primary" data-price-apply="">Apply</button>
                        <button type="button" className="btn btn--secondary" data-price-reset="">Reset</button>
                      </div>
                      <p className="cprice__hint" data-price-hint="" hidden>Filters products on this page only.</p>
                    </div>
                  </details>
                ) : null}

                {groups.size.length > 0 ? (
                  <details className="cgroup" open>
                    <summary>Size</summary>
                    <div className="cgroup__body">
                      {groups.size.map((tag) => (
                        <FilterTag key={tag} tag={tag} label={removeFirst(tag.toLowerCase(), 'size-').toUpperCase()} display="check" group="size" />
                      ))}
                    </div>
                  </details>
                ) : null}

                {groups.color.length > 0 ? (
                  <details className="cgroup" open>
                    <summary>Color</summary>
                    <div className="cgroup__body">
                      {groups.color.map((tag) => (
                        <FilterTag key={tag} tag={tag} label={capitalize(removeFirst(removeFirst(tag.toLowerCase(), 'color-'), 'mau-'))} display="swatch" group="color" />
                      ))}
                    </div>
                  </details>
                ) : null}

                {groups.brand.length > 0 ? (
                  <details className="cgroup" open>
                    <summary>Brand</summary>
                    <div className="cgroup__body">
                      {groups.brand.map((tag) => (
                        <FilterTag key={tag} tag={tag} label={capitalize(removeFirst(tag.toLowerCase(), 'brand-'))} display="check" group="brand" />
                      ))}
                    </div>
                  </details>
                ) : null}

                {groups.other.length > 0 ? (
                  <details className="cgroup">
                    <summary>Other</summary>
                    <div className="cgroup__body">
                      {groups.other.slice(0, 20).map((tag) => (
                        <FilterTag key={tag} tag={tag} label={tag} display="check" group="other" />
                      ))}
                    </div>
                  </details>
                ) : null}
              </aside>
            </>
          ) : null}

          <div className="coll__main" data-coll-main="">
            <h2 className="visually-hidden">Products</h2>
            <div className="product-grid" data-collection-grid="">
              {products.map((product, i) => (
                <ProductCard key={product.id} product={product} eager={i < 2} />
              ))}
            </div>
            <p className="coll__no-match" data-no-match="" hidden>No products on this page in this price range.</p>
            <p className="coll__no-match" data-filter-empty="" hidden>No products match the selected filters.</p>

            <div className="coll__empty" data-empty-msg="" hidden={products.length > 0}>
              <p>{`No products found${hasTags ? ' with the selected filters' : ''}.`}</p>
              {hasTags ? (
                <a className="btn btn--secondary" href={baseUrl}>
                  Clear filters
                </a>
              ) : null}
            </div>

            <div data-paging-slot="">
              {products.length > 0 && paginate.pages > 1 ? (
                settings.coll_pagination_type === 'load_more' ? (
                  <div className="coll__more">
                    {paginate.next ? (
                      <button type="button" className="btn btn--secondary" data-load-more="" data-next-url={paginate.next.url}>
                        Load more
                      </button>
                    ) : null}
                  </div>
                ) : (
                  <div className="pagination">
                    <DefaultPagination paginate={paginate} />
                  </div>
                )
              ) : null}
            </div>
          </div>
        </div>
      </section>
      <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
    </>
  );
}

// Verbatim from the snippet; String.raw keeps the regex backslashes intact.
const SCRIPT = String.raw`
  (function () {
    'use strict';
    var root = document.querySelector('[data-collection]');
    if (!root || root.dataset.initialized) return;
    root.dataset.initialized = 'true';

    /* ---- Sort dropdown ----
       The panel is a details element, so it opens, closes and takes focus on
       its own with JS off. This adds only what a listbox is expected to do on
       top: close on a click outside or on Escape, and move between the options
       with the arrow keys. */
    var sortBox = root.querySelector('[data-sort]');
    var sortToggle = sortBox ? sortBox.querySelector('summary') : null;
    if (sortBox && sortToggle) {
      sortBox.addEventListener('toggle', function () {
        sortToggle.setAttribute('aria-expanded', sortBox.open ? 'true' : 'false');
      });
      document.addEventListener('click', function (event) {
        if (sortBox.open && !sortBox.contains(event.target)) sortBox.open = false;
      });
      sortBox.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') {
          if (!sortBox.open) return;
          sortBox.open = false;
          sortToggle.focus();
          return;
        }
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
        var opts = Array.prototype.slice.call(sortBox.querySelectorAll('.csort__opt'));
        if (!opts.length) return;
        event.preventDefault();
        if (!sortBox.open) {
          sortBox.open = true;
          opts[0].focus();
          return;
        }
        var at = opts.indexOf(document.activeElement);
        var next = event.key === 'ArrowDown' ? at + 1 : at - 1;
        if (next < 0) next = opts.length - 1;
        if (next >= opts.length) next = 0;
        opts[next].focus();
      });
    }

    /* ---- Where the sidebar sticks ----
       The filter column scrolls inside itself, which needs a real height, and
       that depends on how tall the header actually is - it grows with the
       announcement bar and shrinks on mobile. Measured rather than guessed. */
    var stickyTimer = null;
    function syncFiltersTop() {
      var header = document.querySelector('.site-header--sticky');
      var top = (header ? header.getBoundingClientRect().height : 0) + 24;
      root.style.setProperty('--filters-top', Math.round(top) + 'px');
    }
    syncFiltersTop();
    window.addEventListener('resize', function () {
      if (stickyTimer) clearTimeout(stickyTimer);
      stickyTimer = setTimeout(syncFiltersTop, 150);
    });

    /* ---- Mobile filter drawer ---- */
    var filters = root.querySelector('[data-filters]');
    var overlay = root.querySelector('[data-filters-overlay]');
    var filtersLastFocus = null;
    function filtersTrap(event) {
      if (event.key !== 'Tab') return;
      /* offsetParent filters out controls inside collapsed filter groups. */
      var focusables = Array.prototype.filter.call(
        filters.querySelectorAll('a[href], button:not([disabled]), input, summary'),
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
    function setFilters(open) {
      if (!filters || !overlay) return;
      var was = filters.classList.contains('is-open');
      filters.classList.toggle('is-open', open);
      overlay.classList.toggle('is-open', open);
      document.documentElement.classList.toggle('no-scroll', open);
      /* The trap and the focus swap only apply to the mobile drawer state -
         applyPrice() also calls setFilters(false) on desktop, where the
         sidebar was never "open" and focus must not jump. */
      if (open && !was) {
        filtersLastFocus = document.activeElement;
        filters.addEventListener('keydown', filtersTrap);
        var closeBtnFirst = filters.querySelector('[data-filters-close]');
        if (closeBtnFirst) closeBtnFirst.focus();
      } else if (!open && was) {
        filters.removeEventListener('keydown', filtersTrap);
        if (filtersLastFocus && filtersLastFocus.focus) filtersLastFocus.focus();
        filtersLastFocus = null;
      }
    }
    var openBtn = root.querySelector('[data-filters-open]');
    if (openBtn) openBtn.addEventListener('click', function () { setFilters(true); });
    var closeBtn = root.querySelector('[data-filters-close]');
    if (closeBtn) closeBtn.addEventListener('click', function () { setFilters(false); });
    if (overlay) overlay.addEventListener('click', function () { setFilters(false); });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && filters && filters.classList.contains('is-open')) setFilters(false);
    });

    /* ---- Client-side price filter (two-thumb range) ---- */
    var grid = root.querySelector('[data-collection-grid]');
    var minInput = root.querySelector('[data-price-min]');
    var maxInput = root.querySelector('[data-price-max]');
    var fillEl = root.querySelector('[data-price-fill]');
    var outMin = root.querySelector('[data-price-out-min]');
    var outMax = root.querySelector('[data-price-out-max]');
    var noMatch = root.querySelector('[data-no-match]');
    var hint = root.querySelector('[data-price-hint]');
    /* Everything below is in VND (dong); data-price is in subunits like every other
       Haravan price (see DIVISOR in assets/theme.js), so it is scaled on read
       and scaled back when comparing. */
    var bounds = { min: 0, max: 0, step: 1000 };

    function money(dong) {
      if (window.theme && typeof theme.formatMoney === 'function') return theme.formatMoney(dong * 100);
      return String(dong);
    }

    /* The bounds come from the cards on the page, which is precisely the set
       this filter can reach - and they widen again when "Load more" adds more. */
    function readBounds() {
      if (!grid) return false;
      var lo = null;
      var hi = null;
      grid.querySelectorAll('[data-product-card]').forEach(function (card) {
        var raw = parseInt(card.getAttribute('data-price'), 10);
        if (isNaN(raw) || raw <= 0) return;
        var dong = Math.round(raw / 100);
        if (lo === null || dong < lo) lo = dong;
        if (hi === null || dong > hi) hi = dong;
      });
      if (lo === null) return false;
      /* One step should be a round number a shopper recognises, whether the
         catalogue spans 200k or 20 million. */
      var span = hi - lo;
      var step = span > 2000000 ? 50000 : span > 400000 ? 10000 : 1000;
      lo = Math.floor(lo / step) * step;
      hi = Math.ceil(hi / step) * step;
      if (hi <= lo) hi = lo + step;
      bounds = { min: lo, max: hi, step: step };
      return true;
    }

    function currentRange() {
      return {
        from: Math.min(parseInt(minInput.value, 10), parseInt(maxInput.value, 10)),
        to: Math.max(parseInt(minInput.value, 10), parseInt(maxInput.value, 10))
      };
    }

    function syncUI() {
      var r = currentRange();
      var span = bounds.max - bounds.min || 1;
      var left = ((r.from - bounds.min) / span) * 100;
      var right = ((r.to - bounds.min) / span) * 100;
      if (fillEl) {
        fillEl.style.left = left + '%';
        fillEl.style.width = Math.max(0, right - left) + '%';
      }
      if (outMin) outMin.textContent = money(r.from);
      if (outMax) outMax.textContent = money(r.to);
      /* A range input announces a bare number; give it the money value. */
      minInput.setAttribute('aria-valuetext', money(r.from));
      maxInput.setAttribute('aria-valuetext', money(r.to));
      /* With both thumbs at the ceiling the max thumb would sit on top and the
         min one could never be grabbed again. */
      minInput.style.zIndex = r.from >= bounds.max - bounds.step ? '5' : '';
    }

    function applyPrice(closeDrawer) {
      if (!grid) return;
      var r = currentRange();
      var active = r.from > bounds.min || r.to < bounds.max;
      var from = r.from * 100;
      var to = r.to * 100;
      var visible = 0;
      grid.querySelectorAll('[data-product-card]').forEach(function (card) {
        var price = parseInt(card.getAttribute('data-price'), 10) || 0;
        var show = !active || (price >= from && price <= to);
        card.style.display = show ? '' : 'none';
        if (show) visible++;
      });
      if (noMatch) noMatch.hidden = !(active && visible === 0);
      if (hint) hint.hidden = !active;
      if (closeDrawer) setFilters(false);
    }

    /* Re-read the bounds after new cards land, keeping whatever the shopper
       had chosen as long as it still falls inside the widened range. */
    function refreshBounds(keepSelection) {
      if (!minInput || !maxInput || !readBounds()) return;
      var prev = keepSelection ? currentRange() : null;
      [minInput, maxInput].forEach(function (input) {
        input.min = bounds.min;
        input.max = bounds.max;
        input.step = bounds.step;
      });
      minInput.value = prev ? Math.max(bounds.min, Math.min(prev.from, bounds.max)) : bounds.min;
      maxInput.value = prev ? Math.min(bounds.max, Math.max(prev.to, bounds.min)) : bounds.max;
      syncUI();
    }

    if (minInput && maxInput) {
      refreshBounds(false);
      [minInput, maxInput].forEach(function (input) {
        input.addEventListener('input', function () {
          /* Keep the thumbs from crossing over each other. */
          var from = parseInt(minInput.value, 10);
          var to = parseInt(maxInput.value, 10);
          if (from > to) {
            if (input === minInput) minInput.value = to;
            else maxInput.value = from;
          }
          syncUI();
        });
        /* Filter on release, so a drag does not re-lay out the grid every frame. */
        input.addEventListener('change', function () { applyPrice(false); });
      });
      /* assets/theme.js is deferred, so formatMoney does not exist while this
         parses and the first readout would render as bare digits. Redraw it
         once theme.js has landed (deferred scripts run before this event). */
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', syncUI);
      }
    }

    var applyBtn = root.querySelector('[data-price-apply]');
    if (applyBtn) applyBtn.addEventListener('click', function () { applyPrice(true); });
    var resetBtn = root.querySelector('[data-price-reset]');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        refreshBounds(false);
        applyPrice(false);
      });
    }

    /* ---- Filters: several at once, across groups ----
       Haravan's tag URLs AND: /collections/x/size-m+brand-cocoon returns the
       products carrying both (verified live 2026-08-31). Across groups that is
       exactly what "black AND Cocoon AND best-seller" means, but inside one
       group no URL can say "Cocoon OR Lena-Bao". So a selection is answered as:

         · one value per group  -> ONE request for the joined tag path. It comes
           back filtered by the server, with a true count and its own
           pagination, which are taken along with the cards.
         · a group holding several values -> one request per value of the
           SMALLEST such group (fewest requests), merged and de-duplicated; any
           further multi-value group is then applied to the merged cards
           through each card's data-tags. Paging is hidden there, because a
           merged set has no next page.

       The selection lives in ?filters= so a reload or a shared link restores
       it. Landing on a plain /collections/x/tag URL folds that tag into the
       boxes, and a tag in the path that the sidebar does not offer stays
       pinned to every request. */
    var filterInputs = Array.prototype.slice.call(root.querySelectorAll('[data-filter]'));
    var collMain = root.querySelector('[data-coll-main]');
    var countEl = root.querySelector('[data-count]');
    var activeRow = root.querySelector('[data-active-row]');
    var clearAll = root.querySelector('[data-clear-all]');
    var emptyMsg = root.querySelector('[data-empty-msg]');
    var filterEmpty = root.querySelector('[data-filter-empty]');
    var filterCount = root.querySelector('[data-filter-count]');
    var pagingSlot = root.querySelector('[data-paging-slot]');
    var baseUrl = root.getAttribute('data-base-url') || '/collections/all';
    var sortNow = root.getAttribute('data-sort-by') || 'manual';
    var knownFilters = filterInputs.map(function (input) { return input.getAttribute('data-filter'); });
    /* Read the active tags off the URL rather than from data-tag-path, which
       comes from current_tags - and current_tags is NIL on a multi-tag URL even
       though the products are correctly filtered (§ 3.9 in HANDOVER.md). Without
       this, following the pagination of a two-tag selection would land with the
       grid filtered and every box unticked. */
    function tagsFromUrl() {
      var path = window.location.pathname.replace(/\/+$/, '');
      var base = baseUrl.replace(/\/+$/, '');
      if (path.indexOf(base + '/') !== 0) return null;
      var rest = path.slice(base.length + 1);
      if (!rest) return null;
      try { rest = decodeURIComponent(rest); } catch (err) { /* leave it as-is */ }
      return rest.split('+').filter(function (t) { return t !== ''; });
    }
    var pathTags = tagsFromUrl() || (root.getAttribute('data-tag-path') || '').split('+').filter(function (t) { return t !== ''; });
    var pathKnown = pathTags.filter(function (t) { return knownFilters.indexOf(t) !== -1; });
    var pinnedTags = pathTags.filter(function (t) { return knownFilters.indexOf(t) === -1; });
    var gridSnapshot = grid ? grid.innerHTML : '';
    var countSnapshot = countEl ? countEl.textContent : '';
    var pagingSnapshot = pagingSlot ? pagingSlot.innerHTML : '';
    var filterRequest = 0;

    function sortSuffix() {
      return sortNow && sortNow !== 'manual' ? '?sort_by=' + encodeURIComponent(sortNow) : '';
    }
    function tagUrl(tags) {
      var all = pinnedTags.concat(tags);
      return baseUrl + (all.length ? '/' + all.join('+') : '') + sortSuffix();
    }
    function pickedFilters() {
      var out = [];
      filterInputs.forEach(function (input) { if (input.checked) out.push(input.getAttribute('data-filter')); });
      return out;
    }
    function groupOf(slug) {
      for (var i = 0; i < filterInputs.length; i++) {
        if (filterInputs[i].getAttribute('data-filter') === slug) {
          return filterInputs[i].getAttribute('data-filter-group') || 'other';
        }
      }
      return 'other';
    }
    /* One bucket per group. Inside a bucket the values are an OR; the buckets
       are ANDed with each other. */
    function bucketise(list) {
      var buckets = {};
      list.forEach(function (slug) {
        var name = groupOf(slug);
        if (!buckets[name]) buckets[name] = [];
        buckets[name].push(slug);
      });
      return buckets;
    }
    /* The fewest requests that can answer this selection. */
    function planFor(list) {
      var buckets = bucketise(list);
      var single = [];
      var multi = [];
      Object.keys(buckets).forEach(function (name) {
        (buckets[name].length > 1 ? multi : single).push(name);
      });
      var andTags = single.map(function (name) { return buckets[name][0]; });
      if (!multi.length) {
        return { urls: [tagUrl(andTags)], residual: [], paginated: true };
      }
      multi.sort(function (a, b) { return buckets[a].length - buckets[b].length; });
      return {
        urls: buckets[multi[0]].map(function (slug) { return tagUrl(andTags.concat([slug])); }),
        residual: multi.slice(1).map(function (name) { return buckets[name]; }),
        paginated: false
      };
    }
    /* A card survives only if it carries one of the values of every group that
       could not be put into the requests. */
    function keeps(card, residual) {
      if (!residual.length) return true;
      var tags = ' ' + (card.getAttribute('data-tags') || '') + ' ';
      return residual.every(function (group) {
        return group.some(function (slug) { return tags.indexOf(' ' + slug + ' ') !== -1; });
      });
    }
    function cardKey(card) {
      var link = card.querySelector('a[href]');
      return link ? link.getAttribute('href').split('?')[0] : '';
    }
    function cardTitle(card) {
      var el = card.querySelector('.product-card__title');
      return el ? el.textContent.trim() : '';
    }
    /* Round-robin, so the first value of the expanded group does not own the
       whole first row. A price sort can be redone across the merged set;
       "Featured", "Best selling" and "Newest" are the server's own order, so
       those keep the interleave. A single request is already in order. */
    function mergeCards(groups) {
      var out = [];
      var seen = {};
      var i = 0;
      var more = true;
      while (more) {
        more = false;
        groups.forEach(function (cards) {
          var card = cards[i];
          if (!card) return;
          more = true;
          var key = cardKey(card);
          if (key && seen[key]) return;
          seen[key] = true;
          out.push(card);
        });
        i++;
      }
      if (groups.length < 2) return out;
      if (sortNow === 'price-ascending' || sortNow === 'price-descending') {
        var dir = sortNow === 'price-ascending' ? 1 : -1;
        out.sort(function (a, b) {
          return dir * ((parseInt(a.getAttribute('data-price'), 10) || 0) - (parseInt(b.getAttribute('data-price'), 10) || 0));
        });
      } else if (sortNow === 'title-ascending') {
        out.sort(function (a, b) { return cardTitle(a).localeCompare(cardTitle(b), 'vi'); });
      }
      return out;
    }
    /* Anything that navigates away has to take the selection with it. */
    function decorateLinks(list) {
      var query = list.join(',');
      Array.prototype.forEach.call(root.querySelectorAll('.csort__opt, .coll__chip'), function (link) {
        var href = link.getAttribute('href');
        if (!href) return;
        var url = new URL(href, window.location.origin);
        if (query) url.searchParams.set('filters', query);
        else url.searchParams.delete('filters');
        link.setAttribute('href', url.pathname + url.search);
      });
    }
    /* The selection, mirrored into the boxes, the chip row above the grid and
       the count on the mobile "Filter" button. */
    function markSelection(list) {
      filterInputs.forEach(function (input) {
        var on = list.indexOf(input.getAttribute('data-filter')) !== -1;
        input.checked = on;
        if (input.parentNode) input.parentNode.classList.toggle('is-active', on);
      });
      Array.prototype.forEach.call(root.querySelectorAll('[data-filter-chip]'), function (el) {
        el.parentNode.removeChild(el);
      });
      var pinnedChips = root.querySelectorAll('[data-tag-chip]').length;
      if (activeRow) {
        list.forEach(function (slug) {
          var input = root.querySelector('[data-filter="' + slug + '"]');
          var chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'coll__chip';
          chip.setAttribute('data-filter-chip', slug);
          chip.appendChild(document.createTextNode(input ? input.getAttribute('data-filter-label') : slug));
          chip.insertAdjacentHTML('beforeend', '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 18 18 6M6 6l12 12"/></svg>');
          chip.addEventListener('click', function () {
            if (input) input.checked = false;
            commitFilters();
          });
          activeRow.insertBefore(chip, clearAll || null);
        });
        var any = pinnedChips > 0 || list.length > 0;
        activeRow.hidden = !any;
        if (clearAll) clearAll.hidden = !any;
      }
      if (filterCount) {
        var total = pinnedChips + list.length;
        filterCount.textContent = total;
        filterCount.hidden = total === 0;
      }
    }
    function showSelection(list) {
      if (!grid) return;
      markSelection(list);
      if (!list.length) {
        /* Nothing ticked. When the server rendered this page already narrowed
           by a tag the sidebar offers, there is no unfiltered grid to fall
           back to - go and fetch it. */
        if (pathKnown.length) {
          window.location.href = tagUrl([]);
          return;
        }
        grid.innerHTML = gridSnapshot;
        if (countEl) countEl.textContent = countSnapshot;
        if (pagingSlot) {
          pagingSlot.innerHTML = pagingSnapshot;
          pagingSlot.hidden = false;
        }
        if (filterEmpty) filterEmpty.hidden = true;
        if (emptyMsg) emptyMsg.hidden = grid.children.length > 0;
        refreshBounds(false);
        applyPrice(false);
        return;
      }
      var plan = planFor(list);
      var ticket = ++filterRequest;
      if (collMain) collMain.classList.add('is-loading');
      Promise.all(plan.urls.map(function (url) {
        return fetch(url)
          .then(function (res) { return res.ok ? res.text() : ''; })
          .then(function (html) { return html ? new DOMParser().parseFromString(html, 'text/html') : null; })
          .catch(function () { return null; });
      })).then(function (docs) {
        /* A slower answer to an older tick must not overwrite a newer one. */
        if (ticket !== filterRequest) return;
        var groups = docs.map(function (doc) {
          if (!doc) return [];
          return Array.prototype.slice.call(doc.querySelectorAll('[data-collection-grid] [data-product-card]'))
            .filter(function (card) { return keeps(card, plan.residual); });
        });
        var cards = mergeCards(groups);
        grid.innerHTML = '';
        cards.forEach(function (card) { grid.appendChild(document.importNode(card, true)); });
        if (plan.paginated && docs[0]) {
          /* One request is the server's own answer, so its count and its
             pagination are the right ones. */
          var srvCount = docs[0].querySelector('[data-count]');
          if (countEl && srvCount) countEl.textContent = srvCount.textContent;
          var srvPaging = docs[0].querySelector('[data-paging-slot]');
          if (pagingSlot) {
            pagingSlot.innerHTML = srvPaging ? srvPaging.innerHTML : '';
            pagingSlot.hidden = false;
          }
        } else {
          if (countEl) countEl.textContent = cards.length + (cards.length === 1 ? ' product' : ' products');
          if (pagingSlot) {
            pagingSlot.innerHTML = '';
            pagingSlot.hidden = true;
          }
        }
        if (filterEmpty) filterEmpty.hidden = cards.length > 0;
        if (emptyMsg) emptyMsg.hidden = true;
        if (collMain) collMain.classList.remove('is-loading');
        refreshBounds(false);
        applyPrice(false);
        /* The hearts on the new cards start blank - sync them to the saved list. */
        if (window.theme && theme.wishlist) {
          document.dispatchEvent(new CustomEvent('wishlist:updated', {
            detail: { handles: theme.wishlist.list(), count: theme.wishlist.count() }
          }));
        }
      });
    }
    function commitFilters() {
      var list = pickedFilters();
      var url = new URL(window.location.href);
      if (list.length) url.searchParams.set('filters', list.join(','));
      else url.searchParams.delete('filters');
      url.searchParams.delete('page');
      window.history.replaceState({}, '', url.toString());
      decorateLinks(list);
      showSelection(list);
    }

    if (filterInputs.length && grid) {
      filterInputs.forEach(function (input) { input.addEventListener('change', commitFilters); });
      if (clearAll) {
        clearAll.addEventListener('click', function (event) {
          /* With nothing but ticked boxes on, clearing needs no round trip. */
          if (pathTags.length || !pickedFilters().length) return;
          event.preventDefault();
          filterInputs.forEach(function (input) { input.checked = false; });
          commitFilters();
        });
      }
      /* A server chip for a tag the sidebar offers would sit next to the chip
         the script draws for the same tag. Drop the server's copy. */
      Array.prototype.forEach.call(root.querySelectorAll('[data-tag-chip]'), function (chip) {
        if (knownFilters.indexOf(chip.getAttribute('data-tag-chip')) !== -1) chip.parentNode.removeChild(chip);
      });
      var start = [];
      var fromQuery = new URL(window.location.href).searchParams.get('filters') || '';
      fromQuery.split(',').forEach(function (raw) {
        var slug = raw.trim();
        if (slug && knownFilters.indexOf(slug) !== -1 && start.indexOf(slug) === -1) start.push(slug);
      });
      pathKnown.forEach(function (slug) { if (start.indexOf(slug) === -1) start.push(slug); });
      decorateLinks(start);
      /* If the selection IS the path and the path could express it, the server
         has already rendered exactly this - do not ask again. */
      var served = start.length === pathKnown.length &&
        start.every(function (slug) { return pathKnown.indexOf(slug) !== -1; }) &&
        planFor(start).paginated;
      if (!start.length || served) markSelection(start);
      else showSelection(start);
    }

    /* ---- Ajax "Load more" ----
       Delegated: a filter request that comes back with the server's own
       pagination replaces this button. */
    root.addEventListener('click', function (event) {
      var btn = event.target && event.target.closest ? event.target.closest('[data-load-more]') : null;
      if (!btn || !grid) return;
      var nextUrl = btn.getAttribute('data-next-url');
      if (!nextUrl) return;
      btn.disabled = true;
      btn.classList.add('is-loading');
      fetch(nextUrl)
        .then(function (res) { return res.text(); })
        .then(function (html) {
          var doc = new DOMParser().parseFromString(html, 'text/html');
          var newGrid = doc.querySelector('[data-collection-grid]');
          if (newGrid) {
            while (newGrid.firstElementChild) grid.appendChild(newGrid.firstElementChild);
          }
          var newBtn = doc.querySelector('[data-load-more]');
          if (newBtn && newBtn.getAttribute('data-next-url')) {
            btn.setAttribute('data-next-url', newBtn.getAttribute('data-next-url'));
            btn.disabled = false;
            btn.classList.remove('is-loading');
          } else {
            btn.parentNode.removeChild(btn);
          }
          refreshBounds(true);
          applyPrice(false);
          /* The hearts on the appended cards start blank - sync them. */
          if (window.theme && theme.wishlist) {
            document.dispatchEvent(new CustomEvent('wishlist:updated', {
              detail: { handles: theme.wishlist.list(), count: theme.wishlist.count() }
            }));
          }
        })
        .catch(function () {
          btn.disabled = false;
          btn.classList.remove('is-loading');
        });
    });
  })();
`;
