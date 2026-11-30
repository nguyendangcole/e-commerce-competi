import type { Article, Blog, Collection, Image, Page, Product } from '@/lib/types';
import { getCollectionProducts, getSettings, getShop } from '@/lib/data/queries';
import { canonicalUrl, currentTemplate } from '@/lib/request';
import { date, imgUrl, isBlank, stripHtml, truncate } from '@/lib/liquid';

function plain(html: string | null | undefined, n: number): string {
  return truncate(stripHtml(html).replace(/\r?\n/g, ''), n);
}

/**
 * snippets/fb-open-graph-tags.liquid — robots, Open Graph and Twitter Card
 * meta, hoisted into <head> by React. <title>, meta description and canonical
 * come from the page's generateMetadata(), so they are not repeated here.
 * title/description stand in for Liquid's page_title/page_description; the
 * page type is detected from the objects passed (an article also has a blog).
 */
export default async function FbOpenGraphTags({
  product,
  collection,
  article,
  blog,
  page,
  title,
  description,
}: {
  product?: Product | null;
  collection?: Collection | null;
  article?: Article | null;
  blog?: Blog | null;
  page?: Page | null;
  title?: string | null;
  description?: string | null;
}) {
  const [shop, settings, template, canonical] = await Promise.all([getShop(), getSettings(), currentTemplate(), canonicalUrl()]);

  let metaType = 'website';
  let metaTitle: string = title ?? '';
  let metaDesc: string = description ?? '';
  let metaImage: Image | string | null = null;
  let metaImageAlt: string = shop.name;

  if (product) {
    metaType = 'product';
    metaTitle = product.title;
    metaImage = product.featured_image;
    metaImageAlt = product.title;
    if (isBlank(metaDesc)) metaDesc = plain(product.description, 200);
  } else if (article) {
    metaType = 'article';
    metaTitle = article.title;
    metaImage = article.image;
    metaImageAlt = article.title;
    if (isBlank(metaDesc)) metaDesc = plain(article.excerpt || article.content, 200);
  } else if (collection) {
    metaTitle = collection.handle === 'all' ? 'Tất cả sản phẩm' : collection.title;
    metaImage = collection.image ?? (await getCollectionProducts(collection.handle, 1))[0]?.featured_image ?? null;
    metaImageAlt = collection.title;
    if (isBlank(metaDesc)) metaDesc = plain(collection.description, 200);
  } else if (page) {
    metaTitle = page.title;
    if (isBlank(metaDesc)) metaDesc = plain(page.content, 200);
  } else if (blog) {
    metaTitle = blog.title;
  }

  if (template.includes('list-collections')) metaTitle = 'Bộ sưu tập';
  if (isBlank(metaImage)) metaImage = settings.logo || null;
  if (isBlank(metaTitle)) metaTitle = shop.name;
  // The home page has no description of its own; fall back to the footer's About blurb.
  if (isBlank(metaDesc)) metaDesc = shop.description;
  if (isBlank(metaDesc)) metaDesc = plain(settings.footer_about_text, 200);
  const imgSrc = isBlank(metaImage) ? '' : imgUrl(metaImage, '1024x1024');
  const metaImageUrl = imgSrc.startsWith('//') ? `https:${imgSrc}` : imgSrc;
  const hasDesc = !isBlank(metaDesc);

  // Search, cart and account pages stay out of the index but still pass link equity.
  const robots = ['search', 'cart', 'customers', 'gift_card', '404'].some((t) => template.includes(t)) ? 'noindex,follow' : 'index,follow';

  return (
    <>
      <meta name="robots" content={robots} />
      <meta name="revisit-after" content="1 day" />
      <meta property="og:site_name" content={shop.name} />
      <meta property="og:type" content={metaType} />
      <meta property="og:title" content={metaTitle} />
      <meta property="og:url" content={canonical} />
      <meta property="og:locale" content="vi_VN" />
      {hasDesc ? <meta property="og:description" content={metaDesc} /> : null}
      {metaImageUrl ? (
        <>
          <meta property="og:image" content={metaImageUrl} />
          <meta property="og:image:secure_url" content={metaImageUrl} />
          <meta property="og:image:alt" content={metaImageAlt} />
        </>
      ) : null}
      {metaType === 'product' && product ? (
        <>
          <meta property="product:price:amount" content={String(Math.floor(product.price / 100))} />
          <meta property="product:price:currency" content={shop.currency || 'VND'} />
          <meta property="product:availability" content={product.available ? 'in stock' : 'out of stock'} />
          {isBlank(product.vendor) ? null : <meta property="product:brand" content={product.vendor} />}
        </>
      ) : null}
      {metaType === 'article' && article ? (
        <>
          <meta property="article:published_time" content={date(article.published_at, '%Y-%m-%dT%H:%M:%SZ')} />
          {isBlank(article.author) ? null : <meta property="article:author" content={article.author} />}
        </>
      ) : null}

      <meta name="twitter:card" content={metaImageUrl ? 'summary_large_image' : 'summary'} />
      <meta name="twitter:title" content={metaTitle} />
      {hasDesc ? <meta name="twitter:description" content={metaDesc} /> : null}
      {metaImageUrl ? <meta name="twitter:image" content={metaImageUrl} /> : null}
    </>
  );
}
