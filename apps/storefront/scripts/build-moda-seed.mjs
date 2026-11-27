#!/usr/bin/env node
/**
 * Builds data/seed/tables.moda.json — the MODA test catalogue (the 50 filtered
 * C2S SKUs) as storefront database rows, plus its product images.
 *
 * Input:  <dataset>/catalog_c2s_en.csv      the enriched C2S catalogue (English)
 *         <dataset>/50 Filtered SKU/<SKU>/  one folder per SKU to import; the
 *                                           folder list is the selection and
 *                                           <SKU>_catalog.jpg is the product photo
 *         data/seed/tables.json             store content to keep (settings,
 *                                           pages, blog, footer menus)
 * Output: data/seed/tables.moda.json        same shape as tables.json, so it
 *                                           feeds both the no-database mode
 *                                           (CATALOG_SEED=moda) and
 *                                           `npm run seed:supabase -- --seed moda`
 *         public/catalog/<SKU>.jpg          product photos (913×1304 originals)
 *
 * <dataset> defaults to "../../../Dataset MODA" (next to the repo); override it
 * with --dataset <dir> or MODA_DATASET_DIR. Both outputs are git-ignored: the
 * test catalogue stays on your machine and in your test database.
 *
 * Run: npm run seed:build:moda
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'csv-parse/sync';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argValue = (flag) => {
  const i = process.argv.indexOf(flag);
  return i > -1 ? process.argv[i + 1] : undefined;
};
const dataset = path.resolve(argValue('--dataset') || process.env.MODA_DATASET_DIR || path.join(root, '../../../Dataset MODA'));
const csvFile = path.join(dataset, 'catalog_c2s_en.csv');
const skuDir = path.join(dataset, '50 Filtered SKU');

for (const p of [csvFile, skuDir]) {
  if (!fs.existsSync(p)) {
    console.error(`Not found: ${p}\nPoint --dataset (or MODA_DATASET_DIR) at the "Dataset MODA" folder.`);
    process.exit(1);
  }
}

const handleize = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ---------------------------------------------------------------------------
// Selection: the SKU folders, joined to their catalogue rows.
// ---------------------------------------------------------------------------
const selected = fs
  .readdirSync(skuDir)
  .filter((d) => /^SP\d+$/.test(d))
  .sort();
const rows = parse(fs.readFileSync(csvFile), { bom: true, columns: true });
const bySku = new Map(rows.map((r) => [r.sku, r]));
const missing = selected.filter((s) => !bySku.has(s));
if (missing.length) {
  console.error(`SKU folders with no row in catalog_c2s_en.csv: ${missing.join(', ')}`);
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Products, variants (one per size), images.
// Ids derive from the SKU number (SP00119 → product 10119, variants 101190…),
// so they stay stable across rebuilds and carts in cookies survive a reseed.
// ---------------------------------------------------------------------------
const WEIGHT_G = { Dress: 350, Top: 200, Jacket: 600, Skirt: 300, 'Leggings/Tights': 200 };
const SPEC_FIELDS = [
  ['Material', 'material'],
  ['Fabric', 'fabric_desc'],
  ['Pattern', 'pattern'],
  ['Fit', 'fit'],
  ['Length', 'length'],
  ['Sleeves', 'sleeve'],
  ['Neckline', 'neckline'],
  ['Closure', 'closure'],
  ['Lining', 'lining'],
  ['Season', 'season'],
];

const products = [];
const variants = [];
const productImages = [];
const imageJobs = [];
const created = Date.UTC(2026, 9, 1, 12);

selected.forEach((sku, n) => {
  const r = bySku.get(sku);
  const id = 10000 + Number(sku.slice(2));
  // Many rows share a name ("A-line Dress"); colour and, for plain fabrics, the
  // material make the title tell them apart on a collection page.
  const title = [r.color, r.pattern === 'Solid' ? r.material : '', r.product_name].filter(Boolean).join(' ');
  const sizes = r.sizes.split('|').map((s) => s.trim()).filter(Boolean);
  const stock = JSON.parse(r.stock_by_size || '{}');
  const variantSku = JSON.parse(r.variant_sku_by_size || '{}');
  const price = Number(r.price_vnd) || 0;

  const specs = SPEC_FIELDS.filter(([, k]) => r[k]).map(([label, k]) => `<li>${label}: ${esc(r[k])}</li>`);
  const features = r.features ? r.features.split('|').filter(Boolean) : [];
  if (features.length) specs.push(`<li>Details: ${esc(features.join(', '))}</li>`);

  products.push({
    id,
    handle: `${handleize(title)}-${sku.toLowerCase()}`,
    title,
    description: `<p>${esc(r.description)}</p><ul>${specs.join('')}</ul><p>Product code: ${sku}</p>`,
    summary: r.description,
    vendor: r.brand || 'MODA',
    product_type: r.product_type,
    tags: [
      handleize(r.product_type),
      `color-${handleize(r.color_family || r.color)}`,
      ...sizes.map((s) => `size-${handleize(s)}`),
      `brand-${handleize(r.brand || 'moda')}`,
      // The 12 highest SKU numbers stand in for the newest arrivals.
      ...(n >= selected.length - 12 ? ['new'] : []),
    ],
    options: ['Color', 'Size'],
    seo_title: `${title} | MODA`,
    seo_description: r.description.slice(0, 160),
    published: true,
    created_at: new Date(created - (selected.length - n) * 3600 * 1000).toISOString(),
  });

  const imageId = id * 10 + 1;
  productImages.push({ id: imageId, product_id: id, src: `/catalog/${sku}.jpg`, alt: title, position: 1 });
  imageJobs.push({ from: path.join(skuDir, sku, `${sku}_catalog.jpg`), to: path.join(root, 'public/catalog', `${sku}.jpg`) });

  sizes.forEach((size, i) => {
    variants.push({
      id: id * 10 + i,
      product_id: id,
      position: i + 1,
      option1: r.color,
      option2: size,
      option3: null,
      sku: variantSku[size] || `${sku}-${size}`,
      barcode: null,
      price,
      compare_at_price: 0,
      inventory_quantity: Number(stock[size]) || 0,
      inventory_management: 'haravan',
      inventory_policy: 'deny',
      requires_shipping: true,
      weight: WEIGHT_G[r.product_type] ?? 300,
      image_id: imageId,
    });
  });
});

// ---------------------------------------------------------------------------
// Collections. Handles the theme already wires into the homepage are kept and
// refilled; the men's and accessories collections have nothing to show here.
// ---------------------------------------------------------------------------
const typeOf = (p) => p.product_type;
const stockOf = (p) => variants.filter((v) => v.product_id === p.id).reduce((s, v) => s + v.inventory_quantity, 0);
const collectionDefs = [
  { handle: 'frontpage', title: 'Featured', pick: (ps) => ps.slice(0, 12) },
  // Demo heuristic: the lowest stock reads as "selling fast".
  { handle: 'best-sellers', title: 'Best Sellers', description: 'The pieces everyone is reaching for this season.', pick: (ps) => [...ps].sort((a, b) => stockOf(a) - stockOf(b)).slice(0, 8) },
  { handle: 'new-arrivals', title: 'New Arrivals', description: 'Fresh designs, just landed.', rule_tags: ['new'], pick: () => [] },
  { handle: 'dresses', title: 'Dresses', description: 'A-line, fitted and slip dresses from mini to calf length.', pick: (ps) => ps.filter((p) => typeOf(p) === 'Dress') },
  { handle: 'dresses-skirts', title: 'Dresses & Skirts', description: 'Dresses and skirts for the workweek and the weekend.', pick: (ps) => ps.filter((p) => ['Dress', 'Skirt'].includes(typeOf(p))) },
  { handle: 'womens-tops', title: "Women's Tops", description: 'Tops and jackets to layer over everything else.', pick: (ps) => ps.filter((p) => ['Top', 'Jacket'].includes(typeOf(p))) },
  { handle: 'womens-bottoms', title: 'Skirts & Bottoms', description: 'Skirts and leggings.', pick: (ps) => ps.filter((p) => ['Skirt', 'Leggings/Tights'].includes(typeOf(p))) },
  { handle: 'jackets', title: 'Jackets', description: 'Tailored, slim and oversized jackets.', pick: (ps) => ps.filter((p) => typeOf(p) === 'Jacket') },
];
const collections = [];
const collectionProducts = [];
collectionDefs.forEach(({ pick, ...c }, i) => {
  const row = { id: 2001 + i, description: '', image_url: null, sort_order: 'manual', rule_tags: null, published: true, ...c };
  collections.push(row);
  pick(products).forEach((p, j) => collectionProducts.push({ collection_id: row.id, product_id: p.id, position: j + 1 }));
});

// ---------------------------------------------------------------------------
// Store content from the demo seed, rewired to this catalogue.
// ---------------------------------------------------------------------------
const base = JSON.parse(fs.readFileSync(path.join(root, 'data/seed/tables.json'), 'utf8'));
const handleOf = (type) => products.find((p) => p.product_type === type)?.handle ?? '';
const storeSettings = base.store_settings.map((s) =>
  s.key !== 'theme'
    ? s
    : {
        ...s,
        value: {
          ...s.value,
          cat1_label: 'Tops',
          cat2_label: 'Skirts & Bottoms',
          cat4_collection: 'jackets',
          cat4_label: 'Jackets',
          ptabs_tab3_collection: 'dresses',
          stl_pin1_product: handleOf('Jacket'),
          stl_pin2_product: handleOf('Skirt'),
          stl_pin3_product: handleOf('Top'),
        },
      }
);

const menus = {
  'main-menu': [
    { title: 'New Arrivals', url: '/collections/new-arrivals' },
    { title: 'Dresses', url: '/collections/dresses' },
    { title: 'Tops', url: '/collections/womens-tops', links: [
      { title: 'Tops', url: '/collections/womens-tops/top' },
      { title: 'Jackets', url: '/collections/womens-tops/jacket' },
    ] },
    { title: 'Skirts & Bottoms', url: '/collections/womens-bottoms' },
    { title: 'All products', url: '/collections/all' },
  ],
  categories: [
    { title: 'All products', url: '/collections/all' },
    ...collections.filter((c) => c.handle !== 'frontpage').map((c) => ({ title: c.title, url: `/collections/${c.handle}` })),
  ],
};
let linkId = 7500;
const menuLinks = base.menu_links.filter((l) => !(l.menu_handle in menus));
for (const [menu, links] of Object.entries(menus)) {
  const walk = (items, parentId) =>
    items.forEach((l, i) => {
      const id = ++linkId;
      menuLinks.push({ id, menu_handle: menu, parent_id: parentId, title: l.title, url: l.url, position: i + 1 });
      if (l.links) walk(l.links, id);
    });
  walk(links, null);
}

const tables = {
  store_settings: storeSettings,
  products,
  product_images: productImages,
  variants,
  collections,
  collection_products: collectionProducts,
  menus: base.menus,
  menu_links: menuLinks,
  pages: base.pages,
  blogs: base.blogs,
  articles: base.articles,
};

// ---------------------------------------------------------------------------
// Write: images, then the seed.
// ---------------------------------------------------------------------------
fs.mkdirSync(path.join(root, 'public/catalog'), { recursive: true });
for (const { from, to } of imageJobs) {
  if (!fs.existsSync(from)) {
    console.error(`Missing product photo: ${from}`);
    process.exit(1);
  }
  fs.copyFileSync(from, to);
}

fs.writeFileSync(path.join(root, 'data/seed/tables.moda.json'), JSON.stringify(tables, null, 2) + '\n');
console.log(
  `data/seed/tables.moda.json: ${products.length} products, ${variants.length} variants, ${productImages.length} images, ` +
    `${collections.length} collections, photos in public/catalog/`
);
