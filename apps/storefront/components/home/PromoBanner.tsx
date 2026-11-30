import { imageSrcset, imgUrl, isBlank } from '@/lib/liquid';
import PlaceholderMark from '../PlaceholderMark';

export interface PromoBannerProps {
  image?: string | null;
  imageMobile?: string | null;
  eyebrow?: string | null;
  heading?: string | null;
  linkLabel?: string | null;
  link?: string | null;
  span?: string;
  ratioW?: number;
  ratioH?: number;
}

export function promoBannerShown(p: Pick<PromoBannerProps, 'image' | 'imageMobile' | 'heading'>): boolean {
  return !!p.image || !!p.imageMobile || !isBlank(p.heading);
}

/**
 * snippets/promo-banner.liquid — one promo tile. Without a photo the overlay
 * text falls back to dark (--dark), since white text needs the image scrim.
 */
export default function PromoBanner(props: PromoBannerProps) {
  if (!promoBannerShown(props)) return null;
  const { image, imageMobile, eyebrow, heading, linkLabel, link, span, ratioW, ratioH } = props;
  const source = image || imageMobile;
  return (
    <a className={`promo-tile promo-tile--${span || 'std'}`} href={link || '/collections/all'} data-reveal="">
      <span className="promo-tile__media">
        {source ? (
          <picture>
            {imageMobile ? <source media="(max-width: 767px)" srcSet={imageSrcset(imageMobile, 1, 1)} sizes="100vw" /> : null}
            <img
              className="promo-tile__img"
              src={imgUrl(source, '1024x1024')}
              srcSet={imageSrcset(source, ratioW, ratioH)}
              sizes="(min-width: 1024px) 45vw, 100vw"
              width={(ratioW || 16) * 100}
              height={(ratioH || 10) * 100}
              alt={heading ?? ''}
              loading="lazy"
              decoding="async"
            />
          </picture>
        ) : (
          <span className="promo-tile__placeholder">
            <PlaceholderMark />
          </span>
        )}
      </span>
      <span className={`promo-tile__body${source ? '' : ' promo-tile__body--dark'}`}>
        {!isBlank(eyebrow) ? <span className="promo-tile__eyebrow">{eyebrow}</span> : null}
        {!isBlank(heading) ? <span className="promo-tile__heading">{heading}</span> : null}
        <span className="promo-tile__cta">
          {linkLabel || 'Khám phá'}
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 12h15M13 6l6 6-6 6" />
          </svg>
        </span>
      </span>
    </a>
  );
}
