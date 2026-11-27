import { getSettings, getShop } from '@/lib/data/queries';
import { imageSrcset, imgUrl, isBlank } from '@/lib/liquid';
import ShowcaseTile from './ShowcaseTile';

/**
 * snippets/collection-showcase.liquid — the full-bleed dark band with three
 * collection tiles (show*_ settings); hidden when no collection is chosen.
 */
export default async function CollectionShowcase() {
  const [settings, shop] = await Promise.all([getSettings(), getShop()]);
  const slots = [1, 2, 3];
  const count = slots.filter((n) => !isBlank(settings[`show${n}_collection`])).length;
  if (count === 0) return null;
  const bg: string | null = settings.show_background || null;

  return (
    <section className={`showcase${bg ? ' showcase--has-bg' : ''}`}>
      {bg ? (
        <img className="showcase__bg" src={imgUrl(bg, '1024x1024')} srcSet={imageSrcset(bg, 1, 1)} sizes="100vw" width={1024} height={1024} alt={settings.show_title || shop.name} aria-hidden="true" loading="lazy" fetchPriority="low" decoding="async" />
      ) : null}
      <div className="showcase__inner page-container">
        <div className="section-head section-head--center section-head--invert" data-reveal="">
          {!isBlank(settings.show_eyebrow) ? <p className="section-eyebrow">{settings.show_eyebrow}</p> : null}
          <h2 className="section-title">{settings.show_title || 'Featured collections'}</h2>
          {!isBlank(settings.show_subtitle) ? <p className="section-sub">{settings.show_subtitle}</p> : null}
        </div>
        <div className={`showcase__grid showcase__grid--${count}`}>
          {slots.map((n) => (
            <ShowcaseTile key={n} handle={settings[`show${n}_collection`]} image={settings[`show${n}_image`]} label={settings[`show${n}_label`]} sub={settings[`show${n}_sub`]} />
          ))}
        </div>
      </div>
    </section>
  );
}
