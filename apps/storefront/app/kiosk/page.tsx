import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import '../assistant.css';
import './kiosk.css';
import ContactBubble from '@/components/ContactBubble';
import { getShop } from '@/lib/data/queries';
import { kioskEnabled, simulatorEnabled } from '@/lib/kiosk';
import { KIOSK_DEFAULT_LANG, KIOSK_STRINGS, type KioskKey } from '@/lib/kiosk-i18n';
import { json } from '@/lib/liquid';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'MODA Kiosk',
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: 'MODA Kiosk', statusBarStyle: 'default' },
};

/** A fixed, unzoomable screen: the kiosk is a shared touch device, not a web page. */
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#FFFFFF',
};

/**
 * /kiosk — the in-store RFID self-scan screen, sized for an 11" iPad
 * (1180 × 820 landscape, 820 × 1180 portrait) and larger touchscreens.
 * Spec: docs/architecture/rfid_self_scan_kiosk.md § 7.
 *
 * The server renders the frame in the default language; public/kiosk.js runs
 * it: tag input (HID reader, local bridge or the simulator), the product
 * screen, language switch, staff call, QR and the idle reset. The chat on the
 * right is the shop's assistant in kiosk mode (ContactBubble `kiosk`).
 */

const icon = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;

const ICON: Record<string, ReactNode> = {
  home: (
    <svg {...icon}>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" />
    </svg>
  ),
  staff: (
    <svg {...icon}>
      <circle cx="12" cy="7.5" r="3.5" />
      <path d="M5 20.5c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5" />
    </svg>
  ),
  scan: (
    <svg {...icon}>
      <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" />
      <path d="M8 12h8" />
    </svg>
  ),
  tag: (
    <svg {...icon}>
      <path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9-9-9Z" />
      <circle cx="7.5" cy="7.5" r="1.5" />
    </svg>
  ),
  ruler: (
    <svg {...icon}>
      <rect x="2.5" y="8" width="19" height="8" rx="1.5" />
      <path d="M6.5 8v3M10 8v4M13.5 8v3M17 8v4" />
    </svg>
  ),
  chat: (
    <svg {...icon}>
      <path d="M21 11.5a8.4 8.4 0 0 1-8.5 8.5 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 12.5 3a8.4 8.4 0 0 1 8.5 8.5Z" />
    </svg>
  ),
  close: (
    <svg {...icon}>
      <path d="M6 18 18 6M6 6l12 12" />
    </svg>
  ),
};

export default async function KioskPage() {
  if (!kioskEnabled()) redirect('/');
  const shop = await getShop();
  const lang = KIOSK_DEFAULT_LANG;
  const t = (k: KioskKey) => KIOSK_STRINGS[lang][k];
  const T = ({ k }: { k: KioskKey }) => <span data-k={k}>{t(k)}</span>;
  const config = {
    lang,
    strings: KIOSK_STRINGS,
    simulator: simulatorEnabled(),
    idleMs: 90_000,
    warnMs: 10_000,
  };

  return (
    <main id="MainContent" className="kiosk" data-kiosk-app="" data-state="idle" data-chat="closed" lang={lang}>
      <header className="kiosk-top">
        <div className="kiosk-brand">
          <span className="kiosk-brand__mark">{shop.name}</span>
          <span className="kiosk-reader" data-kiosk-reader="" data-status="ready" role="status">
            <span className="kiosk-reader__dot" aria-hidden="true" />
            <span data-kiosk-reader-text="">{t(config.simulator ? 'reader.sim' : 'reader.ready')}</span>
          </span>
        </div>
        <div className="kiosk-top__actions">
          {config.simulator ? (
            <button type="button" className="kiosk-btn kiosk-btn--dashed" data-kiosk-sim-open="">
              {ICON.scan}
              <T k="sim.open" />
            </button>
          ) : null}
          <div className="kiosk-lang" role="group" aria-label="Language">
            <button type="button" data-kiosk-lang="vi" aria-pressed={lang === 'vi'}>
              VI
            </button>
            <button type="button" data-kiosk-lang="en" aria-pressed={lang === 'en'}>
              EN
            </button>
          </div>
          <button type="button" className="kiosk-btn kiosk-btn--quiet" data-kiosk-home="">
            {ICON.home}
            <T k="top.home" />
          </button>
          <button type="button" className="kiosk-btn kiosk-btn--outline" data-kiosk-staff="">
            {ICON.staff}
            <T k="top.staff" />
          </button>
        </div>
      </header>

      <div className="kiosk-body">
        <section className="kiosk-stage" data-kiosk-stage="" aria-live="polite">
          {/* Idle: what to do, at a glance (spec § 7.1). */}
          <div className="kiosk-idle" data-kiosk-view="idle">
            <div className="kiosk-tray" aria-hidden="true">
              <span className="kiosk-tray__wave" />
              <span className="kiosk-tray__wave kiosk-tray__wave--2" />
              <span className="kiosk-tray__wave kiosk-tray__wave--3" />
              <span className="kiosk-tray__pad" />
              <span className="kiosk-tray__tag">
                <svg viewBox="0 0 64 80" width="64" height="80">
                  <path d="M8 6h48v68H8z" fill="#fff" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
                  <circle cx="32" cy="16" r="4" fill="none" stroke="currentColor" strokeWidth="2.5" />
                  <rect x="17" y="30" width="30" height="20" rx="2" fill="none" stroke="var(--kiosk-accent)" strokeWidth="2.5" />
                  <path d="M22 40h20M26 35v10M38 35v10" stroke="var(--kiosk-accent)" strokeWidth="2" />
                  <path d="M18 60h28M18 66h18" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                </svg>
              </span>
            </div>
            <p className="kiosk-kicker">
              <T k="idle.kicker" />
            </p>
            <h1 className="kiosk-idle__title">
              <T k="idle.title" />
            </h1>
            <p className="kiosk-idle__lead">
              <T k="idle.lead" />
            </p>
            <ol className="kiosk-steps">
              <li>
                <span className="kiosk-steps__icon">{ICON.tag}</span>
                <T k="idle.step1" />
              </li>
              <li>
                <span className="kiosk-steps__icon">{ICON.ruler}</span>
                <T k="idle.step2" />
              </li>
              <li>
                <span className="kiosk-steps__icon">{ICON.chat}</span>
                <T k="idle.step3" />
              </li>
            </ol>
            <button type="button" className="kiosk-link" data-kiosk-open-chat="">
              <T k="idle.ask" /> →
            </button>
          </div>

          <div className="kiosk-reading" data-kiosk-view="reading" hidden>
            <span className="kiosk-spinner" aria-hidden="true" />
            <T k="reading" />
          </div>

          <div className="kiosk-unknown" data-kiosk-view="unknown" hidden>
            <span className="kiosk-unknown__icon">{ICON.scan}</span>
            <h1 className="kiosk-idle__title">
              <T k="unknown.title" />
            </h1>
            <p className="kiosk-idle__lead" data-kiosk-unknown-lead="">
              {t('unknown.lead')}
            </p>
            <div className="kiosk-row">
              <button type="button" className="kiosk-btn kiosk-btn--primary" data-kiosk-retry="">
                <T k="unknown.retry" />
              </button>
              <button type="button" className="kiosk-btn kiosk-btn--outline" data-kiosk-staff="">
                {ICON.staff}
                <T k="top.staff" />
              </button>
            </div>
          </div>

          {/* The product screen (spec § 7.2), drawn by kiosk.js. */}
          <div className="kiosk-product" data-kiosk-view="product" hidden />
        </section>

        <aside className="kiosk-chat" data-kiosk-chat="">
          <button type="button" className="kiosk-chat__handle" data-kiosk-chat-toggle="" aria-expanded="false">
            <span className="kiosk-chat__grip" aria-hidden="true" />
          </button>
          <ContactBubble
            kiosk={{
              lang,
              title: t('chat.title'),
              status: t('chat.status'),
              welcome: t('chat.welcome'),
              placeholder: t('chat.placeholder'),
              disclaimer: t('chat.disclaimer'),
            }}
          />
        </aside>
      </div>

      {/* Sheets: staff call, QR, idle warning, simulator. */}
      <div className="kiosk-scrim" data-kiosk-scrim="" hidden />

      <div className="kiosk-sheet" data-kiosk-sheet="staff" role="dialog" aria-modal="true" aria-labelledby="KioskStaffTitle" hidden>
        <div className="kiosk-sheet__head">
          <h2 id="KioskStaffTitle" data-k="staff.title">
            {t('staff.title')}
          </h2>
          <button type="button" className="kiosk-icon-btn" data-kiosk-close="" aria-label={t('action.close')} data-k-label="action.close">
            {ICON.close}
          </button>
        </div>
        <div className="kiosk-reasons">
          {(['size', 'fitting_room', 'question', 'other'] as const).map((r) => {
            const key = (r === 'fitting_room' ? 'staff.fitting' : `staff.${r}`) as KioskKey;
            return (
              <button key={r} type="button" className="kiosk-reason" data-kiosk-reason={r}>
                <T k={key} />
              </button>
            );
          })}
        </div>
      </div>

      <div className="kiosk-sheet kiosk-sheet--qr" data-kiosk-sheet="qr" role="dialog" aria-modal="true" aria-labelledby="KioskQrTitle" hidden>
        <div className="kiosk-sheet__head">
          <h2 id="KioskQrTitle" data-k="qr.title">
            {t('qr.title')}
          </h2>
          <button type="button" className="kiosk-icon-btn" data-kiosk-close="" aria-label={t('action.close')} data-k-label="action.close">
            {ICON.close}
          </button>
        </div>
        <p className="kiosk-sheet__lead" data-k="qr.lead">
          {t('qr.lead')}
        </p>
        <div className="kiosk-qr" data-kiosk-qr="" />
        <p className="kiosk-qr__url" data-kiosk-qr-url="" />
      </div>

      <div className="kiosk-sheet kiosk-sheet--timeout" data-kiosk-sheet="timeout" role="alertdialog" aria-modal="true" aria-labelledby="KioskTimeoutTitle" hidden>
        <h2 id="KioskTimeoutTitle" data-k="timeout.title">
          {t('timeout.title')}
        </h2>
        <p className="kiosk-sheet__lead" data-kiosk-timeout-lead="" />
        <div className="kiosk-countdown" aria-hidden="true">
          <span data-kiosk-countdown="" />
        </div>
        <button type="button" className="kiosk-btn kiosk-btn--primary kiosk-btn--block" data-kiosk-stay="">
          <T k="timeout.stay" />
        </button>
      </div>

      {config.simulator ? (
        <>
          <div className="kiosk-sheet kiosk-sheet--sim" data-kiosk-sheet="sim" role="dialog" aria-modal="true" aria-labelledby="KioskSimTitle" hidden>
            <div className="kiosk-sheet__head">
              <div>
                <h2 id="KioskSimTitle" data-k="sim.title">
                  {t('sim.title')}
                </h2>
                <p className="kiosk-sheet__lead" data-k="sim.lead">
                  {t('sim.lead')}
                </p>
              </div>
              <button type="button" className="kiosk-icon-btn" data-kiosk-close="" aria-label={t('action.close')} data-k-label="action.close">
                {ICON.close}
              </button>
            </div>
            <div className="kiosk-sim__bar">
              <input type="search" className="kiosk-input" data-kiosk-sim-search="" placeholder={t('sim.search')} data-k-placeholder="sim.search" autoComplete="off" />
              <form className="kiosk-sim__epc" data-kiosk-sim-epc="">
                <input type="text" className="kiosk-input" name="epc" placeholder={t('sim.epc')} data-k-placeholder="sim.epc" autoComplete="off" autoCapitalize="characters" spellCheck={false} />
                <button type="submit" className="kiosk-btn kiosk-btn--outline">
                  OK
                </button>
              </form>
              <button type="button" className="kiosk-btn kiosk-btn--quiet" data-kiosk-sim-unknown="">
                <T k="sim.unknown" />
              </button>
              <button type="button" className="kiosk-btn kiosk-btn--quiet" data-kiosk-sim-clear="">
                <T k="sim.clear" />
              </button>
            </div>
            <ul className="kiosk-sim__list" data-kiosk-sim-list="" />
          </div>
        </>
      ) : null}

      <div className="kiosk-toast" data-kiosk-toast="" role="status" hidden />

      <script dangerouslySetInnerHTML={{ __html: `window.MODA_KIOSK = ${json(config)};` }} />
      <script src="/kiosk.js" defer />
    </main>
  );
}
