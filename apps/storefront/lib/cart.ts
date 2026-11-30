import 'server-only';
import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import type { Cart, CartItem } from './types';
import { getVariant } from './data/queries';

/**
 * The cart lives in a cookie (variant ids + quantities + note) and is priced
 * against the catalogue on every read, so a price change can never be
 * stale in a shopper's cart. The JSON returned by toCart() is the Haravan
 * /cart.js payload that assets/theme.js and the drawer cart read.
 */
const COOKIE = 'cart';
const MAX_AGE = 60 * 60 * 24 * 14;

export interface RawLine {
  id: number;
  quantity: number;
  properties?: Record<string, string> | null;
}
export interface RawCart {
  token: string;
  note: string | null;
  attributes: Record<string, string>;
  items: RawLine[];
}

export class CartError extends Error {
  status: number;
  /** Shown to the shopper; also travels as a form_error code, so it must not contain a comma. */
  description: string;
  constructor(description: string, status = 422) {
    super(description);
    this.description = description;
    this.status = status;
  }
  /** Haravan/Shopify error payload shape. */
  toJSON() {
    return { status: this.status, message: 'Cart Error', description: this.description };
  }
}

function emptyCart(): RawCart {
  return { token: crypto.randomUUID(), note: null, attributes: {}, items: [] };
}

export async function readRawCart(): Promise<RawCart> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return emptyCart();
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as RawCart;
    if (!Array.isArray(parsed.items)) return emptyCart();
    return {
      token: parsed.token || crypto.randomUUID(),
      note: parsed.note ?? null,
      attributes: parsed.attributes ?? {},
      items: parsed.items.filter((l) => Number(l.id) > 0 && Number(l.quantity) > 0),
    };
  } catch {
    return emptyCart();
  }
}

export async function writeRawCart(cart: RawCart) {
  (await cookies()).set(COOKIE, Buffer.from(JSON.stringify(cart)).toString('base64url'), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: MAX_AGE,
  });
}

export async function clearCart() {
  const cart = await readRawCart();
  await writeRawCart({ ...cart, items: [], note: null });
}

/** Price a raw cart against the catalogue. Lines whose variant disappeared are dropped. */
export async function toCart(raw: RawCart): Promise<Cart> {
  const items: CartItem[] = [];
  for (const line of raw.items) {
    const found = await getVariant(line.id);
    if (!found) continue;
    const { product, variant } = found;
    const image = variant.image?.src ?? product.featured_image?.src ?? null;
    items.push({
      id: variant.id,
      key: `${variant.id}:${crypto.createHash('md5').update(JSON.stringify(line.properties ?? {})).digest('hex').slice(0, 12)}`,
      variant_id: variant.id,
      product_id: product.id,
      handle: product.handle,
      title: variant.title && variant.title !== 'Default Title' ? `${product.title} - ${variant.title}` : product.title,
      product_title: product.title,
      variant_title: variant.title === 'Default Title' ? null : variant.title,
      variant_options: variant.options,
      vendor: product.vendor,
      sku: variant.sku,
      url: `${product.url}?variant=${variant.id}`,
      image,
      price: variant.price,
      original_price: variant.price,
      compare_at_price: variant.compare_at_price,
      line_price: variant.price * line.quantity,
      original_line_price: variant.price * line.quantity,
      quantity: line.quantity,
      inventory_quantity: variant.inventory_quantity,
      inventory_management: variant.inventory_management,
      available: variant.available,
      requires_shipping: variant.requires_shipping,
      grams: variant.weight,
      properties: line.properties ?? null,
    });
  }
  const total = items.reduce((s, i) => s + i.line_price, 0);
  return {
    token: raw.token,
    note: raw.note,
    attributes: raw.attributes,
    items,
    item_count: items.reduce((s, i) => s + i.quantity, 0),
    total_price: total,
    original_total_price: total,
    total_discount: 0,
    total_weight: items.reduce((s, i) => s + i.grams * i.quantity, 0),
    requires_shipping: items.some((i) => i.requires_shipping),
    currency: 'VND',
  };
}

export async function getCart(): Promise<Cart> {
  return toCart(await readRawCart());
}

/** Largest quantity a variant can be carted at, or Infinity when untracked. */
async function stockLimit(variantId: number): Promise<number> {
  const found = await getVariant(variantId);
  if (!found) throw new CartError('Sản phẩm này không còn được bán.', 404);
  const v = found.variant;
  if (!v.available) throw new CartError(`${found.product.title} đã hết hàng.`);
  if (!v.inventory_management || v.inventory_policy === 'continue') return Infinity;
  return v.inventory_quantity;
}

/** /cart/add.js */
export async function addToCart(variantId: number, quantity: number, properties?: Record<string, string> | null) {
  if (!variantId) throw new CartError('Vui lòng chọn phân loại sản phẩm.', 422);
  const qty = Math.max(1, Math.floor(quantity) || 1);
  const cart = await readRawCart();
  const limit = await stockLimit(variantId);
  const existing = cart.items.find((l) => l.id === variantId && JSON.stringify(l.properties ?? {}) === JSON.stringify(properties ?? {}));
  const already = existing?.quantity ?? 0;
  if (already + qty > limit) {
    const found = await getVariant(variantId);
    throw new CartError(`${found?.product.title} chỉ còn ${limit} sản phẩm trong kho.`);
  }
  if (existing) existing.quantity += qty;
  else cart.items.push({ id: variantId, quantity: qty, properties: properties ?? null });
  await writeRawCart(cart);
  return cart;
}

/** /cart/change.js — id is a variant id or a line key; line is 1-based. quantity 0 removes. */
export async function changeLine(opts: { id?: string | number | null; line?: number | null; quantity: number }) {
  const cart = await readRawCart();
  let index = -1;
  if (opts.line) index = opts.line - 1;
  else if (opts.id != null) {
    const key = String(opts.id);
    const variantId = Number(key.split(':')[0]);
    index = cart.items.findIndex((l) => l.id === variantId);
  }
  if (index < 0 || index >= cart.items.length) throw new CartError('Sản phẩm này không có trong giỏ hàng.', 400);
  const qty = Math.max(0, Math.floor(opts.quantity));
  if (qty === 0) cart.items.splice(index, 1);
  else {
    const limit = await stockLimit(cart.items[index].id).catch(() => 0);
    cart.items[index].quantity = Math.min(qty, limit === Infinity ? qty : Math.max(limit, 0));
    if (cart.items[index].quantity === 0) cart.items.splice(index, 1);
  }
  await writeRawCart(cart);
  return cart;
}

/** /cart/update.js and the /cart form — updates[] quantities, note, attributes. */
export async function updateCart(params: { updates?: Record<string, number> | number[]; note?: string | null; attributes?: Record<string, string> }) {
  const cart = await readRawCart();
  if (params.updates) {
    const entries = Array.isArray(params.updates)
      ? params.updates.map((q, i) => [cart.items[i]?.id, q] as const)
      : Object.entries(params.updates).map(([k, q]) => [Number(k.split(':')[0]), q] as const);
    for (const [variantId, q] of entries) {
      if (!variantId) continue;
      const line = cart.items.find((l) => l.id === variantId);
      const limit = await stockLimit(variantId).catch(() => 0);
      const qty = Math.min(Math.max(0, Math.floor(Number(q) || 0)), limit);
      if (line) line.quantity = qty;
      else if (qty > 0) cart.items.push({ id: variantId, quantity: qty });
    }
    cart.items = cart.items.filter((l) => l.quantity > 0);
  }
  if (params.note !== undefined) cart.note = params.note;
  if (params.attributes) cart.attributes = { ...cart.attributes, ...params.attributes };
  await writeRawCart(cart);
  return cart;
}
