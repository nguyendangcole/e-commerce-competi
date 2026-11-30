import type { Collection, Product, Settings, Variant } from '@/lib/types';
import { getCollection, getCollectionProducts } from '@/lib/data/queries';
import { imgUrl, isBlank, money } from '@/lib/liquid';
import ProductCard from '../ProductCard';

/** Haravan's `collection.products` outside {% paginate %} holds the first 50. */
const COLLECTION_PAGE = 50;

/** A collection setting may be a handle or a collection object (`.handle | default: x`). */
function settingHandle(value: unknown): string {
  if (value && typeof value === 'object') return String((value as { handle?: string }).handle ?? '');
  return value == null ? '' : String(value);
}

/** main-product.liquid "Frequently bought together": this product plus two available picks. */
export async function FrequentlyBoughtTogether({ product, variant, settings }: { product: Product; variant: Variant; settings: Settings }) {
  const products = await getCollectionProducts(settingHandle(settings.pdp_fbt_collection), COLLECTION_PAGE);
  if (products.length === 0) return null;
  const picks = products.filter((p) => p.id !== product.id && p.available).slice(0, 2);

  return (
    <div className="pdp__fbt" data-fbt="">
      <h2 className="section-title pdp__section-title">{settings.pdp_fbt_title || 'Thường được mua cùng'}</h2>
      <div className="pdp__fbt-box">
        <label className="pdp__fbt-item">
          <input type="checkbox" checked disabled />
          <img src={imgUrl(product.featured_image, 'compact')} width={160} height={213} alt={product.featured_image?.alt || product.title} loading="lazy" decoding="async" />
          <span className="pdp__fbt-info">
            <span className="pdp__fbt-name">
              {`${product.title} `}
              <em>(sản phẩm này)</em>
            </span>
            <span className="pdp__fbt-price">{money(variant.price)}</span>
          </span>
        </label>
        {picks.map((p) => {
          const v = p.variants.find((x) => x.available) ?? p.variants[0];
          return (
            <label key={p.id} className="pdp__fbt-item">
              <input type="checkbox" defaultChecked data-fbt-item="" data-variant={v?.id} data-price={v?.price} />
              <img src={imgUrl(p.featured_image, 'compact')} width={160} height={213} alt={p.featured_image?.alt || p.title} loading="lazy" decoding="async" />
              <span className="pdp__fbt-info">
                <a className="pdp__fbt-name" href={p.url}>
                  {p.title}
                </a>
                <span className="pdp__fbt-price">{money(v?.price)}</span>
              </span>
            </label>
          );
        })}
        <div className="pdp__fbt-foot">
          <span>
            Tổng cộng: <strong data-fbt-total="">—</strong>
          </span>
          <button type="button" className="btn btn--primary" data-fbt-add="">
            Thêm các sản phẩm đã chọn vào giỏ
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * main-product.liquid "You may also like". The chosen collection wins when it
 * has products; otherwise the smallest collection of this product that holds
 * more than one product (its category).
 */
export async function RelatedProducts({ product, settings }: { product: Product; settings: Settings }) {
  const own = (await Promise.all(product.collection_handles.map((h) => getCollection(h)))).filter((c): c is Collection => !!c);
  let related: Collection | null = own[0] ?? null;
  let pickCount = 999999;
  for (const c of own) {
    if (c.products_count > 1 && c.products_count < pickCount) {
      related = c;
      pickCount = c.products_count;
    }
  }
  let products = related ? await getCollectionProducts(related.handle, COLLECTION_PAGE) : [];

  const relHandle = settingHandle(settings.pdp_related_collection);
  if (!isBlank(relHandle)) {
    const chosen = await getCollectionProducts(relHandle, COLLECTION_PAGE);
    if (chosen.length > 0) products = chosen;
  }
  if (products.length <= 1) return null;
  const items = products.filter((p) => p.id !== product.id).slice(0, 8);

  return (
    <div className="pdp__related">
      <h2 className="section-title pdp__section-title">{settings.pdp_related_title || 'Có thể bạn cũng thích'}</h2>
      <div className="rail" data-rail="">
        <div className="pdp__related-track" data-rail-track="">
          {items.map((p) => (
            <div key={p.id} className="pdp__related-item">
              <ProductCard product={p} eager={false} />
            </div>
          ))}
        </div>
        <button type="button" className="rail__arrow rail__arrow--prev" data-rail-prev="" aria-label="Sản phẩm trước">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15.75 19.5 8.25 12l7.5-7.5" />
          </svg>
        </button>
        <button type="button" className="rail__arrow rail__arrow--next" data-rail-next="" aria-label="Sản phẩm tiếp theo">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m8.25 4.5 7.5 7.5-7.5 7.5" />
          </svg>
        </button>
      </div>
    </div>
  );
}
