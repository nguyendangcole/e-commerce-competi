import { getSettings } from '@/lib/data/queries';
import { imageSrcset, imgUrl, isBlank } from '@/lib/liquid';

/** snippets/social-tile.liquid — one UGC tile; external links open in a new tab. */
export default async function SocialTile({ image, link, caption }: { image?: string | null; link?: string | null; caption?: string | null }) {
  if (!image) return null;
  const settings = await getSettings();
  const external = (link ?? '').includes('http');
  return (
    <a className="sgal__tile" href={link || '#'} {...(external ? { target: '_blank', rel: 'noopener nofollow' } : {})}>
      <img src={imgUrl(image, 'grande')} srcSet={imageSrcset(image, 1, 1)} sizes="(min-width: 1024px) 16vw, 33vw" width={600} height={600} alt={caption || settings.sgal_title || ''} loading="lazy" decoding="async" />
      <span className="sgal__overlay">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.3" cy="6.7" r="1.2" fill="currentColor" stroke="none" />
        </svg>
        {!isBlank(caption) ? <span className="sgal__caption">{caption}</span> : null}
      </span>
    </a>
  );
}
