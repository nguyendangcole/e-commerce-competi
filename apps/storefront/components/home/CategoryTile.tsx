import { getCollection, getCollectionProducts } from '@/lib/data/queries';
import type { Image } from '@/lib/types';
import { imageSrcset, imgUrl, isBlank } from '@/lib/liquid';
import PlaceholderMark from '../PlaceholderMark';

/**
 * snippets/category-tile.liquid — one category tile. Image: the override, then
 * the collection image, then its first product's photo.
 */
export default async function CategoryTile({ handle, image, text }: { handle?: string | null; image?: string | null; text?: string | null }) {
  if (isBlank(handle)) return null;
  const col = await getCollection(handle);
  const name = text || col?.title || '';
  const src: Image | string | null = image || col?.image || (col ? (await getCollectionProducts(col.handle, 1))[0]?.featured_image ?? null : null);

  return (
    <a className="cat-tile" href={col?.url || '/collections/all'}>
      <span className="cat-tile__media">
        {src ? (
          <img src={imgUrl(src, 'grande')} srcSet={imageSrcset(src, 1, 1)} sizes="(min-width: 1024px) 15vw, 116px" width={600} height={600} alt={name} loading="lazy" decoding="async" />
        ) : (
          <span className="cat-tile__placeholder">
            <PlaceholderMark />
          </span>
        )}
      </span>
      <span className="cat-tile__label">{name}</span>
    </a>
  );
}
