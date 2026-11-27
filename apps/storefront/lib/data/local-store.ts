import 'server-only';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { Address, Order } from '../types';
import { getVariant } from './queries';
import { invalidateCatalog } from './catalog';
import { normalizeAddress, OutOfStockError, type CustomerRecord, type NewOrder, type Store } from './store';

/**
 * No-database backend: a JSON file at .data/store.json (git-ignored). Good
 * enough to click through register → checkout → order history locally before
 * Supabase is connected. Not for production: one process, no locking.
 */
interface LocalData {
  seq: number;
  order_seq: number;
  customers: CustomerRecord[];
  addresses: (Address & { customer_id: number })[];
  orders: Order[];
  newsletter: { email: string; source: string; created_at: string }[];
  contacts: { name: string | null; email: string; phone: string | null; body: string; created_at: string }[];
  comments: { article_id: number; author: string; email: string; body: string; status: string; created_at: string }[];
  /** variant id → units sold, subtracted from the seed stock. */
  sold: Record<number, number>;
}

const FILE = path.join(process.cwd(), '.data/store.json');
const EMPTY: LocalData = { seq: 1, order_seq: 1001, customers: [], addresses: [], orders: [], newsletter: [], contacts: [], comments: [], sold: {} };

let queue: Promise<unknown> = Promise.resolve();

async function read(): Promise<LocalData> {
  try {
    return { ...EMPTY, ...JSON.parse(await fs.readFile(FILE, 'utf8')) };
  } catch {
    return structuredClone(EMPTY);
  }
}

/** Serialize read-modify-write cycles within this process. */
function mutate<T>(fn: (d: LocalData) => T | Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    const data = await read();
    const result = await fn(data);
    await fs.mkdir(path.dirname(FILE), { recursive: true });
    await fs.writeFile(FILE, JSON.stringify(data, null, 2));
    return result;
  });
  queue = run.catch(() => undefined);
  return run;
}

export async function localInventoryAdjustments(): Promise<Record<number, number>> {
  return (await read()).sold;
}

const now = () => new Date().toISOString();

export const localStore: Store = {
  async findCustomerByEmail(email) {
    return (await read()).customers.find((c) => c.email.toLowerCase() === email.toLowerCase()) ?? null;
  },
  async findCustomerById(id) {
    return (await read()).customers.find((c) => c.id === id) ?? null;
  },
  async findCustomerByResetToken(token) {
    return (await read()).customers.find((c) => c.reset_token === token) ?? null;
  },
  createCustomer(input) {
    return mutate((d) => {
      const rec: CustomerRecord = { ...input, id: d.seq++, reset_token: null, reset_expires_at: null, created_at: now() };
      d.customers.push(rec);
      return rec;
    });
  },
  updateCustomer(id, patch) {
    return mutate((d) => {
      const c = d.customers.find((x) => x.id === id);
      if (c) Object.assign(c, patch);
    });
  },

  async listAddresses(customerId) {
    return (await read()).addresses
      .filter((a) => a.customer_id === customerId)
      .map(({ customer_id: _c, ...a }) => normalizeAddress(a));
  },
  saveAddress(customerId, address) {
    return mutate((d) => {
      const mine = d.addresses.filter((a) => a.customer_id === customerId);
      const isDefault = address.default || mine.length === 0;
      if (isDefault) mine.forEach((a) => (a.default = false));
      let saved = address.id ? mine.find((a) => a.id === address.id) : undefined;
      if (saved) Object.assign(saved, address, { default: isDefault || saved.default });
      else {
        saved = { ...address, id: d.seq++, customer_id: customerId, default: isDefault };
        d.addresses.push(saved);
      }
      const { customer_id: _c, ...out } = saved;
      return normalizeAddress(out);
    });
  },
  deleteAddress(customerId, addressId) {
    return mutate((d) => {
      d.addresses = d.addresses.filter((a) => !(a.customer_id === customerId && a.id === addressId));
      const mine = d.addresses.filter((a) => a.customer_id === customerId);
      if (mine.length && !mine.some((a) => a.default)) mine[0].default = true;
    });
  },

  async createOrder(input: NewOrder) {
    // Check stock against the live catalogue (seed stock minus units sold).
    for (const li of input.line_items) {
      const found = await getVariant(li.variant_id);
      const v = found?.variant;
      if (!v) throw new OutOfStockError(li.variant_id);
      if (v.inventory_management && v.inventory_policy === 'deny' && v.inventory_quantity < li.quantity) {
        throw new OutOfStockError(li.variant_id);
      }
    }
    const order = await mutate((d) => {
      for (const li of input.line_items) d.sold[li.variant_id] = (d.sold[li.variant_id] ?? 0) + li.quantity;
      const id = d.seq++;
      const number = d.order_seq++;
      const order: Order = {
        id,
        name: `#${number}`,
        order_number: number,
        email: input.email,
        customer_id: input.customer_id,
        created_at: now(),
        financial_status: 'pending',
        fulfillment_status: 'unfulfilled',
        cancelled: false,
        note: input.note,
        line_items: input.line_items,
        subtotal_price: input.subtotal_price,
        shipping_price: input.shipping_price,
        total_price: input.total_price,
        payment_method: input.payment_method,
        shipping_method: input.shipping_method,
        shipping_address: normalizeAddress(input.shipping_address),
        url: `/account/orders/${id}`,
      };
      d.orders.push(order);
      return order;
    });
    invalidateCatalog();
    return order;
  },
  async listOrders(customerId) {
    return (await read()).orders.filter((o) => o.customer_id === customerId).sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  },
  async getOrder(id) {
    return (await read()).orders.find((o) => o.id === id) ?? null;
  },
  async findOrderByNumber(orderNumber) {
    return (await read()).orders.find((o) => o.order_number === orderNumber) ?? null;
  },

  subscribeNewsletter(email, source) {
    return mutate((d) => {
      if (!d.newsletter.some((n) => n.email === email)) d.newsletter.push({ email, source, created_at: now() });
    });
  },
  createContactMessage(msg) {
    return mutate((d) => {
      d.contacts.push({ ...msg, created_at: now() });
    });
  },
  async listComments(articleId) {
    return (await read()).comments
      .filter((c) => c.article_id === articleId && c.status === 'published')
      .map(({ author, body, created_at }) => ({ author, body, created_at }));
  },
  createComment(articleId, c) {
    return mutate((d) => {
      d.comments.push({ article_id: articleId, ...c, status: 'pending', created_at: now() });
    });
  },
};
