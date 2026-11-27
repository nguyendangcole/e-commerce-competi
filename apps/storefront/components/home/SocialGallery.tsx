import { getSettings } from '@/lib/data/queries';
import { isBlank } from '@/lib/liquid';
import SocialTile from './SocialTile';

/** snippets/social-gallery.liquid — Instagram/TikTok grid (sgal_post1_* … 6_*); hidden with no post image. */
export default async function SocialGallery() {
  const settings = await getSettings();
  const slots = [1, 2, 3, 4, 5, 6];
  if (!slots.some((n) => settings[`sgal_post${n}_image`])) return null;

  return (
    <section className="section-pad">
      <div className="page-container">
        <div className="section-head section-head--center" data-reveal="">
          {!isBlank(settings.sgal_eyebrow) ? <p className="section-eyebrow">{settings.sgal_eyebrow}</p> : null}
          {!isBlank(settings.sgal_title) ? <h2 className="section-title">{settings.sgal_title}</h2> : null}
          {!isBlank(settings.sgal_handle_text) ? (
            <a className="sgal__handle" href={settings.sgal_handle_link || settings.social_instagram || '#'} target="_blank" rel="noopener nofollow">
              {settings.sgal_handle_text}
            </a>
          ) : null}
        </div>

        <div className="sgal__grid" data-reveal-list="">
          {slots.map((n) => (
            <SocialTile key={n} image={settings[`sgal_post${n}_image`]} link={settings[`sgal_post${n}_link`]} caption={settings[`sgal_post${n}_caption`]} />
          ))}
        </div>
      </div>
    </section>
  );
}
