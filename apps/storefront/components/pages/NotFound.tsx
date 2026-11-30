import { getSettings } from '@/lib/data/queries';
import { json } from '@/lib/liquid';
import WishlistGrid from '@/components/WishlistGrid';

/**
 * templates/404.liquid — not-found message, plus the wishlist fallback: on the
 * configured wishlist URL the inline script swaps the message for the grid.
 */
export default async function NotFoundTemplate() {
  const settings = await getSettings();
  const wishlistPath: string = settings.wishlist_url || '/pages/wishlist';
  const script = `
  (function () {
    'use strict';
    var target = ${json(wishlistPath)};

    function normalise(path) {
      return String(path || '').split('?')[0].replace(/\\/+$/, '').toLowerCase();
    }
    if (normalise(window.location.pathname) !== normalise(target)) return;

    function boot() {
      var message = document.querySelector('[data-404-message]');
      var wishlist = document.querySelector('[data-404-wishlist]');
      if (!wishlist) return;
      if (message) message.style.display = 'none';
      wishlist.style.display = '';
      if (window.theme && theme.wishlistGrid) theme.wishlistGrid.render();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
  })();
`;

  return (
    <>
      <section className="page-container section-pad" data-404-message="" style={{ maxWidth: '560px', textAlign: 'center' }}>
        <p style={{ fontFamily: 'var(--font-heading)', fontSize: '4.5rem', fontWeight: 700, margin: 0, opacity: 0.12, lineHeight: 1 }}>404</p>
        <h1 className="section-title" style={{ margin: '0.5rem 0 0.75rem' }}>Không tìm thấy trang</h1>
        <p style={{ opacity: 0.6, margin: '0 0 1.75rem' }}>Trang bạn tìm không tồn tại hoặc đã được chuyển đi.</p>
        <a className="btn btn--primary" href="/collections/all">Tiếp tục mua sắm</a>
      </section>

      <div className="page-container section-pad wishlist-page" data-404-wishlist="" style={{ display: 'none' }}>
        <h1 className="section-title">Danh sách yêu thích</h1>
        <WishlistGrid active={false} />
      </div>

      <script dangerouslySetInnerHTML={{ __html: script }} />
    </>
  );
}
