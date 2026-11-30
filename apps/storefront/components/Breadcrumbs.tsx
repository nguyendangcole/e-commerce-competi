import type { Article, Blog, Collection, Page, Product } from '@/lib/types';
import { currentTemplate } from '@/lib/request';

/**
 * snippets/breadcrumbs.liquid — the visible trail, rendered first inside main.
 * Nothing on the index, cart, customer and gift card routes. A product with no
 * collection (or the 'frontpage' one) gets a generic "Sản phẩm" level. Keep in
 * step with the BreadcrumbList JSON-LD in StructuredData.
 */
export default async function Breadcrumbs({
  product,
  collection,
  article,
  blog,
  page,
}: {
  product?: Product | null;
  collection?: Collection | null;
  article?: Article | null;
  blog?: Blog | null;
  page?: Page | null;
}) {
  const template = await currentTemplate();
  let show = !!(product || collection || article || blog || page);
  if (template.includes('search') || template.includes('list-collections')) show = true;
  if (['index', 'cart', 'customers', 'gift_card'].some((t) => template.includes(t))) show = false;
  if (!show) return null;

  const collTitle = collection?.handle === 'all' ? 'Tất cả sản phẩm' : collection?.title;
  const hasColl = !!collection && collection.handle !== 'frontpage';
  const current = (title: string | undefined) => (
    <li className="breadcrumbs__item">
      <span aria-current="page">{title}</span>
    </li>
  );

  return (
    <nav className="breadcrumbs" aria-label="Đường dẫn">
      <ol className="page-container breadcrumbs__list">
        <li className="breadcrumbs__item">
          <a href="/">Trang chủ</a>
        </li>
        {product ? (
          <>
            {hasColl ? (
              <li className="breadcrumbs__item">
                <a href={collection!.url}>{collTitle}</a>
              </li>
            ) : (
              <li className="breadcrumbs__item">
                <a href="/collections/all">Sản phẩm</a>
              </li>
            )}
            {current(product.title)}
          </>
        ) : article ? (
          <>
            <li className="breadcrumbs__item">
              <a href={blog?.url}>{blog?.title}</a>
            </li>
            {current(article.title)}
          </>
        ) : collection ? (
          current(collTitle)
        ) : blog ? (
          current(blog.title)
        ) : page ? (
          current(page.title)
        ) : template.includes('list-collections') ? (
          current('Bộ sưu tập')
        ) : (
          current('Kết quả tìm kiếm')
        )}
      </ol>
    </nav>
  );
}
