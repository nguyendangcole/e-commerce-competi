import { getShop } from '@/lib/data/queries';
import { imageSrcset, imgUrl, isBlank } from '@/lib/liquid';
import PlaceholderMark from '../PlaceholderMark';

export interface HeroSlideProps {
  enable?: boolean | null;
  image?: string | null;
  imageMobile?: string | null;
  sub?: string | null;
  heading?: string | null;
  btnLabel?: string | null;
  btnLink?: string | null;
  pos?: string | null;
  posMobile?: string | null;
  scheme?: string | null;
  eager?: boolean;
}

/** Whether a slide renders — shared with HeroSlider so the dots match the slides. */
export function heroSlideShown(s: Pick<HeroSlideProps, 'enable' | 'image' | 'imageMobile' | 'heading'>): boolean {
  return s.enable !== false && (!!s.image || !!s.imageMobile || !isBlank(s.heading));
}

/**
 * snippets/hero-slide.liquid — one hero slide. The first slide is the LCP, so
 * it loads eagerly. Text anchors are "vertical-horizontal"; a bare
 * left/center/right is the pre-3×3 value and still means vertically centred.
 */
export default async function HeroSlide(props: HeroSlideProps) {
  if (!heroSlideShown(props)) return null;
  const { image, imageMobile, sub, heading, btnLabel, btnLink, pos, posMobile, scheme, eager } = props;
  const shop = await getShop();
  const source = image || imageMobile;

  // No photo → pale slot, so the light (white text) scheme would be unreadable.
  const schemeUsed = source ? scheme || 'light' : 'dark';

  // 'contains' is a substring test in Liquid, kept as such.
  let posUsed = pos || 'middle-left';
  if (posUsed === 'left' || posUsed === 'center' || posUsed === 'right') posUsed = `middle-${posUsed}`;
  const anchor = posUsed.split('-');
  let y = anchor[0] || 'middle';
  let x = anchor[1] || 'left';
  if (!'top,middle,bottom'.includes(y)) y = 'middle';
  if (!'left,center,right'.includes(x)) x = 'left';

  let posM = posMobile || 'auto';
  if (posM === 'left' || posM === 'center' || posM === 'right') posM = `bottom-${posM}`;
  let my = 'bottom';
  let mx = x;
  if (posM !== 'auto') {
    const m = posM.split('-');
    my = m[0] || 'bottom';
    mx = m[1] || 'left';
    if (!'top,middle,bottom'.includes(my)) my = 'bottom';
    if (!'left,center,right'.includes(mx)) mx = x;
  }

  return (
    <div className="hero__slide" data-hero-slide="">
      {source ? (
        <picture>
          {imageMobile ? <source media="(max-width: 767px)" srcSet={imageSrcset(imageMobile, 4, 5)} sizes="100vw" /> : null}
          <img
            className="hero__img"
            src={imgUrl(source, '1024x1024')}
            srcSet={`${imageSrcset(source, 16, 7)}, ${imgUrl(source, '2048x2048')} 2048w`}
            sizes="100vw"
            width={2048}
            height={896}
            data-max-width="2048"
            alt={heading || shop.name}
            decoding="async"
            {...(eager ? { loading: 'eager' as const, fetchPriority: 'high' as const } : { loading: 'lazy' as const, fetchPriority: 'low' as const })}
          />
        </picture>
      ) : (
        <div className="hero__img hero__img--placeholder">
          <PlaceholderMark />
        </div>
      )}
      <div className={`hero__content hero__content--y-${y} hero__content--x-${x} hero__content--my-${my} hero__content--mx-${mx} hero__content--${schemeUsed}`}>
        {!isBlank(sub) ? <p className="hero__sub">{sub}</p> : null}
        {!isBlank(heading) ? <h2 className="hero__title">{heading}</h2> : null}
        {!isBlank(btnLabel) ? (
          <a className="btn hero__cta" href={btnLink || '/collections/all'}>
            {btnLabel}
          </a>
        ) : null}
      </div>
    </div>
  );
}
