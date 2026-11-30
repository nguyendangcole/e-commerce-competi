import type { ReactNode } from 'react';
import './checkout.css';
import { getSettings, getShop } from '@/lib/data/queries';
import { imgUrl } from '@/lib/liquid';

/**
 * Checkout chrome: logo home and a way back to the cart, nothing else (no
 * header menus, drawers or popups competing with the form). The document
 * shell, fonts, tokens and theme.js come from app/layout.tsx.
 */
export default async function CheckoutLayout({ children }: { children: ReactNode }) {
  const [shop, settings] = await Promise.all([getShop(), getSettings()]);
  const logo = settings.show_logo === false ? null : settings.logo;
  const logoW = settings.logo_max_width || '140';

  return (
    <>
      <header className="checkout-header">
        <div className="page-container checkout-header__inner">
          <a href="/" className="checkout-header__logo" aria-label={`${shop.name} — Trang chủ`}>
            {logo ? (
              <img src={imgUrl(logo, 'grande')} alt={shop.name} width={logoW} style={{ maxWidth: `${logoW}px` }} loading="eager" />
            ) : (
              <span className="site-header__wordmark">{shop.name}</span>
            )}
          </a>
          <a className="account-link" href="/cart">Giỏ hàng</a>
        </div>
      </header>

      <main id="MainContent" role="main">
        {children}
      </main>
    </>
  );
}
