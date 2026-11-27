import 'server-only';
import type { Address, Order } from '../types';
import { must, supabase } from './supabase';
import { invalidateCatalog } from './catalog';
import { normalizeAddress, OutOfStockError, type CustomerRecord, type Store } from './store';

/** Supabase backend for the write side. Tables: supabase/schema.sql. */

const toVnd = (sub: number) => Math.round(sub / 100);
const toSub = (vnd: number | string | null) => Math.round(Number(vnd) || 0) * 100;

function addressFromRow(r: any): Address {
  return normalizeAddress({
    id: r.id,
    name: '',
    first_name: r.first_name,
    last_name: r.last_name,
    company: r.company,
    address1: r.address1,
    address2: r.address2,
    ward: r.ward,
    district: r.district,
    city: r.city,
    province: r.province,
    country: r.country,
    zip: r.zip,
    phone: r.phone,
    default: r.is_default,
  });
}

function orderFromRow(r: any): Order {
  return {
    id: r.id,
    name: `#${r.order_number}`,
    order_number: r.order_number,
    email: r.email,
    customer_id: r.customer_id,
    created_at: r.created_at,
    financial_status: r.financial_status,
    fulfillment_status: r.fulfillment_status,
    cancelled: r.cancelled,
    note: r.note,
    payment_method: r.payment_method,
    shipping_method: r.shipping_method,
    subtotal_price: toSub(r.subtotal_price),
    shipping_price: toSub(r.shipping_price),
    total_price: toSub(r.total_price),
    shipping_address: normalizeAddress(r.shipping_address ?? {}),
    url: `/account/orders/${r.id}`,
    line_items: (r.order_line_items ?? []).map((li: any) => ({
      variant_id: li.variant_id,
      product_id: li.product_id,
      title: li.title,
      variant_title: li.variant_title,
      sku: li.sku,
      url: li.url,
      image: li.image_url,
      price: toSub(li.price),
      quantity: li.quantity,
      line_price: toSub(li.price) * li.quantity,
    })),
  };
}

const db = () => supabase()!;

export const supabaseStore: Store = {
  async findCustomerByEmail(email) {
    return must(await db().from('customers').select('*').ilike('email', email).maybeSingle(), 'customers') as CustomerRecord | null;
  },
  async findCustomerById(id) {
    return must(await db().from('customers').select('*').eq('id', id).maybeSingle(), 'customers') as CustomerRecord | null;
  },
  async findCustomerByResetToken(token) {
    return must(await db().from('customers').select('*').eq('reset_token', token).maybeSingle(), 'customers') as CustomerRecord | null;
  },
  async createCustomer(input) {
    return must(await db().from('customers').insert(input).select('*').single(), 'customers insert') as CustomerRecord;
  },
  async updateCustomer(id, patch) {
    must(await db().from('customers').update(patch).eq('id', id), 'customers update');
  },

  async listAddresses(customerId) {
    const rows = must(await db().from('customer_addresses').select('*').eq('customer_id', customerId).order('id'), 'addresses') as any[];
    return rows.map(addressFromRow);
  },
  async saveAddress(customerId, a) {
    const existing = must(await db().from('customer_addresses').select('id, is_default').eq('customer_id', customerId), 'addresses') as any[];
    // An edit keeps the default flag unless it is being set (same as local-store).
    const wasDefault = !!a.id && existing.some((r) => r.id === a.id && r.is_default);
    const isDefault = !!a.default || wasDefault || existing.length === 0;
    if (isDefault && !wasDefault) must(await db().from('customer_addresses').update({ is_default: false }).eq('customer_id', customerId), 'addresses');
    const row = {
      customer_id: customerId,
      first_name: a.first_name ?? '',
      last_name: a.last_name ?? '',
      company: a.company ?? null,
      address1: a.address1,
      address2: a.address2 ?? null,
      ward: a.ward ?? null,
      district: a.district ?? null,
      city: a.city,
      province: a.province,
      country: a.country ?? 'Vietnam',
      zip: a.zip ?? null,
      phone: a.phone,
      is_default: isDefault,
    };
    const res = a.id
      ? await db().from('customer_addresses').update(row).eq('id', a.id).eq('customer_id', customerId).select('*').single()
      : await db().from('customer_addresses').insert(row).select('*').single();
    return addressFromRow(must(res, 'address save'));
  },
  async deleteAddress(customerId, addressId) {
    must(await db().from('customer_addresses').delete().eq('id', addressId).eq('customer_id', customerId), 'address delete');
    const rest = must(await db().from('customer_addresses').select('id, is_default').eq('customer_id', customerId).order('id'), 'addresses') as any[];
    if (rest.length && !rest.some((r) => r.is_default)) {
      must(await db().from('customer_addresses').update({ is_default: true }).eq('id', rest[0].id), 'addresses');
    }
  },

  async createOrder(input) {
    // Reserve stock line by line; roll back what was taken if any line fails.
    const taken: { id: number; qty: number }[] = [];
    for (const li of input.line_items) {
      const ok = must(await db().rpc('decrement_inventory', { p_variant_id: li.variant_id, p_quantity: li.quantity }), 'decrement_inventory');
      if (!ok) {
        for (const t of taken) {
          const cur = must(await db().from('variants').select('inventory_quantity').eq('id', t.id).single(), 'variants') as any;
          await db().from('variants').update({ inventory_quantity: cur.inventory_quantity + t.qty }).eq('id', t.id);
        }
        throw new OutOfStockError(li.variant_id);
      }
      taken.push({ id: li.variant_id, qty: li.quantity });
    }

    const order = must(
      await db()
        .from('orders')
        .insert({
          customer_id: input.customer_id,
          email: input.email,
          phone: input.phone,
          note: input.note,
          payment_method: input.payment_method,
          shipping_method: input.shipping_method,
          subtotal_price: toVnd(input.subtotal_price),
          shipping_price: toVnd(input.shipping_price),
          total_price: toVnd(input.total_price),
          shipping_address: input.shipping_address,
        })
        .select('*')
        .single(),
      'orders insert'
    ) as any;

    must(
      await db()
        .from('order_line_items')
        .insert(
          input.line_items.map((li) => ({
            order_id: order.id,
            variant_id: li.variant_id,
            product_id: li.product_id,
            title: li.title,
            variant_title: li.variant_title,
            sku: li.sku,
            url: li.url,
            image_url: li.image,
            price: toVnd(li.price),
            quantity: li.quantity,
          }))
        ),
      'order_line_items insert'
    );
    invalidateCatalog();
    return orderFromRow({ ...order, order_line_items: input.line_items.map((li) => ({ ...li, image_url: li.image, price: toVnd(li.price) })) });
  },
  async listOrders(customerId) {
    const rows = must(
      await db().from('orders').select('*, order_line_items(*)').eq('customer_id', customerId).order('created_at', { ascending: false }),
      'orders'
    ) as any[];
    return rows.map(orderFromRow);
  },
  async getOrder(id) {
    const row = must(await db().from('orders').select('*, order_line_items(*)').eq('id', id).maybeSingle(), 'orders');
    return row ? orderFromRow(row) : null;
  },
  async findOrderByNumber(orderNumber) {
    const row = must(await db().from('orders').select('*, order_line_items(*)').eq('order_number', orderNumber).maybeSingle(), 'orders');
    return row ? orderFromRow(row) : null;
  },

  async subscribeNewsletter(email, source) {
    must(await db().from('newsletter_subscribers').upsert({ email, source }, { onConflict: 'email', ignoreDuplicates: true }), 'newsletter');
  },
  async createContactMessage(msg) {
    must(await db().from('contact_messages').insert(msg), 'contact_messages');
  },
  async listComments(articleId) {
    return must(
      await db().from('article_comments').select('author, body, created_at').eq('article_id', articleId).eq('status', 'published').order('created_at'),
      'article_comments'
    ) as { author: string; body: string; created_at: string }[];
  },
  async createComment(articleId, c) {
    must(await db().from('article_comments').insert({ article_id: articleId, ...c }), 'article_comments');
  },
};
