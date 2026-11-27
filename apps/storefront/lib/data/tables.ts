/**
 * Raw database rows (supabase/schema.sql) → the Haravan-shaped Catalog.
 * Both data sources — the bundled seed JSON and Supabase — produce these rows,
 * so there is exactly one mapping and the two modes cannot drift apart.
 */
import type { Article, Blog, Catalog, Collection, Image, Link, LinkList, Page, Product, Shop, Variant } from '../types';
import { DEFAULT_MONEY_FORMAT, handleize, stripHtml, truncatewords } from '../liquid';

export interface ProductRow {
  id: number; handle: string; title: string; description: string; summary: string; vendor: string;
  product_type: string; tags: string[]; options: string[]; seo_title: string | null;
  seo_description: string | null; published: boolean; created_at: string;
}
export interface ProductImageRow { id: number; product_id: number; src: string; alt: string | null; position: number }
export interface VariantRow {
  id: number; product_id: number; position: number; option1: string | null; option2: string | null;
  option3: string | null; sku: string | null; barcode: string | null; price: number; compare_at_price: number;
  inventory_quantity: number; inventory_management: string | null; inventory_policy: 'deny' | 'continue';
  requires_shipping: boolean; weight: number; image_id: number | null;
}
export interface CollectionRow {
  id: number; handle: string; title: string; description: string; image_url: string | null;
  sort_order: string; rule_tags: string[] | null; published: boolean;
}
export interface CollectionProductRow { collection_id: number; product_id: number; position: number }
export interface MenuRow { handle: string; title: string }
export interface MenuLinkRow { id: number; menu_handle: string; parent_id: number | null; title: string; url: string; position: number }
export interface PageRow { id: number; handle: string; title: string; content: string; template_suffix: string | null; published: boolean }
export interface BlogRow { id: number; handle: string; title: string; comments_enabled: boolean }
export interface ArticleRow {
  id: number; blog_id: number; handle: string; title: string; author: string; content: string; excerpt: string;
  image_url: string | null; tags: string[]; published: boolean; published_at: string;
}
export interface SettingRow { key: string; value: any }

export interface Tables {
  store_settings: SettingRow[];
  products: ProductRow[];
  product_images: ProductImageRow[];
  variants: VariantRow[];
  collections: CollectionRow[];
  collection_products: CollectionProductRow[];
  menus: MenuRow[];
  menu_links: MenuLinkRow[];
  pages: PageRow[];
  blogs: BlogRow[];
  articles: ArticleRow[];
  /** Published comment counts per article id (optional). */
  comment_counts?: Record<number, number>;
}

/** VND in the database → Haravan subunits in the storefront. */
const sub = (vnd: number | null | undefined) => Math.round(Number(vnd) || 0) * 100;

export function mapProduct(p: ProductRow, imageRows: ProductImageRow[], variantRows: VariantRow[], collectionHandles: string[]): Product {
  const images: Image[] = imageRows
    .filter((i) => i.product_id === p.id)
    .sort((a, b) => a.position - b.position)
    .map((i) => ({ id: i.id, src: i.src, alt: i.alt, position: i.position, variant_ids: [] }));

  const variants: Variant[] = variantRows
    .filter((v) => v.product_id === p.id)
    .sort((a, b) => a.position - b.position)
    .map((v) => {
      const options = [v.option1, v.option2, v.option3].filter((o): o is string => !!o);
      const image = v.image_id ? images.find((i) => i.id === v.image_id) ?? null : null;
      if (image) image.variant_ids!.push(v.id);
      const tracked = !!v.inventory_management;
      return {
        id: v.id,
        product_id: p.id,
        title: options.length ? options.join(' / ') : 'Default Title',
        option1: v.option1,
        option2: v.option2,
        option3: v.option3,
        options,
        sku: v.sku,
        barcode: v.barcode,
        price: sub(v.price),
        compare_at_price: sub(v.compare_at_price),
        available: !tracked || v.inventory_policy === 'continue' || v.inventory_quantity > 0,
        inventory_quantity: v.inventory_quantity,
        inventory_management: v.inventory_management,
        inventory_policy: v.inventory_policy,
        requires_shipping: v.requires_shipping,
        weight: v.weight,
        image,
        featured_image: image,
      };
    });

  const prices = variants.map((v) => v.price);
  const compares = variants.map((v) => v.compare_at_price);
  const firstAvailable = variants.find((v) => v.available) ?? variants[0];

  return {
    id: p.id,
    handle: p.handle,
    title: p.title,
    url: `/products/${p.handle}`,
    description: p.description || '',
    summary: p.summary || stripHtml(p.description).slice(0, 200),
    vendor: p.vendor || '',
    type: p.product_type || '',
    tags: p.tags || [],
    options: p.options?.length ? p.options : ['Title'],
    variants,
    images,
    featured_image: images[0] ?? null,
    // Haravan reports the product price as the cheapest variant's.
    price: prices.length ? Math.min(...prices) : 0,
    price_min: prices.length ? Math.min(...prices) : 0,
    price_max: prices.length ? Math.max(...prices) : 0,
    price_varies: new Set(prices).size > 1,
    compare_at_price: firstAvailable ? Math.max(firstAvailable.compare_at_price, 0) : 0,
    compare_at_price_min: compares.length ? Math.min(...compares) : 0,
    compare_at_price_max: compares.length ? Math.max(...compares) : 0,
    available: variants.some((v) => v.available),
    collection_handles: collectionHandles,
    seo_title: p.seo_title,
    seo_description: p.seo_description,
    published: p.published,
    created_at: p.created_at,
  };
}

function buildLinks(rows: MenuLinkRow[], menu: string, parent: number | null): Link[] {
  return rows
    .filter((l) => l.menu_handle === menu && (l.parent_id ?? null) === parent)
    .sort((a, b) => a.position - b.position)
    .map((l) => ({ title: l.title, url: l.url, links: buildLinks(rows, menu, l.id) }));
}

export function tablesToCatalog(t: Tables): Catalog {
  const shopRow = t.store_settings.find((s) => s.key === 'shop')?.value ?? {};
  const settings = t.store_settings.find((s) => s.key === 'theme')?.value ?? {};
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/$/, '');

  const shop: Shop = {
    name: shopRow.name || 'MODA',
    description: shopRow.description || '',
    url: siteUrl,
    domain: siteUrl.replace(/^https?:\/\//, ''),
    email: shopRow.email || '',
    phone: shopRow.phone || '',
    address: shopRow.address || '',
    currency: shopRow.currency || 'VND',
    money_format: shopRow.money_format || DEFAULT_MONEY_FORMAT,
    money_with_currency_format: shopRow.money_with_currency_format || `${DEFAULT_MONEY_FORMAT} VND`,
  };

  const publishedProducts = t.products.filter((p) => p.published);
  const collectionRows = t.collections.filter((c) => c.published);

  // Membership: manual rows first, then automated rule_tags matches.
  const membership = new Map<number, number[]>();
  for (const c of collectionRows) {
    const manual = t.collection_products
      .filter((cp) => cp.collection_id === c.id)
      .sort((a, b) => a.position - b.position)
      .map((cp) => cp.product_id);
    const ruleTags = (c.rule_tags ?? []).map((x) => handleize(x));
    const automated = ruleTags.length
      ? publishedProducts.filter((p) => p.tags.some((tag) => ruleTags.includes(handleize(tag)))).map((p) => p.id)
      : [];
    membership.set(c.id, [...new Set([...manual, ...automated])]);
  }

  const handlesByProduct = new Map<number, string[]>();
  for (const c of collectionRows) {
    for (const pid of membership.get(c.id) ?? []) {
      handlesByProduct.set(pid, [...(handlesByProduct.get(pid) ?? []), c.handle]);
    }
  }

  const products = publishedProducts.map((p) => mapProduct(p, t.product_images, t.variants, handlesByProduct.get(p.id) ?? []));
  const productById = new Map(products.map((p) => [p.id, p]));

  const collections: Collection[] = collectionRows.map((c) => {
    const handles = (membership.get(c.id) ?? []).map((id) => productById.get(id)?.handle).filter((h): h is string => !!h);
    return {
      id: c.id,
      handle: c.handle,
      title: c.title,
      url: `/collections/${c.handle}`,
      description: c.description || '',
      image: c.image_url ? { src: c.image_url, alt: c.title } : null,
      sort_order: c.sort_order || 'manual',
      products_count: handles.length,
      product_handles: handles,
    };
  });

  const linklists: LinkList[] = t.menus.map((m) => ({ handle: m.handle, title: m.title, links: buildLinks(t.menu_links, m.handle, null) }));

  const blogs: Blog[] = t.blogs.map((b) => {
    const tags = new Set<string>();
    t.articles.filter((a) => a.blog_id === b.id && a.published).forEach((a) => a.tags.forEach((x) => tags.add(x)));
    return { id: b.id, handle: b.handle, title: b.title, url: `/blogs/${b.handle}`, comments_enabled: b.comments_enabled, all_tags: [...tags] };
  });

  const articles: Article[] = t.articles
    .filter((a) => a.published)
    .map((a) => {
      const blog = t.blogs.find((b) => b.id === a.blog_id)!;
      return {
        id: a.id,
        handle: a.handle,
        blog_handle: blog.handle,
        title: a.title,
        url: `/blogs/${blog.handle}/${a.handle}`,
        author: a.author,
        content: a.content,
        excerpt: a.excerpt || truncatewords(stripHtml(a.content), 40),
        image: a.image_url ? { src: a.image_url, alt: a.title } : null,
        tags: a.tags || [],
        published_at: a.published_at,
        comments_count: t.comment_counts?.[a.id] ?? 0,
      };
    })
    .sort((x, y) => (x.published_at < y.published_at ? 1 : -1));

  const pages: Page[] = t.pages
    .filter((p) => p.published)
    .map((p) => ({ id: p.id, handle: p.handle, title: p.title, url: `/pages/${p.handle}`, content: p.content, template_suffix: p.template_suffix }));

  return { shop, settings, products, collections, linklists, blogs, articles, pages };
}
