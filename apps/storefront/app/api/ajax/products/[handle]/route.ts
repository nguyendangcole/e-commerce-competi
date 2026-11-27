import { NextResponse } from 'next/server';
import { getProduct } from '@/lib/data/queries';
import type { Product } from '@/lib/types';

export const dynamic = 'force-dynamic';

/** GET /products/<handle>.js — Haravan's product JSON (prices in subunits). */
export async function GET(_req: Request, { params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const product = await getProduct(decodeURIComponent(handle));
  if (!product) return NextResponse.json({ status: 404, message: 'Not Found' }, { status: 404 });
  return NextResponse.json(productJson(product));
}

function productJson(p: Product) {
  return {
    id: p.id,
    title: p.title,
    handle: p.handle,
    description: p.description,
    published_at: p.created_at,
    created_at: p.created_at,
    vendor: p.vendor,
    type: p.type,
    tags: p.tags,
    price: p.price,
    price_min: p.price_min,
    price_max: p.price_max,
    price_varies: p.price_varies,
    compare_at_price: p.compare_at_price,
    compare_at_price_min: p.compare_at_price_min,
    compare_at_price_max: p.compare_at_price_max,
    available: p.available,
    url: p.url,
    images: p.images.map((i) => i.src),
    featured_image: p.featured_image?.src ?? null,
    options: p.options.map((name, i) => ({
      name,
      position: i + 1,
      values: [...new Set(p.variants.map((v) => v.options[i]).filter(Boolean))],
    })),
    variants: p.variants.map((v) => ({
      id: v.id,
      title: v.title,
      option1: v.option1,
      option2: v.option2,
      option3: v.option3,
      options: v.options,
      sku: v.sku,
      barcode: v.barcode,
      price: v.price,
      compare_at_price: v.compare_at_price,
      available: v.available,
      inventory_quantity: v.inventory_quantity,
      inventory_management: v.inventory_management,
      inventory_policy: v.inventory_policy,
      requires_shipping: v.requires_shipping,
      weight: v.weight,
      featured_image: v.image ? { id: v.image.id, src: v.image.src, alt: v.image.alt, variant_ids: [v.id] } : null,
    })),
  };
}
