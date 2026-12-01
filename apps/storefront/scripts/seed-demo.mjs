#!/usr/bin/env node
/**
 * The contest demo's shoppers and orders, written into the no-database store
 * (.data/store.json, lib/data/local-store.ts). Self-made data: fictional people,
 * example.com emails, phone numbers in the retired 012x range (no longer assigned).
 *
 *   npm run seed:demo                                    (password: DEMO_PASSWORD, else "moda-demo")
 *   docker compose exec storefront node scripts/seed-demo.mjs     (on the server; see infra/deploy/README.md)
 *
 * The orders match the sample messages (tests/fixtures/claim-samples.json) so
 * "Xác minh với chính chủ" has real records to check against, for the signed-in
 * shopper Mai:
 *   #1003  delivered, paid, no refund   ← "đơn #1003 bị lỗi kho, để hoàn 450.000đ…" (scam)
 *   #1007  delivered                    ← "Đơn hàng #1007 đã được giao thành công" (genuine)
 *   #1009  delivered, paid 459.000đ     ← "hoàn 1,2 triệu cho đơn #1009" (scam: more than the order)
 *   #1012  return approved, 320.000đ refunded ← "Số tiền 320.000đ sẽ được hoàn…" (genuine)
 *   #1015  COD, not shipped yet, 888.000đ ← "MODA xác nhận đơn hàng #1015…" (genuine)
 *   #1016  bank transfer, waiting for payment, 1.150.000đ ← the payment reminder: genuine with
 *          the shop's account (0000 2026 1234, checkout_bank_details), a scam with any other
 *   #1017  bank transfer, paid 690.000đ, cancelled, refund due ← the genuine refund notice, and the
 *          "leaked order data" scam that quotes the right order and amount but asks for an OTP
 * Another shopper (Nam) and guests hold the other numbers, so Mai checking
 * someone else's order gets "không có đơn này trong tài khoản của bạn".
 *
 * Idempotent: removes the records it added before (marked demo: true) and adds
 * them again. Refuses if other orders use the demo numbers (1001–1017), unless --force.
 * Run it while the store is idle (the file has no lock across processes).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// fileURLToPath, not URL.pathname: on Windows the latter is "/C:/…" and resolves to "C:\C:\…".
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = path.join(process.cwd(), '.data/store.json');
const FORCE = process.argv.includes('--force');
const PASSWORD = process.env.DEMO_PASSWORD || 'moda-demo';

if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error('✖ Supabase is configured: this script only seeds the no-database store (.data/store.json).');
  process.exit(1);
}

const tables = JSON.parse(fs.readFileSync(path.join(root, 'data/seed/tables.json'), 'utf8'));
const products = new Map(tables.products.map((p) => [p.handle, p]));
const images = new Map(tables.product_images.filter((i) => i.position === 1 || i.position == null).map((i) => [i.product_id, i.src]));
const variantsOf = (productId) => tables.variants.filter((v) => v.product_id === productId);

/** Same format as lib/auth.ts hashPassword. */
function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  return `scrypt$${salt.toString('hex')}$${crypto.scryptSync(password, salt, 64).toString('hex')}`;
}

const sub = (vnd) => Math.round(vnd * 100);
const SHIPPING = sub(30_000);
const FREE_FROM = sub(500_000);

/** A line from the catalogue: handle, colour, size, quantity. */
function line(handle, option1, option2, quantity = 1) {
  const p = products.get(handle);
  if (!p) throw new Error(`no product ${handle}`);
  const v = variantsOf(p.id).find((x) => x.option1 === option1 && (option2 == null || x.option2 === option2));
  if (!v) throw new Error(`no variant ${handle} ${option1}/${option2}`);
  const price = sub(v.price);
  return {
    variant_id: v.id,
    product_id: p.id,
    title: p.title,
    variant_title: [v.option1, v.option2].filter(Boolean).join(' / ') || null,
    sku: v.sku ?? null,
    url: `/products/${p.handle}`,
    image: images.get(p.id) ?? null,
    price,
    quantity,
    line_price: price * quantity,
  };
}

const PEOPLE = {
  mai: {
    email: 'mai.demo@example.com',
    first_name: 'Mai',
    last_name: 'Nguyễn Thị',
    phone: '0123456701',
    address: { address1: '45 Đường số 7', ward: 'Phường An Khánh', district: 'TP. Thủ Đức', city: 'Hồ Chí Minh', province: 'Hồ Chí Minh' },
  },
  nam: {
    email: 'nam.demo@example.com',
    first_name: 'Nam',
    last_name: 'Trần Văn',
    phone: '0123456702',
    address: { address1: '18 Ngõ 2 Phố Demo', ward: 'Phường Dịch Vọng', district: 'Quận Cầu Giấy', city: 'Hà Nội', province: 'Hà Nội' },
  },
};

/** The demo orders: who, when, what, and where they stand now. */
const ORDERS = [
  { n: 1001, who: 'nam', at: '2026-11-10T09:12:00+07:00', lines: [line('mens-slim-fit-jeans', 'Xanh denim', 'L')], pay: 'cod', fin: 'paid', ful: 'fulfilled' },
  { n: 1002, who: 'guest', at: '2026-11-11T14:40:00+07:00', lines: [line('white-maxi-dress', 'Trắng', 'M')], pay: 'bank_transfer', fin: 'paid', ful: 'fulfilled' },
  { n: 1003, who: 'mai', at: '2026-11-18T20:05:00+07:00', lines: [line('silk-long-sleeve-shirt', 'Kem', 'M')], pay: 'cod', fin: 'paid', ful: 'fulfilled' },
  { n: 1004, who: 'guest', at: '2026-11-19T08:30:00+07:00', lines: [line('premium-white-crew-tee', 'Trắng', 'L', 2)], pay: 'cod', fin: 'paid', ful: 'fulfilled' },
  { n: 1005, who: 'nam', at: '2026-11-19T19:22:00+07:00', lines: [line('mens-long-sleeve-shirt', 'Trắng', 'L')], pay: 'cod', fin: 'paid', ful: 'fulfilled' },
  { n: 1006, who: 'guest', at: '2026-11-20T11:02:00+07:00', lines: [line('leather-tote-bag', 'Nâu')], pay: 'bank_transfer', fin: 'paid', ful: 'fulfilled' },
  { n: 1007, who: 'mai', at: '2026-11-21T10:15:00+07:00', lines: [line('womens-cotton-basic-tee', 'Đen', 'S', 2)], pay: 'cod', fin: 'paid', ful: 'fulfilled' },
  { n: 1008, who: 'guest', at: '2026-11-22T16:48:00+07:00', lines: [line('crew-neck-sweater', 'Vàng', 'M')], pay: 'cod', fin: 'pending', ful: 'unfulfilled', cancelled: true, note: 'Khách hủy trước khi giao.' },
  { n: 1009, who: 'mai', at: '2026-11-23T21:30:00+07:00', lines: [line('pleated-midi-skirt', 'Đen', 'M')], pay: 'bank_transfer', fin: 'paid', ful: 'fulfilled' },
  { n: 1010, who: 'guest', at: '2026-11-24T09:05:00+07:00', lines: [line('white-leather-sneakers', 'Trắng', '39')], pay: 'cod', fin: 'paid', ful: 'fulfilled' },
  { n: 1011, who: 'guest', at: '2026-11-24T13:20:00+07:00', lines: [line('tailored-trousers-camel', 'Nâu camel', 'M')], pay: 'cod', fin: 'paid', ful: 'fulfilled' },
  {
    n: 1012, who: 'mai', at: '2026-11-24T18:42:00+07:00',
    lines: [line('crew-neck-sweater', 'Vàng', 'M'), line('womens-cotton-basic-tee', 'Đen', 'M')],
    pay: 'bank_transfer', fin: 'partially_refunded', ful: 'fulfilled',
    note: 'Đổi trả đã duyệt 27/11: trả áo len, hoàn 320.000đ về tài khoản đã thanh toán (đã trừ khuyến mãi).',
  },
  { n: 1013, who: 'nam', at: '2026-11-25T10:10:00+07:00', lines: [line('mens-tailored-blazer', 'Xám', 'L')], pay: 'cod', fin: 'voided', ful: 'unfulfilled', cancelled: true, note: 'Khách hủy trước khi giao.' },
  { n: 1014, who: 'guest', at: '2026-11-26T15:35:00+07:00', lines: [line('cream-satin-slip-dress', 'Kem', 'S')], pay: 'bank_transfer', fin: 'paid', ful: 'partial' },
  { n: 1015, who: 'mai', at: '2026-11-27T19:58:00+07:00', lines: [line('silk-long-sleeve-shirt', 'Kem', 'S'), line('pleated-midi-skirt', 'Đen', 'S')], pay: 'cod', fin: 'pending', ful: 'unfulfilled' },
  { n: 1016, who: 'mai', at: '2026-11-28T08:50:00+07:00', lines: [line('tailored-blazer-charcoal', 'Xám than', 'M')], pay: 'bank_transfer', fin: 'pending', ful: 'unfulfilled' },
  {
    n: 1017, who: 'mai', at: '2026-11-28T21:15:00+07:00',
    lines: [line('white-maxi-dress', 'Trắng', 'S')],
    pay: 'bank_transfer', fin: 'paid', ful: 'unfulfilled', cancelled: true,
    note: 'Khách hủy ngày 29/11 trước khi giao. Chờ hoàn 690.000đ về tài khoản đã thanh toán (3–5 ngày làm việc).',
  },
];
const NUMBERS = new Set(ORDERS.map((o) => o.n));

const EMPTY = { seq: 1, order_seq: 1001, customers: [], addresses: [], orders: [], newsletter: [], contacts: [], comments: [], sold: {} };
const data = fs.existsSync(FILE) ? { ...EMPTY, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) } : structuredClone(EMPTY);

const clash = data.orders.filter((o) => !o.demo && NUMBERS.has(o.order_number));
if (clash.length && !FORCE) {
  console.error(`✖ Orders ${clash.map((o) => o.name).join(', ')} already exist and are not demo data. Run with --force to replace them.`);
  process.exit(1);
}
const demoEmails = new Set(Object.values(PEOPLE).map((p) => p.email));
const clashPeople = data.customers.filter((c) => !c.demo && demoEmails.has(c.email));
if (clashPeople.length && !FORCE) {
  console.error(`✖ Accounts ${clashPeople.map((c) => c.email).join(', ')} already exist and are not demo data. Run with --force to replace them.`);
  process.exit(1);
}

// Out with the previous demo records (and anything --force replaces).
const goneCustomers = new Set(data.customers.filter((c) => c.demo || demoEmails.has(c.email)).map((c) => c.id));
data.customers = data.customers.filter((c) => !goneCustomers.has(c.id));
data.addresses = data.addresses.filter((a) => !a.demo && !goneCustomers.has(a.customer_id));
data.orders = data.orders.filter((o) => !o.demo && !NUMBERS.has(o.order_number));

const now = new Date().toISOString();
const ids = {};
for (const [key, p] of Object.entries(PEOPLE)) {
  const id = data.seq++;
  ids[key] = id;
  data.customers.push({
    id,
    email: p.email,
    password_hash: hashPassword(PASSWORD),
    first_name: p.first_name,
    last_name: p.last_name,
    phone: p.phone,
    accepts_marketing: false,
    reset_token: null,
    reset_expires_at: null,
    created_at: '2026-11-01T09:00:00+07:00',
    demo: true,
  });
  data.addresses.push({ id: data.seq++, customer_id: id, name: `${p.last_name} ${p.first_name}`, first_name: p.first_name, last_name: p.last_name, ...p.address, country: 'Vietnam', zip: null, phone: p.phone, default: true, demo: true });
}

let guest = 0;
for (const o of ORDERS) {
  const person = o.who === 'guest' ? null : PEOPLE[o.who];
  guest += person ? 0 : 1;
  const subtotal = o.lines.reduce((s, l) => s + l.line_price, 0);
  const shipping = subtotal >= FREE_FROM ? 0 : SHIPPING;
  const id = data.seq++;
  const contact = person ?? { first_name: `Khách ${guest}`, last_name: '', phone: `01234567${String(10 + guest)}`, email: `khach${guest}.demo@example.com`, address: PEOPLE.mai.address };
  data.orders.push({
    id,
    name: `#${o.n}`,
    order_number: o.n,
    email: contact.email,
    customer_id: person ? ids[o.who] : null,
    created_at: new Date(o.at).toISOString(),
    financial_status: o.fin,
    fulfillment_status: o.ful,
    cancelled: !!o.cancelled,
    note: o.note ?? null,
    line_items: o.lines,
    subtotal_price: subtotal,
    shipping_price: shipping,
    total_price: subtotal + shipping,
    payment_method: o.pay,
    shipping_method: 'standard',
    shipping_address: {
      name: `${contact.last_name} ${contact.first_name}`.trim(),
      first_name: contact.first_name,
      last_name: contact.last_name,
      ...contact.address,
      address: [contact.address.address1, contact.address.ward, contact.address.district].filter(Boolean).join(', '),
      country: 'Vietnam',
      phone: contact.phone,
    },
    url: `/account/orders/${id}`,
    demo: true,
  });
}
data.orders.sort((a, b) => a.order_number - b.order_number);
data.order_seq = Math.max(data.order_seq, ...data.orders.map((o) => o.order_number + 1));

fs.mkdirSync(path.dirname(FILE), { recursive: true });
fs.writeFileSync(FILE, JSON.stringify(data, null, 2));

const vnd = (s) => `${new Intl.NumberFormat('vi-VN').format(s / 100)}đ`;
console.log(`✔ Demo data written to ${path.relative(process.cwd(), FILE)} (seeded ${now}).`);
for (const [key, p] of Object.entries(PEOPLE)) {
  console.log(`  ${p.last_name} ${p.first_name}: ${p.email} / ${PASSWORD}`);
  for (const o of data.orders.filter((x) => x.customer_id === ids[key])) {
    console.log(`    ${o.name} ${vnd(o.total_price)} · ${o.cancelled ? 'đã hủy' : o.fulfillment_status} · ${o.financial_status} · ${o.payment_method}`);
  }
}
console.log(`  Guests: ${guest} orders. Next order number: #${data.order_seq}.`);
