import 'server-only';
import type { Address, Customer, Order, OrderLineItem } from '../types';
import { isDatabaseConfigured } from './supabase';

/**
 * The write side: customers, addresses, orders, newsletter, contact form and
 * blog comments. Two interchangeable backends:
 *
 *   Supabase configured → lib/data/supabase-store.ts (tables in supabase/schema.sql)
 *   otherwise           → lib/data/local-store.ts    (a JSON file in .data/, for local dev)
 *
 * Money in and out of this module is in subunits (×100), like everywhere else
 * in the app; the Supabase backend converts to plain VND at the boundary.
 */

export interface CustomerRecord {
  id: number;
  email: string;
  password_hash: string | null;
  first_name: string;
  last_name: string;
  phone: string | null;
  accepts_marketing: boolean;
  reset_token: string | null;
  reset_expires_at: string | null;
  created_at: string;
}

export interface NewOrder {
  customer_id: number | null;
  email: string;
  phone: string | null;
  note: string | null;
  payment_method: string;
  shipping_method: string;
  subtotal_price: number;
  shipping_price: number;
  total_price: number;
  shipping_address: Address;
  line_items: OrderLineItem[];
}

export class OutOfStockError extends Error {
  constructor(public variantId: number) {
    super('An item is sold out or not available in that quantity.');
  }
}

export interface Store {
  findCustomerByEmail(email: string): Promise<CustomerRecord | null>;
  findCustomerById(id: number): Promise<CustomerRecord | null>;
  findCustomerByResetToken(token: string): Promise<CustomerRecord | null>;
  createCustomer(input: Omit<CustomerRecord, 'id' | 'created_at' | 'reset_token' | 'reset_expires_at'>): Promise<CustomerRecord>;
  updateCustomer(id: number, patch: Partial<Omit<CustomerRecord, 'id'>>): Promise<void>;

  listAddresses(customerId: number): Promise<Address[]>;
  saveAddress(customerId: number, address: Address): Promise<Address>;
  deleteAddress(customerId: number, addressId: number): Promise<void>;

  /** Validates and decrements stock atomically per line, then records the order. */
  createOrder(order: NewOrder): Promise<Order>;
  listOrders(customerId: number): Promise<Order[]>;
  getOrder(id: number): Promise<Order | null>;
  /** By the number the shopper sees (#1003 → 1003), for the assistant's order lookup. */
  findOrderByNumber(orderNumber: number): Promise<Order | null>;

  subscribeNewsletter(email: string, source: string): Promise<void>;
  createContactMessage(msg: { name: string | null; email: string; phone: string | null; body: string }): Promise<void>;
  createComment(articleId: number, c: { author: string; email: string; body: string }): Promise<void>;
  /** Published (moderated) comments, oldest first. */
  listComments(articleId: number): Promise<ArticleComment[]>;
}

export interface ArticleComment {
  author: string;
  body: string;
  created_at: string;
}

let impl: Promise<Store> | null = null;

export function store(): Promise<Store> {
  impl ??= isDatabaseConfigured()
    ? import('./supabase-store').then((m) => m.supabaseStore)
    : import('./local-store').then((m) => m.localStore);
  return impl;
}

/** Customer record + addresses + orders → the Liquid `customer` object. */
export async function toCustomer(rec: CustomerRecord): Promise<Customer> {
  const s = await store();
  const [addresses, orders] = await Promise.all([s.listAddresses(rec.id), s.listOrders(rec.id)]);
  const name = `${rec.first_name} ${rec.last_name}`.trim() || rec.email;
  return {
    id: rec.id,
    email: rec.email,
    first_name: rec.first_name,
    last_name: rec.last_name,
    name,
    phone: rec.phone,
    accepts_marketing: rec.accepts_marketing,
    addresses,
    default_address: addresses.find((a) => a.default) ?? addresses[0] ?? null,
    orders_count: orders.length,
    total_spent: orders.filter((o) => !o.cancelled).reduce((sum, o) => sum + o.total_price, 0),
  };
}

/** Fill the derived Address fields the templates print. */
export function normalizeAddress(a: Address): Address {
  const name = a.name || `${a.last_name ?? ''} ${a.first_name ?? ''}`.trim();
  const address = [a.address1, a.address2, a.ward, a.district].filter(Boolean).join(', ');
  return { country: 'Vietnam', ...a, name, address };
}
