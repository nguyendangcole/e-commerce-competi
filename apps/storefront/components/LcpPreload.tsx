import type { Product } from '@/lib/types';
import { getSettings } from '@/lib/data/queries';
import { currentTemplate } from '@/lib/request';
import { imageSrcset, imgUrl } from '@/lib/liquid';

const DEFAULT_HOME_ORDER = 'hero,usp,cats,promos,ptabs,showcase,stl,brands,blog,sgal,newsletter';

/**
 * snippets/lcp-preload.liquid — preloads the page's LCP image from <head>:
 * the first hero slide on the home page (only while the hero is the first
 * block), the first gallery image on a product page. srcset/sizes/media must
 * mirror the hero slide and product gallery markup exactly.
 */
export default async function LcpPreload({ product }: { product?: Product | null }) {
  const [settings, template] = await Promise.all([getSettings(), currentTemplate()]);

  if (template.includes('index')) {
    const first = String(settings.home_order || DEFAULT_HOME_ORDER).split(',')[0]?.trim().toLowerCase();
    if (first !== 'hero' || settings.hero_enable === false || settings.hero_slide1_enable === false) return null;
    const mobile = settings.hero_slide1_image_mobile || null;
    const source = settings.hero_slide1_image || mobile;
    if (!source) return null;
    const desktopSrcset = `${imageSrcset(source, 16, 7)}, ${imgUrl(source, '2048x2048')} 2048w`;
    return mobile ? (
      <>
        <link rel="preload" as="image" media="(max-width: 767px)" imageSrcSet={imageSrcset(mobile, 4, 5)} imageSizes="100vw" fetchPriority="high" />
        <link rel="preload" as="image" media="(min-width: 768px)" imageSrcSet={desktopSrcset} imageSizes="100vw" fetchPriority="high" />
      </>
    ) : (
      <link rel="preload" as="image" imageSrcSet={desktopSrcset} imageSizes="100vw" fetchPriority="high" />
    );
  }

  if (template.includes('product')) {
    const pdp = product?.images[0];
    if (!pdp) return null;
    return <link rel="preload" as="image" imageSrcSet={imageSrcset(pdp, 3, 4)} imageSizes="(min-width: 1024px) 52vw, 100vw" fetchPriority="high" />;
  }

  return null;
}
