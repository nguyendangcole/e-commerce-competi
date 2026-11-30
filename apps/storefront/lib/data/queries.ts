import 'server-only';
import type { Article, Blog, Collection, LinkList, Page, Product } from '../types';
import { handleize, stripHtml } from '../liquid';
import { getCatalog } from './catalog';

/**
 * Catalogue queries — the equivalents of the Liquid globals the theme reads
 * (all_products[h], collections[h], linklists[h], blogs[h], pages[h]) plus
 * Haravan's collection filtering, sorting, pagination and search.
 */

export async function getShop() {
  return (await getCatalog()).shop;
}

export async function getSettings() {
  return (await getCatalog()).settings;
}

export async function getProduct(handle: string | null | undefined): Promise<Product | null> {
  if (!handle) return null;
  return (await getCatalog()).products.find((p) => p.handle === handle) ?? null;
}

export async function getProductsByHandles(handles: string[]): Promise<Product[]> {
  const { products } = await getCatalog();
  return handles.map((h) => products.find((p) => p.handle === h)).filter((p): p is Product => !!p);
}

export async function getVariant(variantId: number) {
  const { products } = await getCatalog();
  for (const product of products) {
    const variant = product.variants.find((v) => v.id === variantId);
    if (variant) return { product, variant };
  }
  return null;
}

/** `collections[handle]`. 'all' is Haravan's built-in catch-all collection. */
export async function getCollection(handle: string | null | undefined): Promise<Collection | null> {
  if (!handle) return null;
  const { collections, products } = await getCatalog();
  if (handle === 'all') {
    return {
      id: 0,
      handle: 'all',
      title: 'Tất cả sản phẩm',
      url: '/collections/all',
      description: '',
      image: null,
      sort_order: 'created-descending',
      products_count: products.length,
      product_handles: products.map((p) => p.handle),
    };
  }
  return collections.find((c) => c.handle === handle) ?? null;
}

export async function getCollections(): Promise<Collection[]> {
  return (await getCatalog()).collections;
}

/** The first N products of a collection in its default order (`collection.products`). */
export async function getCollectionProducts(handle: string | null | undefined, limit?: number): Promise<Product[]> {
  const collection = await getCollection(handle);
  if (!collection) return [];
  const products = await getProductsByHandles(collection.product_handles);
  const sorted = sortProducts(products, collection.sort_order, collection);
  return limit ? sorted.slice(0, limit) : sorted;
}

export const SORT_OPTIONS = [
  ['manual', 'Nổi bật'],
  ['best-selling', 'Bán chạy'],
  ['price-ascending', 'Giá: thấp đến cao'],
  ['price-descending', 'Giá: cao đến thấp'],
  ['created-descending', 'Mới nhất'],
  ['title-ascending', 'Tên: A–Z'],
] as const;

export function sortProducts(products: Product[], sortBy: string, collection?: Collection | null): Product[] {
  const list = [...products];
  const manualIndex = (p: Product) => collection?.product_handles.indexOf(p.handle) ?? 0;
  const bestSeller = (p: Product) => (p.tags.some((t) => ['best-seller', 'best seller'].includes(t.toLowerCase())) ? 0 : 1);
  switch (sortBy) {
    case 'price-ascending':
      return list.sort((a, b) => a.price - b.price);
    case 'price-descending':
      return list.sort((a, b) => b.price - a.price);
    case 'title-ascending':
      return list.sort((a, b) => a.title.localeCompare(b.title, 'vi'));
    case 'title-descending':
      return list.sort((a, b) => b.title.localeCompare(a.title, 'vi'));
    case 'created-descending':
      return list.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
    case 'created-ascending':
      return list.sort((a, b) => (a.created_at > b.created_at ? 1 : -1));
    case 'best-selling':
      return list.sort((a, b) => bestSeller(a) - bestSeller(b) || manualIndex(a) - manualIndex(b));
    default:
      return list.sort((a, b) => manualIndex(a) - manualIndex(b));
  }
}

export interface Paginate {
  current_page: number;
  current_offset: number;
  page_size: number;
  items: number;
  pages: number;
  previous: { url: string } | null;
  next: { url: string } | null;
  parts: { title: string; url: string | null; is_link: boolean }[];
}

/** `{% paginate %}` — same shape as the Liquid paginate object, with Haravan's ellipsis parts. */
export function paginate(total: number, page: number, perPage: number, urlForPage: (n: number) => string): Paginate {
  const pages = Math.max(1, Math.ceil(total / perPage));
  const current = Math.min(Math.max(1, page), pages);
  const parts: Paginate['parts'] = [];
  const window = 2;
  let last = 0;
  for (let n = 1; n <= pages; n++) {
    if (n === 1 || n === pages || Math.abs(n - current) <= window) {
      if (last && n - last > 1) parts.push({ title: '…', url: null, is_link: false });
      parts.push(n === current ? { title: String(n), url: null, is_link: false } : { title: String(n), url: urlForPage(n), is_link: true });
      last = n;
    }
  }
  return {
    current_page: current,
    current_offset: (current - 1) * perPage,
    page_size: perPage,
    items: total,
    pages,
    previous: current > 1 ? { url: urlForPage(current - 1) } : null,
    next: current < pages ? { url: urlForPage(current + 1) } : null,
    parts,
  };
}

/** Append/replace ?page=n on a path that may already carry a query string. */
export function withPage(base: string, n: number): string {
  const [p, q = ''] = base.split('?');
  const params = new URLSearchParams(q);
  if (n <= 1) params.delete('page');
  else params.set('page', String(n));
  const s = params.toString();
  return s ? `${p}?${s}` : p;
}

export interface CollectionView {
  collection: Collection;
  /** `collection.all_tags` — every tag in the collection, unfiltered. */
  all_tags: string[];
  /** `current_tags` — tags from the URL, in the order given. */
  current_tags: string[];
  sort_by: string;
  products: Product[];
  paginate: Paginate;
}

/**
 * /collections/<handle>[/<tag>+<tag>]?sort_by=&page= — Haravan's tag URLs
 * INTERSECT (HANDOVER 3.9 correction), matched on the handleized tag.
 */
export async function getCollectionView(
  handle: string,
  opts: { tagPath?: string; sortBy?: string | null; page?: number; perPage?: number }
): Promise<CollectionView | null> {
  const collection = await getCollection(handle);
  if (!collection) return null;
  const members = await getProductsByHandles(collection.product_handles);

  const allTags = [...new Set(members.flatMap((p) => p.tags))].sort((a, b) => a.localeCompare(b, 'vi'));
  const tagHandles = (opts.tagPath ?? '')
    // Next hands route params over still percent-encoded, '+' included.
    .split(/\+|%2B/i)
    .map((t) => {
      try {
        return handleize(decodeURIComponent(t));
      } catch {
        return handleize(t);
      }
    })
    .filter(Boolean);
  const currentTags = tagHandles.map((h) => allTags.find((t) => handleize(t) === h) ?? h);

  const filtered = tagHandles.length
    ? members.filter((p) => {
        const own = new Set(p.tags.map((t) => handleize(t)));
        return tagHandles.every((h) => own.has(h));
      })
    : members;

  const sortBy = opts.sortBy || collection.sort_order || 'manual';
  const sorted = sortProducts(filtered, sortBy, collection);
  const perPage = opts.perPage ?? 24;
  const base = `/collections/${collection.handle}${tagHandles.length ? '/' + tagHandles.join('+') : ''}${opts.sortBy ? `?sort_by=${opts.sortBy}` : ''}`;
  const pg = paginate(sorted.length, opts.page ?? 1, perPage, (n) => withPage(base, n));

  return {
    collection: { ...collection, products_count: sorted.length },
    all_tags: allTags,
    current_tags: currentTags,
    sort_by: sortBy,
    products: sorted.slice(pg.current_offset, pg.current_offset + perPage),
    paginate: pg,
  };
}

export type SearchResult = (Product & { object_type: 'product' }) | (Article & { object_type: 'article' }) | (Page & { object_type: 'page' });

/**
 * /search?q=&type= — accent-insensitive, every word must match. Like the
 * original Haravan store, the default is products matched on title, vendor,
 * type, tags and SKU (not description text, which made almost any short
 * query match everything). Articles and pages are searched only when asked
 * for with type=article / type=page.
 */
export async function search(query: string, type?: string | null) {
  const { products, articles, pages } = await getCatalog();
  const terms = handleize(query).split('-').filter(Boolean);
  if (!terms.length) return { performed: false, terms: query, results: [] as SearchResult[] };

  const matches = (haystack: string) => {
    const words = new Set(handleize(haystack).split('-'));
    const joined = handleize(haystack);
    // Whole words, or a prefix of the last word typed ("shi" → "shirt").
    return terms.every((t, i) => words.has(t) || (i === terms.length - 1 && joined.split('-').some((w) => w.startsWith(t))));
  };
  const results: SearchResult[] = [];
  const kind = type || 'product';
  if (kind === 'product') {
    for (const p of products) {
      const text = [p.title, p.vendor, p.type, p.tags.join(' '), p.variants.map((v) => v.sku).join(' ')].join(' ');
      if (matches(text)) results.push({ ...p, object_type: 'product' });
    }
  }
  if (kind === 'article') {
    for (const a of articles) if (matches(`${a.title} ${a.tags.join(' ')} ${stripHtml(a.content)}`)) results.push({ ...a, object_type: 'article' });
  }
  if (kind === 'page') {
    for (const p of pages) if (matches(`${p.title} ${stripHtml(p.content)}`)) results.push({ ...p, object_type: 'page' });
  }
  // Title hits first.
  results.sort((a, b) => Number(!matches(a.title)) - Number(!matches(b.title)));
  return { performed: true, terms: query, results };
}

export async function getLinklist(handle: string | null | undefined): Promise<LinkList | null> {
  if (!handle) return null;
  return (await getCatalog()).linklists.find((l) => l.handle === handle) ?? null;
}

export async function getPage(handle: string): Promise<Page | null> {
  return (await getCatalog()).pages.find((p) => p.handle === handle) ?? null;
}

export async function getBlog(handle: string | null | undefined): Promise<Blog | null> {
  if (!handle) return null;
  return (await getCatalog()).blogs.find((b) => b.handle === handle) ?? null;
}

export async function getArticles(blogHandle: string, tag?: string | null): Promise<Article[]> {
  const { articles } = await getCatalog();
  return articles.filter((a) => a.blog_handle === blogHandle && (!tag || a.tags.some((t) => t === tag || handleize(t) === handleize(tag))));
}

export async function getArticle(blogHandle: string, handle: string): Promise<Article | null> {
  const { articles } = await getCatalog();
  return articles.find((a) => a.blog_handle === blogHandle && a.handle === handle) ?? null;
}

/** Liquid's `pages` global. */
export async function getPages(): Promise<Page[]> {
  return (await getCatalog()).pages;
}
