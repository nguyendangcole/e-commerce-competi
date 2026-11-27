import type React from 'react';
import type { Cart, Customer, Link } from '@/lib/types';
import { getLinklist, getSettings, getShop } from '@/lib/data/queries';
import { currentPath } from '@/lib/request';
import { imgUrl, isBlank } from '@/lib/liquid';
import { dflt, liquidTemplate } from './chrome/liquid';

const SCRIPT = `
  (function () {
    'use strict';

    var header = document.getElementById('site-header');
    if (!header || header.dataset.initialized) return;
    header.dataset.initialized = 'true';

    /* ---- Sticky shadow + shrink-on-scroll + hide-on-scroll-down ---- */
    var scrollTicking = false;
    var lastScrollY = window.scrollY;
    var hideOnScroll = header.hasAttribute('data-hide-on-scroll');
    function onScroll() {
      if (scrollTicking) return;
      scrollTicking = true;
      window.requestAnimationFrame(function () {
        var y = window.scrollY;
        header.classList.toggle('is-scrolled', y > 24);
        if (hideOnScroll) {
          /* Below the fold, scrolling down hands the screen back to the
             products; any upward move brings the header straight back. It must
             never hide while a drawer or panel owns the screen. */
          var delta = y - lastScrollY;
          var locked = document.documentElement.classList.contains('no-scroll');
          if (locked || delta < -4 || y <= 240) header.classList.remove('is-hidden');
          else if (delta > 4) header.classList.add('is-hidden');
        }
        lastScrollY = y;
        scrollTicking = false;
      });
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    /* ---- Search panel ---- */
    var searchPanel = header.querySelector('[data-search-panel]');
    var searchToggle = header.querySelector('[data-search-toggle]');
    var searchInput = header.querySelector('[data-search-input]');

    /* The panel animates out of visibility: hidden, and focus() is ignored on a
       hidden element — calling it in the same tick as the class toggle left the
       field unfocused, so opening search with the keyboard went nowhere. Wait
       for the transition, with a timer in case no transition runs. */
    var searchFocusTimer = null;
    function focusSearchInput() {
      searchPanel.removeEventListener('transitionend', focusSearchInput);
      window.clearTimeout(searchFocusTimer);
      if (searchInput && searchPanel.classList.contains('is-open')) {
        searchInput.focus({ preventScroll: true });
      }
    }

    function setSearch(open) {
      if (!searchPanel) return;
      searchPanel.classList.toggle('is-open', open);
      if (searchToggle) searchToggle.setAttribute('aria-expanded', String(open));
      if (open && searchInput) {
        searchPanel.addEventListener('transitionend', focusSearchInput);
        searchFocusTimer = window.setTimeout(focusSearchInput, 260);
      }
      if (!open) {
        window.clearTimeout(searchFocusTimer);
        searchPanel.removeEventListener('transitionend', focusSearchInput);
        var results = searchPanel.querySelector('[data-search-results]');
        if (results) {
          results.hidden = true;
          if (searchInput) searchInput.setAttribute('aria-expanded', 'false');
        }
      }
    }
    if (searchToggle) {
      searchToggle.addEventListener('click', function () {
        setSearch(!searchPanel.classList.contains('is-open'));
      });
    }
    var searchClose = header.querySelector('[data-search-close]');
    if (searchClose) {
      searchClose.addEventListener('click', function () {
        setSearch(false);
        if (searchToggle) searchToggle.focus();
      });
    }

    /* ---- Mobile drawer ---- */
    var drawer = document.querySelector('[data-drawer]');
    var overlay = document.querySelector('[data-drawer-overlay]');
    var drawerOpenBtn = header.querySelector('[data-drawer-open]');
    var lastFocused = null;

    function trapFocus(event) {
      if (event.key !== 'Tab' || !drawer) return;
      var focusables = drawer.querySelectorAll('a[href], button:not([disabled])');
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

    function setDrawer(open) {
      if (!drawer || !overlay) return;
      drawer.classList.toggle('is-open', open);
      overlay.classList.toggle('is-open', open);
      document.documentElement.classList.toggle('no-scroll', open);
      if (drawerOpenBtn) drawerOpenBtn.setAttribute('aria-expanded', String(open));
      if (open) {
        lastFocused = document.activeElement;
        drawer.addEventListener('keydown', trapFocus);
        drawer.focus({ preventScroll: true });
      } else {
        drawer.removeEventListener('keydown', trapFocus);
        if (lastFocused && lastFocused.focus) lastFocused.focus();
      }
    }

    if (drawerOpenBtn) drawerOpenBtn.addEventListener('click', function () { setDrawer(true); });
    if (overlay) overlay.addEventListener('click', function () { setDrawer(false); });
    document.querySelectorAll('[data-drawer-close]').forEach(function (btn) {
      btn.addEventListener('click', function () { setDrawer(false); });
    });

    /* ---- Drawer submenu accordions ---- */
    document.querySelectorAll('[data-submenu-toggle]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var item = btn.closest('.mobile-drawer__item');
        var submenu = item && item.querySelector('[data-submenu]');
        if (!submenu) return;
        var expanded = btn.getAttribute('aria-expanded') === 'true';
        btn.setAttribute('aria-expanded', String(!expanded));
        submenu.hidden = expanded;
      });
    });

    /* ---- Touch support for desktop-width devices (tablets):
           first tap opens the panel, second tap follows the link ---- */
    var hoverNone = window.matchMedia('(hover: none)');
    header.querySelectorAll('.site-nav__item.has-children > .site-nav__link').forEach(function (link) {
      link.addEventListener('click', function (event) {
        if (!hoverNone.matches) return;
        var item = link.parentElement;
        if (!item.classList.contains('is-open')) {
          event.preventDefault();
          header.querySelectorAll('.site-nav__item.is-open').forEach(function (openItem) {
            openItem.classList.remove('is-open');
            var openLink = openItem.querySelector('.site-nav__link');
            if (openLink) openLink.setAttribute('aria-expanded', 'false');
          });
          item.classList.add('is-open');
          link.setAttribute('aria-expanded', 'true');
        }
      });
    });

    /* ---- Global dismissal: Escape + outside click ---- */
    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape') return;
      if (drawer && drawer.classList.contains('is-open')) {
        setDrawer(false);
      } else if (searchPanel && searchPanel.classList.contains('is-open')) {
        setSearch(false);
        if (searchToggle) searchToggle.focus();
      }
    });
    document.addEventListener('click', function (event) {
      if (!header.contains(event.target)) {
        if (searchPanel && searchPanel.classList.contains('is-open')) setSearch(false);
        header.querySelectorAll('.site-nav__item.is-open').forEach(function (item) {
          item.classList.remove('is-open');
        });
      }
    });

    /* ---- Cart badge + drawer-cart integration ---- */
    var badges = document.querySelectorAll('[data-cart-count]');
    document.addEventListener('cart:updated', function (event) {
      var count = event.detail && typeof event.detail.item_count === 'number'
        ? event.detail.item_count
        : null;
      if (count === null) return;
      badges.forEach(function (badge) {
        badge.textContent = count;
        badge.classList.toggle('is-empty', count === 0);
      });
    });
    document.querySelectorAll('[data-cart-toggle]').forEach(function (el) {
      el.addEventListener('click', function (event) {
        if (document.querySelector('[data-cart-drawer]')) {
          event.preventDefault();
          document.dispatchEvent(new CustomEvent('cart:open'));
        }
      });
    });
  })();
`;

const Chevron = ({ className }: { className: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m19.5 8.25-7.5 7.5-7.5-7.5" />
  </svg>
);
const CloseIcon = () => (
  <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
    <path d="M6 18 18 6M6 6l12 12" />
  </svg>
);
const SearchIcon = () => (
  <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
    <circle cx="11" cy="11" r="7" />
    <path d="m20.25 20.25-4.2-4.2" />
  </svg>
);
const SparkleIcon = () => (
  <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3.5 13.9 9l5.6 2-5.6 2L12 18.5 10.1 13l-5.6-2 5.6-2L12 3.5Z" />
    <path d="M19 3v3M17.5 4.5h3" strokeLinecap="round" />
  </svg>
);
const AccountIcon = ({ className }: { className: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M15.75 7.5a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0Z" />
    <path d="M4.5 20.1a8.4 8.4 0 0 1 15 0" />
  </svg>
);
const HeartIcon = ({ className }: { className: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12z" />
  </svg>
);

/**
 * snippets/header.liquid — announcement bar, sticky header with mega menu,
 * search panel (predictive results filled in by theme.js) and the mobile
 * drawer, plus the snippet's inline script.
 */
export default async function Header({ cart, customer }: { cart: Cart; customer: Customer | null }) {
  const [settings, shop, template, path] = await Promise.all([getSettings(), getShop(), liquidTemplate(), currentPath()]);
  const mainMenu = await getLinklist(dflt(settings.main_menu, 'main-menu'));
  const links = mainMenu?.links ?? [];
  const logoW = dflt(settings.logo_max_width, '140');

  const annMsgs = [settings.announcement_text_1, settings.announcement_text_2, settings.announcement_text_3]
    .map((m) => String(m ?? '').trim())
    .filter((m) => m !== '');
  const annDuration = settings.announcement_speed === 'slow' ? '45s' : settings.announcement_speed === 'fast' ? '18s' : '30s';
  const annCopy = [0, 1, 2].flatMap((r) =>
    annMsgs.map((m, i) => (
      <span key={`${r}-${i}`} className="announcement-bar__item">
        {m}
      </span>
    ))
  );

  const headerLogo = settings.show_logo === false ? null : settings.logo;
  const megaPromo = !!settings.mega_promo_enable && !isBlank(settings.mega_promo_image);
  const wishlistUrl = dflt(settings.wishlist_url, '/pages/wishlist');
  const accountUrl = customer ? '/account' : '/account/login';
  const predictive = settings.search_predictive !== false;
  const hasSocial = !isBlank(settings.social_facebook) || !isBlank(settings.social_instagram) || !isBlank(settings.social_tiktok);
  // Haravan's link.active: the link points at the page being viewed.
  const isActive = (l: Link) => l.url.split('?')[0].replace(/\/$/, '') === path.replace(/\/$/, '');

  return (
    <>
      {settings.show_announcement !== false && annMsgs.length > 0 ? (
        <div
          className="announcement-bar"
          role="region"
          aria-label="Store announcements"
          style={
            {
              '--ann-bg': dflt(settings.announcement_bg, '#111111'),
              '--ann-color': dflt(settings.announcement_text_color, '#FFFFFF'),
              '--ann-duration': annDuration,
            } as React.CSSProperties
          }
        >
          {settings.announcement_autoscroll !== false ? (
            <>
              {/* The marquee repeats every message; screen readers get this plain list instead. */}
              <p className="visually-hidden">{annMsgs.map((m) => `${m}. `).join('')}</p>
              <div className="announcement-bar__viewport" aria-hidden="true">
                <div className="announcement-bar__track">
                  <div className="announcement-bar__copy">{annCopy}</div>
                  <div className="announcement-bar__copy" aria-hidden="true">
                    {annCopy}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="announcement-bar__static">
              {annMsgs.map((m, i) => (
                <span key={i} className="announcement-bar__item">
                  {m}
                </span>
              ))}
            </div>
          )}
        </div>
      ) : null}

      <header
        id="site-header"
        className={`site-header${settings.sticky_header !== false ? ' site-header--sticky' : ''}${settings.logo_position === 'center' ? ' site-header--logo-center' : ''}`}
        data-header=""
        data-shrink={settings.sticky_header_shrink !== false ? '' : undefined}
        data-hide-on-scroll={settings.sticky_header_hide ? '' : undefined}
      >
        <div className="site-header__inner">
          <button type="button" className="tap-target site-header__burger" data-drawer-open="" aria-label="Open menu" aria-expanded="false" aria-controls="MobileDrawer">
            <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
              <path d="M3.75 6.75h16.5M3.75 12h16.5M3.75 17.25h16.5" />
            </svg>
          </button>

          {/* Without a logo image the wordmark is the h1 on the home page only — every other template titles itself. */}
          <a href="/" className="site-header__logo" aria-label={`${shop.name} — Home`}>
            {headerLogo ? (
              <img src={imgUrl(headerLogo, 'grande')} alt={shop.name} width={logoW} data-max-width={logoW} style={{ maxWidth: `${logoW}px` }} loading="eager" />
            ) : template.includes('index') ? (
              <h1 className="site-header__wordmark">{shop.name}</h1>
            ) : (
              <span className="site-header__wordmark">{shop.name}</span>
            )}
          </a>

          <nav className="site-nav" aria-label="Main navigation">
            <ul className="site-nav__list">
              {links.map((link, i) => {
                const hasChildren = link.links.length > 0;
                const isMega = link.links.some((child) => child.links.length > 0);
                return (
                  <li key={i} className={`site-nav__item${hasChildren ? ' has-children' : ''}${isMega ? ' site-nav__item--mega' : ''}`}>
                    <a
                      href={link.url}
                      className={`site-nav__link${isActive(link) ? ' is-active' : ''}`}
                      {...(hasChildren ? { 'aria-haspopup': 'true' as const, 'aria-expanded': 'false' as const } : {})}
                    >
                      {link.title}
                      {hasChildren ? <Chevron className="icon icon--xs" /> : null}
                    </a>

                    {hasChildren ? (
                      isMega ? (
                        <div className="mega-panel">
                          <div className={`mega-panel__inner${megaPromo ? ' mega-panel__inner--promo' : ''}`}>
                            <div className="mega-panel__cols">
                              {link.links.map((child, j) => (
                                <div key={j} className="mega-panel__col">
                                  <a className="mega-panel__title" href={child.url}>
                                    {child.title}
                                  </a>
                                  {child.links.length > 0 ? (
                                    <ul className="mega-panel__links">
                                      {child.links.map((grandchild, k) => (
                                        <li key={k}>
                                          <a className="mega-panel__link" href={grandchild.url}>
                                            {grandchild.title}
                                          </a>
                                        </li>
                                      ))}
                                    </ul>
                                  ) : null}
                                </div>
                              ))}
                            </div>

                            {megaPromo ? (
                              <a href={dflt(settings.mega_promo_link, '/collections/all')} className="mega-promo">
                                <img src={imgUrl(settings.mega_promo_image, 'grande')} width={600} height={800} alt={settings.mega_promo_heading ?? ''} loading="lazy" decoding="async" />
                                <span className="mega-promo__body">
                                  {!isBlank(settings.mega_promo_heading) ? <span className="mega-promo__heading">{settings.mega_promo_heading}</span> : null}
                                  {!isBlank(settings.mega_promo_text) ? <span className="mega-promo__text">{settings.mega_promo_text}</span> : null}
                                  <span className="mega-promo__cta">{`${dflt(settings.mega_promo_button, 'Shop now')} →`}</span>
                                </span>
                              </a>
                            ) : null}
                          </div>
                        </div>
                      ) : (
                        <div className="dropdown-panel">
                          <ul className="dropdown-panel__list">
                            {link.links.map((child, j) => (
                              <li key={j}>
                                <a className="dropdown-panel__link" href={child.url}>
                                  {child.title}
                                </a>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="site-header__actions">
            {settings.show_search !== false ? (
              <button type="button" className="tap-target" data-search-toggle="" aria-label="Search" aria-expanded="false" aria-controls="HeaderSearch">
                <SearchIcon />
              </button>
            ) : null}

            {/* The MODA Assistant page (docs/ASSISTANT-WORKSPACE.md § 3.1). */}
            <a className={`tap-target${path === '/assistant' ? ' is-active' : ''}`} href="/assistant" aria-label={`${shop.name} Assistant`} title={`${shop.name} Assistant`}>
              <SparkleIcon />
            </a>

            {settings.show_account !== false ? (
              <a className="tap-target site-header__action--desktop" href={accountUrl} aria-label={customer ? 'My account' : 'Sign in'}>
                <AccountIcon className="icon" />
              </a>
            ) : null}

            {settings.show_wishlist !== false ? (
              <a className="tap-target site-header__action--desktop site-header__wishlist" href={wishlistUrl} aria-label="Wishlist">
                <HeartIcon className="icon" />
                <span className="cart-badge is-empty" data-wishlist-count="">
                  0
                </span>
              </a>
            ) : null}

            <a className="tap-target site-header__cart" href="/cart" data-cart-toggle="" aria-label={`Cart (${cart.item_count} ${cart.item_count === 1 ? 'item' : 'items'})`}>
              <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M15.75 10.5V6a3.75 3.75 0 1 0-7.5 0v4.5m11.356-1.993 1.263 12c.07.665-.45 1.243-1.119 1.243H4.25a1.125 1.125 0 0 1-1.12-1.243l1.264-12A1.125 1.125 0 0 1 5.513 7.5h12.974c.576 0 1.059.435 1.119 1.007Z" />
              </svg>
              <span className={`cart-badge${cart.item_count === 0 ? ' is-empty' : ''}`} data-cart-count="">
                {cart.item_count}
              </span>
            </a>
          </div>
        </div>

        {settings.show_search !== false ? (
          <div id="HeaderSearch" className="header-search" data-search-panel="">
            <form action="/search" method="get" role="search" className="header-search__form">
              <input type="hidden" name="type" value="product" />
              <input
                className="header-search__input"
                type="text"
                name="q"
                enterKeyHint="search"
                placeholder="Search products…"
                autoComplete="off"
                data-search-input=""
                aria-label="Search products"
                {...(predictive
                  ? { role: 'combobox', 'aria-autocomplete': 'list' as const, 'aria-expanded': 'false' as const, 'aria-controls': 'HeaderSearchResults' }
                  : {})}
              />
              <button type="submit" className="tap-target" aria-label="Search">
                <SearchIcon />
              </button>
              <button type="button" className="tap-target" data-search-close="" aria-label="Close search">
                <CloseIcon />
              </button>
            </form>

            {predictive ? (
              <div id="HeaderSearchResults" className="header-search__results" data-search-results="" hidden>
                <p className="header-search__status" data-search-status="" role="status" aria-live="polite"></p>
                <ul className="header-search__hits" data-search-hits=""></ul>
                <a className="header-search__all" data-search-all="" href="/search">
                  View all results
                </a>
              </div>
            ) : null}
          </div>
        ) : null}
      </header>

      <div className="drawer-overlay" data-drawer-overlay=""></div>

      <div id="MobileDrawer" className="mobile-drawer" data-drawer="" role="dialog" aria-modal="true" aria-label="Navigation menu" tabIndex={-1}>
        <div className="mobile-drawer__head">
          <span className="mobile-drawer__title">Menu</span>
          <button type="button" className="tap-target" data-drawer-close="" aria-label="Close menu">
            <CloseIcon />
          </button>
        </div>

        <nav className="mobile-drawer__nav" aria-label="Mobile navigation">
          <ul className="mobile-drawer__list">
            {links.map((link, i) => (
              <li key={i} className="mobile-drawer__item">
                <div className="mobile-drawer__row">
                  <a className="mobile-drawer__link" href={link.url}>
                    {link.title}
                  </a>
                  {link.links.length > 0 ? (
                    <button type="button" className="tap-target mobile-drawer__toggle" data-submenu-toggle="" aria-expanded="false" aria-label={`Expand ${link.title}`}>
                      <Chevron className="icon icon--sm" />
                    </button>
                  ) : null}
                </div>

                {link.links.length > 0 ? (
                  <div className="mobile-drawer__submenu" data-submenu="" hidden>
                    <ul>
                      {link.links.map((child, j) => (
                        <li key={j}>
                          <a className="mobile-drawer__sublink" href={child.url}>
                            {child.title}
                          </a>
                          {child.links.length > 0 ? (
                            <ul className="mobile-drawer__grandlist">
                              {child.links.map((grandchild, k) => (
                                <li key={k}>
                                  <a className="mobile-drawer__grandlink" href={grandchild.url}>
                                    {grandchild.title}
                                  </a>
                                </li>
                              ))}
                            </ul>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </nav>

        <div className="mobile-drawer__footer">
          {settings.show_account !== false ? (
            <a className="mobile-drawer__meta-link" href={accountUrl}>
              <AccountIcon className="icon icon--sm" /> {customer ? 'My account' : 'Sign in / Create account'}
            </a>
          ) : null}
          {settings.show_wishlist !== false ? (
            <a className="mobile-drawer__meta-link" href={wishlistUrl}>
              <HeartIcon className="icon icon--sm" /> Wishlist
            </a>
          ) : null}

          {hasSocial ? (
            <div className="mobile-drawer__social">
              {!isBlank(settings.social_facebook) ? (
                <a className="tap-target" href={settings.social_facebook} target="_blank" rel="noopener nofollow" aria-label="Facebook">
                  <svg className="icon icon--sm" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M22 12.06C22 6.5 17.52 2 12 2S2 6.5 2 12.06c0 5.02 3.66 9.18 8.44 9.94v-7.03H7.9v-2.9h2.54V9.85c0-2.5 1.5-3.89 3.78-3.89 1.09 0 2.23.2 2.23.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56v1.88h2.78l-.45 2.9h-2.33V22c4.78-.76 8.44-4.92 8.44-9.94Z" />
                  </svg>
                </a>
              ) : null}
              {!isBlank(settings.social_instagram) ? (
                <a className="tap-target" href={settings.social_instagram} target="_blank" rel="noopener nofollow" aria-label="Instagram">
                  <svg className="icon icon--sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                    <rect x="3" y="3" width="18" height="18" rx="5" />
                    <circle cx="12" cy="12" r="4" />
                    <circle cx="17.3" cy="6.7" r="1.2" fill="currentColor" stroke="none" />
                  </svg>
                </a>
              ) : null}
              {!isBlank(settings.social_tiktok) ? (
                <a className="tap-target" href={settings.social_tiktok} target="_blank" rel="noopener nofollow" aria-label="TikTok">
                  <svg className="icon icon--sm" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M16.6 5.82A4.28 4.28 0 0 1 15.54 3h-3.09v12.4a2.59 2.59 0 1 1-1.59-2.39V9.84a5.76 5.76 0 1 0 4.15 5.54V9.05a7.35 7.35 0 0 0 4.3 1.38V7.29a4.83 4.83 0 0 1-2.71-1.47Z" />
                  </svg>
                </a>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
      <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
    </>
  );
}
