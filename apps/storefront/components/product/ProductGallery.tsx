import type { Product } from '@/lib/types';
import { imageSrcset, imgUrl } from '@/lib/liquid';
import PlaceholderMark from '../PlaceholderMark';

/**
 * main-product.liquid gallery: vertical thumbnails (desktop) / swipe track with
 * counter (mobile). data-image-url must stay the 'grande' URL — the variant
 * JSON's image uses the same size, and the picker matches on it.
 */
export default function ProductGallery({ product, zoom }: { product: Product; zoom: boolean }) {
  const images = product.images;
  return (
    <div className="pdp__gallery" data-gallery="">
      {images.length > 1 ? (
        <div className="pdp__thumbs" role="group" aria-label="Product images">
          {images.map((image, i) => (
            <button key={i} type="button" className={`pdp__thumb${i === 0 ? ' is-active' : ''}`} data-thumb={i} aria-label={`Image ${i + 1}`}>
              <img src={imgUrl(image, 'compact')} width={160} height={213} alt={image.alt || product.title} loading="lazy" fetchPriority="low" decoding="async" />
            </button>
          ))}
        </div>
      ) : null}

      <div className="pdp__track-wrap">
        <div className="pdp__track" data-gallery-track="">
          {images.map((image, i) => (
            <div
              key={i}
              className={`pdp__slide${i === 0 ? ' is-active' : ''}`}
              data-slide={i}
              data-image-url={imgUrl(image, 'grande')}
              data-zoom-url={imgUrl(image, '1024x1024')}
              data-zoom-hi={imgUrl(image, '2048x2048')}
            >
              <img
                src={imgUrl(image, '1024x1024')}
                srcSet={imageSrcset(image, 3, 4)}
                sizes="(min-width: 1024px) 52vw, 100vw"
                width={1024}
                height={1365}
                alt={`${product.title} — image ${i + 1}`}
                decoding="async"
                {...(i === 0 ? { loading: 'eager' as const, fetchPriority: 'high' as const } : { loading: 'lazy' as const, fetchPriority: 'low' as const })}
              />
            </div>
          ))}
          {images.length === 0 ? (
            <div className="pdp__slide is-active">
              <div className="pdp__placeholder">
                <PlaceholderMark />
              </div>
            </div>
          ) : null}
        </div>
        {images.length > 1 ? (
          <span className="pdp__counter">
            <span data-gallery-current="">1</span>
            {` / ${images.length}`}
          </span>
        ) : null}
        {zoom && images.length > 0 ? (
          <button type="button" className="pdp__zoom-btn" data-lightbox-open="" aria-label="Zoom image">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5M11 8.5v5M8.5 11h5" />
            </svg>
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** The lightbox dialog, rendered after the section (outside [data-product]). */
export function ProductLightbox({ product }: { product: Product }) {
  const count = product.images.length;
  if (count === 0) return null;
  return (
    <div className="pdp-lightbox" data-lightbox="" hidden>
      <div className="pdp-lightbox__overlay" data-lightbox-close=""></div>
      <div className="pdp-lightbox__panel" role="dialog" aria-modal="true" aria-label="Product image">
        <button type="button" className="pdp-lightbox__close" data-lightbox-close="" aria-label="Close image">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
            <path d="M6 18 18 6M6 6l12 12" />
          </svg>
        </button>
        {count > 1 ? (
          <>
            <button type="button" className="pdp-lightbox__nav pdp-lightbox__nav--prev" data-lightbox-prev="" aria-label="Previous image">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m15 5-7 7 7 7" />
              </svg>
            </button>
            <button type="button" className="pdp-lightbox__nav pdp-lightbox__nav--next" data-lightbox-next="" aria-label="Next image">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m9 5 7 7-7 7" />
              </svg>
            </button>
          </>
        ) : null}
        <div className="pdp-lightbox__stage" data-lightbox-stage="">
          <img data-lightbox-img="" src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==" alt={product.title} />
        </div>
        {count > 1 ? (
          <span className="pdp-lightbox__counter">
            <span data-lightbox-current="">1</span>
            {` / ${count}`}
          </span>
        ) : null}
      </div>
    </div>
  );
}
