import type { ReactNode } from 'react';
import '../assistant.css';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import DrawerCart from '@/components/DrawerCart';
import QuickView from '@/components/QuickView';
import PromoPopup from '@/components/PromoPopup';
import ContactBubble from '@/components/ContactBubble';
import { getSettings } from '@/lib/data/queries';
import { getCart } from '@/lib/cart';
import { currentCustomer } from '@/lib/auth';
import { currentPath } from '@/lib/request';

/** The storefront chrome from layout/theme.liquid, around every store page. */
export default async function StoreLayout({ children }: { children: ReactNode }) {
  const [settings, cart, customer, path] = await Promise.all([getSettings(), getCart(), currentCustomer(), currentPath()]);
  return (
    <>
      <Header cart={cart} customer={customer} />

      <main id="MainContent" role="main">
        {/* Each page renders <Breadcrumbs> first — it needs the page's product/collection/article. */}
        {children}
      </main>

      <Footer />
      <DrawerCart cart={cart} />
      {settings.show_quick_view !== false ? <QuickView /> : null}
      <PromoPopup />

      {/* /assistant renders the same chat inside the page; one chat root per page. */}
      {path === '/assistant' ? null : <ContactBubble />}

      {settings.show_back_to_top !== false ? (
        <button type="button" className="to-top" data-to-top="" aria-label="Lên đầu trang" hidden>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 19V5M5 12l7-7 7 7" />
          </svg>
        </button>
      ) : null}
    </>
  );
}
