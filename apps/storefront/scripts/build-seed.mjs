#!/usr/bin/env node
/**
 * Builds data/seed/tables.json — the demo store as database rows.
 *
 * Input:  data/products_import.csv   (the theme's Haravan import file, unchanged)
 *         data/settings_schema.json  (defaults for every Theme Customizer setting)
 *         data/settings_data.json    (the values the demo store saved)
 *         scripts/content-seed.mjs   (menus, pages, blog posts, demo wiring)
 * Output: data/seed/tables.json, shaped exactly like the tables in
 *         supabase/schema.sql so the same rows feed both the no-database mode
 *         and `npm run seed:supabase`.
 *
 * Run: npm run seed:build
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'csv-parse/sync';
import { menus, pages, blogs, articles, shop, settingsOverrides, extraCollections } from './content-seed.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p));

// ---------------------------------------------------------------------------
// Theme settings: schema defaults, then saved values, then demo wiring.
// ---------------------------------------------------------------------------
const schema = JSON.parse(read('data/settings_schema.json'));
const saved = JSON.parse(read('data/settings_data.json')).current || {};
const themeSettings = {};
for (const group of schema) {
  for (const s of group.settings || []) {
    if (s.id && s.default !== undefined) themeSettings[s.id] = s.default;
  }
}
Object.assign(themeSettings, saved, settingsOverrides);

// ---------------------------------------------------------------------------
// Products from the Haravan import CSV. Four row shapes (docs/DEMO-STORE.md):
// product, variant, image, collection — all keyed by the Url column.
// ---------------------------------------------------------------------------
const rows = parse(read('data/products_import.csv'), { bom: true, columns: true, relax_column_count: true });
const col = (r, k) => (r[k] ?? '').trim();
const vnd = (v) => (v === '' ? 0 : Math.round(Number(String(v).replace(/[^\d.]/g, '')) || 0));

const products = [];
const productImages = [];
const variants = [];
const collections = [];
const collectionProducts = [];
const byHandle = new Map();
const imageIdBySrc = new Map(); // `${productId}|${src}` → image id
let productId = 1000;
let imageId = 5000;
let variantId = 100000;

function addImage(p, src, alt) {
  if (!src) return null;
  const key = `${p.id}|${src}`;
  if (imageIdBySrc.has(key)) return imageIdBySrc.get(key);
  const id = ++imageId;
  const position = productImages.filter((i) => i.product_id === p.id).length + 1;
  productImages.push({ id, product_id: p.id, src, alt: alt || null, position });
  imageIdBySrc.set(key, id);
  return id;
}

function addToCollection(p, handle, title) {
  if (!handle) return;
  let c = collections.find((x) => x.handle === handle);
  if (!c) {
    c = { id: 2000 + collections.length + 1, handle, title: title || handle, description: '', image_url: null, sort_order: 'manual', rule_tags: null, published: true };
    collections.push(c);
  }
  if (collectionProducts.some((cp) => cp.collection_id === c.id && cp.product_id === p.id)) return;
  const position = collectionProducts.filter((cp) => cp.collection_id === c.id).length + 1;
  collectionProducts.push({ collection_id: c.id, product_id: p.id, position });
}

let createdOffset = 0;
for (const r of rows) {
  const handle = col(r, 'Url');
  if (!handle) continue;
  let p = byHandle.get(handle);

  if (!p && col(r, 'Tên')) {
    const options = [col(r, 'Thuộc tính 1'), col(r, 'Thuộc tính 2'), col(r, 'Thuộc tính 3')].filter(Boolean);
    p = {
      id: ++productId,
      handle,
      title: col(r, 'Tên'),
      description: r['Mô tả'] || '',
      summary: col(r, 'Trích dẫn'),
      vendor: col(r, 'Hãng'),
      product_type: col(r, 'Loại sản phẩm'),
      tags: col(r, 'Tag').split(',').map((t) => t.trim()).filter(Boolean),
      options,
      seo_title: col(r, 'SEO Title') || null,
      seo_description: col(r, 'SEO Description') || null,
      published: col(r, 'Hiển thị') !== 'No',
      // Newest first in import order, one hour apart, so "created-descending" is stable.
      created_at: new Date(Date.UTC(2026, 7, 30, 12) - createdOffset++ * 3600 * 1000).toISOString(),
    };
    products.push(p);
    byHandle.set(handle, p);
  }
  if (!p) continue;

  if (col(r, 'Link hình')) addImage(p, col(r, 'Link hình'), col(r, 'Mô tả hình'));

  if (col(r, 'Mã phiên bản sản phẩm') || col(r, 'Giá')) {
    const vImage = col(r, 'Ảnh biến thể') ? addImage(p, col(r, 'Ảnh biến thể'), `${p.title} — ${col(r, 'Giá trị thuộc tính 1')}`) : null;
    variants.push({
      id: ++variantId,
      product_id: p.id,
      position: variants.filter((v) => v.product_id === p.id).length + 1,
      option1: col(r, 'Giá trị thuộc tính 1') || null,
      option2: col(r, 'Giá trị thuộc tính 2') || null,
      option3: col(r, 'Giá trị thuộc tính 3') || null,
      sku: col(r, 'Mã phiên bản sản phẩm') || null,
      barcode: col(r, 'Barcode') || null,
      price: vnd(col(r, 'Giá')),
      compare_at_price: vnd(col(r, 'Giá so sánh')),
      inventory_quantity: parseInt(col(r, 'Số lượng tồn kho'), 10) || 0,
      inventory_management: col(r, 'Quản lý tồn kho') ? 'haravan' : null,
      inventory_policy: col(r, 'Đặt hàng khi hết hàng') === 'continue' ? 'continue' : 'deny',
      requires_shipping: col(r, 'Có giao hàng không?') !== 'No',
      weight: parseInt(col(r, 'Khối lượng'), 10) || 0,
      image_id: vImage,
    });
  }

  if (col(r, 'Danh mục EN')) addToCollection(p, col(r, 'Danh mục EN'), col(r, 'Danh mục'));
}

// A product with no variant row still needs one to be purchasable.
for (const p of products) {
  if (!variants.some((v) => v.product_id === p.id)) {
    variants.push({ id: ++variantId, product_id: p.id, position: 1, option1: 'Default Title', option2: null, option3: null, sku: null, barcode: null, price: 0, compare_at_price: 0, inventory_quantity: 0, inventory_management: null, inventory_policy: 'deny', requires_shipping: true, weight: 0, image_id: null });
  }
}

// DEMO-STORE.md: set one variant's stock to 0 so "Sold out" is visible somewhere
// (Women's Cotton Basic Tee, Black / L).
const soldOut = variants.find((v) => v.sku === 'ATN01-DEN-L');
if (soldOut) soldOut.inventory_quantity = 0;

// Nicer titles and descriptions for the collections the import created.
for (const extra of extraCollections) {
  const existing = collections.find((c) => c.handle === extra.handle);
  if (existing) Object.assign(existing, { ...extra, id: existing.id });
  else collections.push({ id: 2000 + collections.length + 1, description: '', image_url: null, sort_order: 'manual', rule_tags: null, published: true, ...extra });
}

// ---------------------------------------------------------------------------
// Menus, pages, blogs, articles
// ---------------------------------------------------------------------------
const menuRows = [];
const menuLinkRows = [];
let linkId = 7000;
for (const m of menus) {
  menuRows.push({ handle: m.handle, title: m.title });
  const walk = (links, parentId) =>
    links.forEach((l, i) => {
      const id = ++linkId;
      menuLinkRows.push({ id, menu_handle: m.handle, parent_id: parentId, title: l.title, url: l.url, position: i + 1 });
      if (l.links) walk(l.links, id);
    });
  walk(m.links, null);
}

const pageRows = pages.map((p, i) => ({ id: 3001 + i, published: true, template_suffix: null, ...p }));
const blogRows = blogs.map((b, i) => ({ id: 4001 + i, comments_enabled: true, ...b }));
const articleRows = articles.map((a, i) => {
  const { blog: blogHandle, ...rest } = a;
  const blog = blogRows.find((b) => b.handle === blogHandle);
  return { id: 4101 + i, blog_id: blog.id, published: true, tags: [], ...rest };
});

const tables = {
  store_settings: [
    { key: 'shop', value: shop },
    { key: 'theme', value: themeSettings },
  ],
  products,
  product_images: productImages,
  variants,
  collections,
  collection_products: collectionProducts,
  menus: menuRows,
  menu_links: menuLinkRows,
  pages: pageRows,
  blogs: blogRows,
  articles: articleRows,
};

fs.mkdirSync(path.join(root, 'data/seed'), { recursive: true });
fs.writeFileSync(path.join(root, 'data/seed/tables.json'), JSON.stringify(tables, null, 2) + '\n');
// The store is in English: flag any theme setting, shop field or content row
// that still carries Vietnamese text (docs/GLOSSARY.md).
const VI = /[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹĂÂĐÊÔƠƯ]/;
const leftovers = [];
const scan = (where, obj) => {
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === 'string' && VI.test(v)) leftovers.push(`${where}.${k}: ${v.slice(0, 80)}`);
    else if (Array.isArray(v)) v.forEach((x, i) => typeof x === 'string' && VI.test(x) && leftovers.push(`${where}.${k}[${i}]: ${x}`));
  }
};
scan('shop', shop);
scan('theme', themeSettings);
for (const [name, rows] of Object.entries(tables)) {
  if (name === 'store_settings') continue;
  rows.forEach((r) => scan(`${name}#${r.handle ?? r.id ?? ''}`, r));
}
if (leftovers.length) console.warn(`Vietnamese text left in the seed:\n  ${leftovers.join('\n  ')}`);

console.log(
  `data/seed/tables.json: ${products.length} products, ${variants.length} variants, ${productImages.length} images, ` +
    `${collections.length} collections, ${menuRows.length} menus, ${pageRows.length} pages, ${articleRows.length} articles, ` +
    `${Object.keys(themeSettings).length} theme settings`
);
