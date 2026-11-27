import ProductTemplate, { firstParam, loadProduct, productMetadata } from '@/components/product/ProductTemplate';

type Props = { params: Promise<{ handle: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

/** templates/product.liquid — /products/<handle>[?variant=<id>]. */
export async function generateMetadata({ params }: Props) {
  return productMetadata((await params).handle);
}

export default async function ProductPage({ params, searchParams }: Props) {
  const [{ handle }, sp] = await Promise.all([params, searchParams]);
  const product = await loadProduct(handle);
  return <ProductTemplate product={product} variantParam={firstParam(sp.variant)} />;
}
