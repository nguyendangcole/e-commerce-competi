import type { ReactNode } from 'react';
import './theme.css';
import { getShop, getSettings } from '@/lib/data/queries';
import { liquidTemplate } from '@/components/chrome/liquid';
import { json } from '@/lib/liquid';
import StaticBody from '@/components/StaticBody';

/**
 * layout/theme.liquid — the document shell. The storefront chrome (header,
 * footer, drawers) is in app/(store)/layout.tsx so checkout can use its own.
 */
export const dynamic = 'force-dynamic';

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [shop, settings, template] = await Promise.all([getShop(), getSettings(), liquidTemplate()]);

  const fontHeading = settings.font_heading || 'Inter';
  const fontBody = settings.font_body || 'Inter';
  const googleFonts =
    `https://fonts.googleapis.com/css2?family=${fontHeading.replace(/ /g, '+')}:wght@400;500;600;700` +
    (fontBody !== fontHeading ? `&family=${fontBody.replace(/ /g, '+')}:wght@400;500;600` : '') +
    '&display=swap';

  // Design tokens — every rule in theme.css reads these variables.
  const tokens = `:root {
      --color-bg: ${settings.color_background || '#FFFFFF'};
      --color-text: ${settings.color_text || '#111111'};
      --color-border: ${settings.color_border || '#E5E7EB'};
      --color-surface: ${settings.color_surface || '#F6F5F2'};
      --color-accent: ${settings.color_accent || '#E11D48'};
      --font-heading: '${fontHeading}', 'Helvetica Neue', Arial, sans-serif;
      --font-body: '${fontBody}', 'Helvetica Neue', Arial, sans-serif;
      --hero-ratio-desktop: ${settings.hero_desktop_ratio || '16 / 7'};
    }`;

  // Scroll reveal opts in before first paint; skipped for reduced motion and back/forward loads.
  const reveal =
    "(function(){if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches){return;}var back=false;try{var n=performance.getEntriesByType&&performance.getEntriesByType('navigation')[0];back=n?n.type==='back_forward':!!(performance.navigation&&performance.navigation.type===2);}catch(e){}if(!back){document.documentElement.classList.add('reveal-ready');}})();";

  // The docked assistant (public/assistant.js) makes room before first paint, so pages don't shift.
  // Not on /assistant, where the chat is part of the page.
  const assistantDock =
    "try{var s=JSON.parse(localStorage.getItem('moda:assistant:ui'));if(s&&s.docked&&location.pathname!=='/assistant'&&window.matchMedia('(min-width: 1280px)').matches){document.documentElement.classList.add('assistant-docked');}}catch(e){}";

  const themeSettings = `window.theme = window.theme || {};
    window.theme.settings = {
      moneyFormat: ${json(shop.money_format)},
      freeShippingThreshold: (parseInt(${json(String(settings.free_shipping_threshold ?? '0'))}, 10) || 0) * 100,
      freeShippingBarEnabled: ${settings.enable_free_shipping_bar !== false},
      cartDrawerEnabled: ${settings.enable_cart_drawer !== false}
    };`;

  return (
    <html lang="vi" suppressHydrationWarning>
      <head>
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        {/* No automatic tap-to-call: a scammer's number quoted in the chat must not become a link (explicit tel: links still work). */}
        <meta name="format-detection" content="telephone=no" />
        {settings.favicon ? <link rel="shortcut icon" href={settings.favicon} type="image/png" /> : null}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href={googleFonts} rel="stylesheet" />
        <style dangerouslySetInnerHTML={{ __html: tokens }} />
        {settings.enable_scroll_animation !== false ? <script dangerouslySetInnerHTML={{ __html: reveal }} /> : null}
        <script dangerouslySetInnerHTML={{ __html: assistantDock }} />
      </head>
      <StaticBody className={`template-${template.replace(/\./g, '-')}`}>
        <a className="skip-link" href="#MainContent">Chuyển đến nội dung chính</a>
        {children}
        <script dangerouslySetInnerHTML={{ __html: themeSettings }} />
        {/* Deferred: still runs before DOMContentLoaded, so snippet scripts that wait for it find theme.* ready. */}
        <script src="/theme.js" defer />
      </StaticBody>
    </html>
  );
}
