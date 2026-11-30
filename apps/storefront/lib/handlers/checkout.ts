import 'server-only';
import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import type { Order, OrderLineItem, Settings } from '../types';
import { sessionCustomerId, sign } from '../auth';
import { clearCart, getCart } from '../cart';
import { getSettings } from '../data/queries';
import { OutOfStockError, store } from '../data/store';
import { formRedirectUrl, isEmail } from '../forms';
import type { FormBody } from './types';
import { siteUrl } from '../origin';

/**
 * POST /checkout — the storefront's own checkout (Haravan hosted it, so there
 * is no Liquid). Validates, prices the cart server-side, records the order
 * (stock checked atomically in the store), empties the cart and sends the
 * shopper to /checkout/thank-you/<id>, which a short-lived signed cookie
 * unlocks for guests.
 */
export const SHIPPING_METHODS: Record<string, string> = { standard: 'Giao hàng tiêu chuẩn' };
export const PAYMENT_METHODS: Record<string, string> = {
  cod: 'Thanh toán khi nhận hàng (COD)',
  bank_transfer: 'Chuyển khoản ngân hàng',
};

/** 30.000₫ in subunits. */
export const STANDARD_SHIPPING_PRICE = 3_000_000;

/** Free at or above settings.free_shipping_threshold (VND), else the flat rate. */
export function shippingPrice(subtotal: number, settings: Settings): number {
  const threshold = (parseInt(String(settings.free_shipping_threshold ?? '0'), 10) || 0) * 100;
  return threshold > 0 && subtotal >= threshold ? 0 : STANDARD_SHIPPING_PRICE;
}

/** Fields of the checkout form, in page order; `checkout[<name>]` in the POST. */
export const CHECKOUT_FIELDS = ['email', 'phone', 'name', 'address1', 'ward', 'district', 'province'] as const;

const ORDER_COOKIE = 'checkout_order';
const ORDER_COOKIE_MAX_AGE = 60 * 60;

const signOrder = (value: string) => sign(`checkout:${value}`);

/** The order's owner, or the browser that just placed it (signed cookie, 1 hour). */
export async function canViewOrder(order: Order): Promise<boolean> {
  const customerId = await sessionCustomerId();
  if (customerId && order.customer_id === customerId) return true;
  const raw = (await cookies()).get(ORDER_COOKIE)?.value ?? '';
  const [id, exp, sig] = raw.split('.');
  if (!id || !exp || !sig || Number(id) !== order.id || Number(exp) < Date.now() / 1000) return false;
  const expected = signOrder(`${id}.${exp}`);
  return sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

const isPhone = (s: string) => /^\+?\d{9,12}$/.test(s.replace(/[\s.-]/g, ''));

export async function handleCheckoutForm(req: NextRequest, path: string[], body: FormBody): Promise<NextResponse | null> {
  if (path.length !== 1 || path[0] !== 'checkout') return null;

  const cart = await getCart();
  if (!cart.items.length) return NextResponse.redirect(siteUrl(req, '/cart'), 303);

  const c = body.group('checkout');
  const v = Object.fromEntries(CHECKOUT_FIELDS.map((k) => [k, (c[k] ?? '').trim()])) as Record<(typeof CHECKOUT_FIELDS)[number], string>;
  const note = (body.get('note') ?? '').trim();
  const shippingMethod = body.get('shipping_method') ?? 'standard';
  const paymentMethod = body.get('payment_method') ?? '';
  const values: Record<string, string> = { ...v, note, payment_method: paymentMethod };

  const errors: string[] = [];
  for (const k of CHECKOUT_FIELDS) if (!v[k]) errors.push(`missing_${k}`);
  if (v.email && !isEmail(v.email)) errors.push('email_invalid');
  if (v.phone && !isPhone(v.phone)) errors.push('phone_invalid');
  if (!(paymentMethod in PAYMENT_METHODS)) errors.push('missing_payment_method');
  if (!(shippingMethod in SHIPPING_METHODS)) errors.push('missing_shipping_method');
  const fail = (error: string) => NextResponse.redirect(formRedirectUrl(req, '/checkout', 'checkout', { error, values }, 'checkout_form'), 303);
  if (errors.length) return fail(errors.join(','));

  const lineItems: OrderLineItem[] = cart.items.map((i) => ({
    variant_id: i.variant_id,
    product_id: i.product_id,
    title: i.product_title,
    variant_title: i.variant_title,
    sku: i.sku,
    url: i.url,
    image: i.image,
    price: i.price,
    quantity: i.quantity,
    line_price: i.line_price,
  }));
  const subtotal = cart.total_price;
  const shipping = shippingPrice(subtotal, await getSettings());

  let order: Order;
  try {
    order = await (await store()).createOrder({
      customer_id: await sessionCustomerId(),
      email: v.email.toLowerCase(),
      phone: v.phone,
      note: note || null,
      payment_method: paymentMethod,
      shipping_method: shippingMethod,
      subtotal_price: subtotal,
      shipping_price: shipping,
      total_price: subtotal + shipping,
      shipping_address: {
        name: v.name,
        address1: v.address1,
        // Ward and district print where the account templates print address2 and city.
        address2: v.ward,
        city: v.district,
        province: v.province,
        phone: v.phone,
        country: 'Vietnam',
      },
      line_items: lineItems,
    });
  } catch (err) {
    if (err instanceof OutOfStockError) return fail('out_of_stock');
    console.error('[checkout] createOrder failed', err);
    return fail('server');
  }

  await clearCart();
  const exp = Math.floor(Date.now() / 1000) + ORDER_COOKIE_MAX_AGE;
  const payload = `${order.id}.${exp}`;
  (await cookies()).set(ORDER_COOKIE, `${payload}.${signOrder(payload)}`, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/checkout',
    maxAge: ORDER_COOKIE_MAX_AGE,
  });
  return NextResponse.redirect(siteUrl(req, `/checkout/thank-you/${order.id}`), 303);
}
