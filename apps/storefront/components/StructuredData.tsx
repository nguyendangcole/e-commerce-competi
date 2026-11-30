import type { Article, Blog, Collection, Page, Product } from '@/lib/types';
import { getSettings, getShop } from '@/lib/data/queries';
import { canonicalUrl, currentTemplate } from '@/lib/request';
import { date, imgUrl, isBlank, json, stripHtml, truncate } from '@/lib/liquid';

/** Haravan's img_url is protocol-relative ("https:" was prefixed); ours is usually absolute already. */
function absoluteImage(src: string): string {
  return src.startsWith('//') ? `https:${src}` : src;
}

function plain(html: string | null | undefined, n: number): string {
  return truncate(stripHtml(html).replace(/\r?\n/g, ''), n);
}

function LdJson({ data }: { data: unknown }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json(data) }} />;
}

/**
 * snippets/structured-data.liquid — JSON-LD for Google rich results: Product,
 * BlogPosting, BreadcrumbList (mirrors the visible trail), and Organization +
 * WebSite on the home page. Prices are in major units here, and the origin is
 * forced to https from canonicalUrl(), exactly as the snippet did.
 */
export default async function StructuredData({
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
  const [shop, settings, template, canonical] = await Promise.all([getShop(), getSettings(), currentTemplate(), canonicalUrl()]);
  const origin = `https://${canonical.split('//')[1]?.split('/')[0] ?? ''}`;
  const out: unknown[] = [];

  if (product) {
    const offers = product.variants.map((variant) => ({
      '@type': 'Offer',
      ...(isBlank(variant.sku) ? {} : { sku: variant.sku }),
      ...(variant.title.includes('Default') ? {} : { name: variant.title }),
      price: String(Math.floor(variant.price / 100)),
      priceCurrency: shop.currency || 'VND',
      availability: `https://schema.org/${variant.available ? 'InStock' : 'OutOfStock'}`,
      url: `${origin}${product.url}?variant=${variant.id}`,
    }));
    out.push({
      '@context': 'https://schema.org/',
      '@type': 'Product',
      name: product.title,
      url: canonical,
      ...(product.images.length > 0 ? { image: product.images.slice(0, 5).map((i) => absoluteImage(imgUrl(i, '1024x1024'))) } : {}),
      ...(isBlank(product.description) ? {} : { description: plain(product.description, 500) }),
      ...(isBlank(product.vendor) ? {} : { brand: { '@type': 'Brand', name: product.vendor } }),
      offers,
    });
  }

  if (article) {
    out.push({
      '@context': 'https://schema.org/',
      '@type': 'BlogPosting',
      headline: article.title,
      url: canonical,
      mainEntityOfPage: { '@type': 'WebPage', '@id': canonical },
      datePublished: date(article.published_at, '%Y-%m-%dT%H:%M:%SZ'),
      ...(article.image ? { image: [absoluteImage(imgUrl(article.image, '1024x1024'))] } : {}),
      ...(isBlank(article.author) ? {} : { author: { '@type': 'Person', name: article.author } }),
      publisher: { '@type': 'Organization', name: shop.name },
      description: plain(article.excerpt || article.content, 300),
    });
  }

  // Breadcrumb trail — the frontpage collection is skipped, being the first crumb already.
  if (product || collection || article || blog || page) {
    const collTitle = collection?.handle === 'all' ? 'Tất cả sản phẩm' : collection?.title;
    const hasColl = !!collection && collection.handle !== 'frontpage';
    const crumb = (position: number, name: unknown, item: string) => ({ '@type': 'ListItem', position, name: name ?? null, item });
    const items = [crumb(1, 'Trang chủ', `${origin}/`)];
    if (product) {
      if (hasColl) items.push(crumb(2, collTitle, `${origin}${collection!.url}`));
      else items.push(crumb(2, 'Sản phẩm', `${origin}/collections/all`));
      items.push(crumb(3, product.title, canonical));
    } else if (article) {
      items.push(crumb(2, blog?.title, `${origin}${blog?.url ?? ''}`), crumb(3, article.title, canonical));
    } else if (collection) {
      items.push(crumb(2, collTitle, canonical));
    } else if (blog) {
      items.push(crumb(2, blog.title, canonical));
    } else if (page) {
      items.push(crumb(2, page.title, canonical));
    }
    out.push({ '@context': 'https://schema.org/', '@type': 'BreadcrumbList', itemListElement: items });
  }

  if (template.includes('index')) {
    const social = [settings.social_facebook, settings.social_instagram, settings.social_tiktok].filter((s) => !isBlank(s));
    out.push({
      '@context': 'https://schema.org/',
      '@type': 'Organization',
      name: shop.name,
      url: `${origin}/`,
      ...(isBlank(settings.logo) ? {} : { logo: absoluteImage(imgUrl(settings.logo, 'large')) }),
      ...(social.length ? { sameAs: social } : {}),
    });
    out.push({
      '@context': 'https://schema.org/',
      '@type': 'WebSite',
      name: shop.name,
      url: `${origin}/`,
      potentialAction: {
        '@type': 'SearchAction',
        target: `${origin}/search?q={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    });
  }

  return (
    <>
      {out.map((data, i) => (
        <LdJson key={i} data={data} />
      ))}
    </>
  );
}
