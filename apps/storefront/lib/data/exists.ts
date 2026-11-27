import { getCatalog } from './catalog';

/**
 * Does the object behind a storefront URL exist? Asked by middleware.ts so a
 * missing product/collection/page/article is answered with the server-rendered
 * 404 (see the note there) instead of a page that calls notFound().
 * Returns null for paths it does not judge.
 */
export async function storefrontObjectExists(pathname: string): Promise<boolean | null> {
  const parts = pathname.split('/').filter(Boolean).map((p) => {
    try {
      return decodeURIComponent(p);
    } catch {
      return p;
    }
  });
  const [root, a, b, c] = parts;
  if (!a) return null;
  const { products, collections, pages, blogs, articles } = await getCatalog();
  const product = (h: string) => products.some((p) => p.handle === h);
  const collection = (h: string) => h === 'all' || collections.some((x) => x.handle === h);
  const blog = (h: string) => blogs.some((x) => x.handle === h);

  switch (root) {
    case 'products':
      return parts.length === 2 ? product(a) : false;
    case 'collections':
      if (b === 'products') return parts.length === 4 && collection(a) && product(c!);
      // /collections/<h>[/<tag+tag>] — a second tag segment is not a Haravan URL.
      return parts.length <= 3 && collection(a);
    case 'pages':
      return parts.length === 2 && pages.some((p) => p.handle === a);
    case 'blogs':
      if (!blog(a)) return false;
      if (!b) return true;
      if (b === 'tagged') return parts.length === 4;
      return parts.length === 3 && articles.some((x) => x.blog_handle === a && x.handle === b);
    default:
      return null;
  }
}
