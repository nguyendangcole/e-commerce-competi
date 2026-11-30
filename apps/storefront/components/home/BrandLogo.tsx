import { imageSrcset, imgUrl, isBlank } from '@/lib/liquid';

/** snippets/brand-logo.liquid — one logo in the brand rail, linked when a link is set. */
export default function BrandLogo({ image, link }: { image?: string | null; link?: string | null }) {
  if (!image) return null;
  // A URL-string setting has no .alt, so the Liquid default applies.
  const img = <img src={imgUrl(image, 'medium')} srcSet={imageSrcset(image, 1, 1)} sizes="160px" width={240} height={240} alt="Logo thương hiệu" loading="lazy" decoding="async" />;
  return !isBlank(link) ? (
    <a className="brand-rail__item" href={link!}>
      {img}
    </a>
  ) : (
    <span className="brand-rail__item">{img}</span>
  );
}
