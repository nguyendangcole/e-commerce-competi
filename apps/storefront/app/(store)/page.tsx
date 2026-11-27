import { Fragment, type ReactNode } from 'react';
import FbOpenGraphTags from '@/components/FbOpenGraphTags';
import StructuredData from '@/components/StructuredData';
import LcpPreload from '@/components/LcpPreload';
import HeroSlider from '@/components/home/HeroSlider';
import UspIcons from '@/components/home/UspIcons';
import FeaturedCollections from '@/components/home/FeaturedCollections';
import PromoBanners from '@/components/home/PromoBanners';
import ProductTabs from '@/components/home/ProductTabs';
import CollectionShowcase from '@/components/home/CollectionShowcase';
import ShopTheLook from '@/components/home/ShopTheLook';
import BrandLogos from '@/components/home/BrandLogos';
import BlogTeaser from '@/components/home/BlogTeaser';
import SocialGallery from '@/components/home/SocialGallery';
import NewsletterBand from '@/components/home/NewsletterBand';
import { getSettings, getShop } from '@/lib/data/queries';
import { pageMetadata } from '@/lib/seo';

export function generateMetadata() {
  return pageMetadata(null);
}

const HOME_DEFAULT = 'hero,usp,cats,promos,ptabs,showcase,stl,brands,blog,sgal,newsletter';

/** Block key → [enable setting, component]. */
const BLOCKS: Record<string, [string, () => ReactNode]> = {
  hero: ['hero_enable', () => <HeroSlider />],
  usp: ['usp_enable', () => <UspIcons />],
  cats: ['cats_enable', () => <FeaturedCollections />],
  promos: ['promos_enable', () => <PromoBanners />],
  ptabs: ['ptabs_enable', () => <ProductTabs />],
  showcase: ['show_enable', () => <CollectionShowcase />],
  stl: ['stl_enable', () => <ShopTheLook />],
  brands: ['brands_enable', () => <BrandLogos />],
  blog: ['blogt_enable', () => <BlogTeaser />],
  sgal: ['sgal_enable', () => <SocialGallery />],
  newsletter: ['nlb_enable', () => <NewsletterBand />],
};

/**
 * templates/index.liquid — the homepage. Block order comes from the
 * home_order setting (unknown keys ignored, omitted keys hidden); each block
 * also has its own enable switch.
 */
export default async function Home() {
  const [settings, shop] = await Promise.all([getSettings(), getShop()]);
  const keys = String(settings.home_order || HOME_DEFAULT)
    .split(',')
    .map((k) => k.trim().toLowerCase());

  return (
    <>
      <FbOpenGraphTags />
      <StructuredData />
      <LcpPreload />
      {/* The page's h1, unless the header's wordmark already is one. */}
      {settings.logo && settings.show_logo !== false ? <h1 className="visually-hidden">{shop.name}</h1> : null}
      {keys.map((key, i) => {
        const block = Object.hasOwn(BLOCKS, key) ? BLOCKS[key] : null;
        if (!block || settings[block[0]] === false) return null;
        return <Fragment key={i}>{block[1]()}</Fragment>;
      })}
    </>
  );
}
