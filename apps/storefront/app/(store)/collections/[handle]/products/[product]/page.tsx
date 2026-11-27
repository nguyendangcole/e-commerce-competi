import ProductTemplate, { firstParam, loadProduct, productMetadata } from '@/components/product/ProductTemplate';
import { getCollection } from '@/lib/data/queries';

type Props = { params: Promise<{ handle: string; product: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

/** templates/product.liquid on Haravan's collection-scoped URL /collections/<c>/products/<h>. */
export async function generateMetadata({ params }: Props) {
  return productMetadata((await params).product);
}

export default async function CollectionProductPage({ params, searchParams }: Props) {
  const [{ handle, product: productHandle }, sp] = await Promise.all([params, searchParams]);
  const [product, collection] = await Promise.all([loadProduct(productHandle), getCollection(decodeURIComponent(handle))]);
  return <ProductTemplate product={product} collection={collection} variantParam={firstParam(sp.variant)} />;
}
