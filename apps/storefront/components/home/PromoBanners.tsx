import { getSettings } from '@/lib/data/queries';
import { isBlank } from '@/lib/liquid';
import PromoBanner, { promoBannerShown, type PromoBannerProps } from './PromoBanner';

/**
 * snippets/promo-banners.liquid — promo row (promo1_* … promo3_*), hidden when
 * no slot is filled. "mosaic" makes slot 1 a tall 4:5 tile beside 2 and 3.
 */
export default async function PromoBanners() {
  const settings = await getSettings();
  const layout = settings.promos_layout || 'mosaic';
  const mosaic = layout === 'mosaic';
  const tiles: PromoBannerProps[] = [1, 2, 3].map((n) => ({
    image: settings[`promo${n}_image`],
    imageMobile: settings[`promo${n}_image_mobile`],
    eyebrow: settings[`promo${n}_eyebrow`],
    heading: settings[`promo${n}_heading`],
    linkLabel: settings[`promo${n}_link_label`],
    link: settings[`promo${n}_link`],
    span: n === 1 && mosaic ? 'tall' : 'std',
    ratioW: n === 1 && mosaic ? 4 : 1,
    ratioH: n === 1 && mosaic ? 5 : 1,
  }));
  if (!tiles.some(promoBannerShown)) return null;

  return (
    <section className="section-pad promos" data-promos="">
      <div className="page-container">
        {!isBlank(settings.promos_title) || !isBlank(settings.promos_eyebrow) ? (
          <div className="section-head section-head--center" data-reveal="">
            {!isBlank(settings.promos_eyebrow) ? <p className="section-eyebrow">{settings.promos_eyebrow}</p> : null}
            {!isBlank(settings.promos_title) ? <h2 className="section-title">{settings.promos_title}</h2> : null}
          </div>
        ) : null}
        <div className={`promos__grid promos__grid--${layout}`}>
          {tiles.map((t, i) => (
            <PromoBanner key={i} {...t} />
          ))}
        </div>
      </div>
    </section>
  );
}
