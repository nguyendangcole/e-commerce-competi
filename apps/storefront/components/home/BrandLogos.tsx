import { getSettings } from '@/lib/data/queries';
import { isBlank } from '@/lib/liquid';
import BrandLogo from './BrandLogo';

/** snippets/brand-logos.liquid — partner logo rail (brand1_* … brand6_*); hidden with no logo. */
export default async function BrandLogos() {
  const settings = await getSettings();
  const slots = [1, 2, 3, 4, 5, 6];
  if (!slots.some((n) => settings[`brand${n}_image`])) return null;

  return (
    <section className="brand-band">
      <div className="page-container">
        {!isBlank(settings.brands_title) ? (
          <p className="brand-band__title" data-reveal="">
            {settings.brands_title}
          </p>
        ) : null}
        <div className="brand-rail" data-reveal-list="">
          {slots.map((n) => (
            <BrandLogo key={n} image={settings[`brand${n}_image`]} link={settings[`brand${n}_link`]} />
          ))}
        </div>
      </div>
    </section>
  );
}
