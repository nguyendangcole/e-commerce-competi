import { notFound } from 'next/navigation';
import type { Collection, Product } from '@/lib/types';
import { getProduct } from '@/lib/data/queries';
import { pageMetadata } from '@/lib/seo';
import Breadcrumbs from '../Breadcrumbs';
import FbOpenGraphTags from '../FbOpenGraphTags';
import StructuredData from '../StructuredData';
import LcpPreload from '../LcpPreload';
import MainProduct, { selectedOrFirstAvailableVariant } from '../MainProduct';

/**
 * templates/product.liquid, shared by /products/<h> and Haravan's
 * collection-scoped /collections/<c>/products/<h> (3-level breadcrumb).
 */
export default async function ProductTemplate({ product, collection = null, variantParam }: { product: Product; collection?: Collection | null; variantParam?: string | null }) {
  const variant = selectedOrFirstAvailableVariant(product, variantParam);
  return (
    <>
      <Breadcrumbs product={product} collection={collection} />
      <FbOpenGraphTags product={product} />
      <StructuredData product={product} />
      <LcpPreload product={product} />
      {variant ? <MainProduct product={product} variant={variant} /> : null}
    </>
  );
}

export async function loadProduct(handle: string): Promise<Product> {
  const product = await getProduct(decodeURIComponent(handle));
  if (!product) notFound();
  return product;
}

export async function productMetadata(handle: string) {
  const product = await getProduct(decodeURIComponent(handle));
  if (!product) return pageMetadata(null);
  return pageMetadata(product.seo_title || product.title, { description: product.seo_description || product.summary });
}

export const firstParam = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;
