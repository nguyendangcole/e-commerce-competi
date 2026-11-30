import type { Page } from '@/lib/types';
import { isBlank } from '@/lib/liquid';
import WishlistGrid from '@/components/WishlistGrid';

/** templates/page.wishlist.liquid — the wishlist page; the grid itself is client-rendered. */
export default async function PageWishlist({ page }: { page: Page }) {
  return (
    <div className="page-container section-pad wishlist-page">
      <h1 className="section-title">{page.title || 'Danh sách yêu thích'}</h1>
      {!isBlank(page.content) ? <div className="rte wishlist-page__intro" dangerouslySetInnerHTML={{ __html: page.content }} /> : null}
      <WishlistGrid active />
    </div>
  );
}
