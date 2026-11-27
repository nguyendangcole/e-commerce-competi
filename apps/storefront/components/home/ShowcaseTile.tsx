import { getCollection, getCollectionProducts } from '@/lib/data/queries';
import type { Image } from '@/lib/types';
import { imageSrcset, imgUrl, isBlank } from '@/lib/liquid';
import PlaceholderMark from '../PlaceholderMark';

/**
 * snippets/showcase-tile.liquid — one large tile in the showcase band. Image:
 * the override, then the collection image, then its first product's photo.
 */
export default async function ShowcaseTile({ handle, image, label, sub }: { handle?: string | null; image?: string | null; label?: string | null; sub?: string | null }) {
  if (isBlank(handle)) return null;
  const col = await getCollection(handle);
  const name = label || col?.title || '';
  const src: Image | string | null = image || col?.image || (col ? (await getCollectionProducts(col.handle, 1))[0]?.featured_image ?? null : null);

  return (
    <a className="showcase-tile" href={col?.url || '/collections/all'} data-reveal="">
      <span className="showcase-tile__media">
        {src ? (
          <img src={imgUrl(src, '1024x1024')} srcSet={imageSrcset(src, 4, 5)} sizes="(min-width: 1024px) 30vw, 80vw" width={1024} height={1280} alt={name} loading="lazy" decoding="async" />
        ) : (
          <span className="showcase-tile__placeholder">
            <PlaceholderMark />
          </span>
        )}
      </span>
      <span className="showcase-tile__body">
        <span className="showcase-tile__label">{name}</span>
        {!isBlank(sub) ? <span className="showcase-tile__sub">{sub}</span> : null}
        <span className="showcase-tile__cta">View collection</span>
      </span>
    </a>
  );
}
