import type { Product } from '@/lib/types';
import { getSettings } from '@/lib/data/queries';
import { handleize, imageSrcset, imgUrl, money } from '@/lib/liquid';
import { swatchColor } from '@/lib/swatch-color';
import PlaceholderMark from './PlaceholderMark';

/**
 * snippets/product-card.liquid — shared product card.
 *
 * eager marks a card as above the fold (the first row of a grid is the page's
 * LCP), so its image loads eagerly at high priority instead of lazily.
 * data-price powers the client-side price filter on collection pages and
 * data-tags the collection sidebar's multi-group filtering.
 */
export default async function ProductCard({ product, eager = false }: { product: Product; eager?: boolean }) {
  const settings = await getSettings();
  const tagStr = `,${product.tags.join(',').toLowerCase()},`;

  const onSale = product.compare_at_price > product.price;
  const discountPct = onSale ? Math.round(((product.compare_at_price - product.price) * 100) / product.compare_at_price) : 0;

  // Detect the colour option (last match wins, as in the Liquid loop).
  let colorIndex = 0;
  product.options.forEach((option, i) => {
    const o = option.toLowerCase();
    if (o.includes('color') || o.includes('colour') || o.includes('màu')) colorIndex = i + 1;
  });

  // Handleized so the list matches the slugs the collection filters use.
  const tagSlugs = product.tags.map((t) => handleize(t)).join(' ');

  // One swatch per distinct colour, first four shown.
  const swatches: { value: string; image: string | null }[] = [];
  if (colorIndex > 0) {
    const seen = new Set<string>();
    for (const v of product.variants) {
      const value = (colorIndex === 1 ? v.option1 : colorIndex === 2 ? v.option2 : v.option3) ?? '';
      if (seen.has(value)) continue;
      seen.add(value);
      swatches.push({ value, image: v.image ? imgUrl(v.image, 'grande') : null });
    }
  }
  const secondary = product.images[1];

  return (
    <article className="product-card" data-product-card="" data-price={product.price} data-tags={tagSlugs}>
      <div className="product-card__media">
        <a className="product-card__media-link" href={product.url} aria-label={product.title} tabIndex={-1}>
          {product.featured_image ? (
            <>
              <img
                className="product-card__img"
                data-primary-image=""
                src={imgUrl(product.featured_image, 'grande')}
                srcSet={imageSrcset(product.featured_image, 3, 4)}
                sizes="(min-width: 1024px) 25vw, 50vw"
                width={600}
                height={800}
                alt={product.title}
                decoding="async"
                {...(eager ? { loading: 'eager' as const, fetchPriority: 'high' as const } : { loading: 'lazy' as const })}
              />
              {settings.show_secondary_image !== false && secondary ? (
                <img
                  className="product-card__img product-card__img--secondary"
                  src={imgUrl(secondary, 'grande')}
                  srcSet={imageSrcset(secondary, 3, 4)}
                  sizes="(min-width: 1024px) 25vw, 50vw"
                  width={600}
                  height={800}
                  alt={secondary.alt || product.title}
                  loading="lazy"
                  fetchPriority="low"
                  decoding="async"
                  aria-hidden="true"
                />
              ) : null}
            </>
          ) : (
            <span className="product-card__placeholder" aria-hidden="true">
              <PlaceholderMark />
            </span>
          )}
        </a>

        <div className="product-card__badges">
          {!product.available ? (
            <span className="badge badge--soldout">Hết hàng</span>
          ) : settings.show_discount_badge !== false && onSale && discountPct > 0 ? (
            <span className="badge badge--sale">-{discountPct}%</span>
          ) : null}
          {tagStr.includes(',new,') ? <span className="badge badge--new">Mới</span> : null}
          {tagStr.includes(',best-seller,') || tagStr.includes(',best seller,') ? <span className="badge badge--best">Bán chạy</span> : null}
        </div>

        {settings.show_wishlist !== false ? (
          <button type="button" className="product-card__wishlist" data-wishlist-toggle={product.handle} aria-label={`Thêm ${product.title} vào danh sách yêu thích`} aria-pressed="false">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12z" />
            </svg>
          </button>
        ) : null}

        {settings.show_quick_view !== false ? (
          <button type="button" className="product-card__qv" data-quick-view={product.handle} aria-label={`Xem nhanh ${product.title}`}>
            Xem nhanh
          </button>
        ) : null}

        {settings.show_quick_add !== false && product.available ? (
          product.variants.length === 1 ? (
            <button type="button" className="product-card__quick" data-quick-add={product.variants[0].id} aria-label={`Thêm ${product.title} vào giỏ`}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                <path d="M12 5v14M5 12h14" />
              </svg>
              Thêm vào giỏ
            </button>
          ) : (
            <a className="product-card__quick" href={product.url}>
              Chọn phân loại
            </a>
          )
        ) : null}
      </div>

      <div className="product-card__info">
        {product.vendor ? <span className="product-card__vendor">{product.vendor}</span> : null}
        <h3 className="product-card__title">
          <a href={product.url}>{product.title}</a>
        </h3>
        <div className="product-card__prices">
          <span className={`price${onSale ? ' price--sale' : ''}`}>{money(product.price)}</span>
          {onSale ? <s className="price--compare">{money(product.compare_at_price)}</s> : null}
        </div>

        {settings.show_color_swatches !== false && colorIndex > 0 ? (
          <div className="product-card__swatches" role="group" aria-label="Màu sắc có sẵn">
            {swatches.slice(0, 4).map((s) => (
              <button
                key={s.value}
                type="button"
                className="swatch"
                data-swatch=""
                data-image={s.image ?? undefined}
                style={{ backgroundColor: swatchColor(s.value) }}
                title={s.value}
                aria-label={`Màu sắc: ${s.value}`}
              />
            ))}
            {swatches.length > 4 ? <span className="swatch-count">+{swatches.length - 4}</span> : null}
          </div>
        ) : null}
      </div>
    </article>
  );
}
