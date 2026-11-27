#!/usr/bin/env node
/**
 * Builds data/seed/tables.yody.json — the YODY catalogue (1,182 products) as
 * storefront database rows, with the product photos already in Supabase
 * Storage.
 *
 * Input:  <dataset>/catalog_yody_enriched_en.csv   one row per product (SKU)
 *         data/seed/yody-images.json              the uploaded photos, written
 *                                                 by scripts/upload-yody-images.mjs
 *         data/seed/tables.json                   store content to keep (settings,
 *                                                 pages, blog, footer menus)
 * Output: data/seed/tables.yody.json              same shape as tables.json, so it
 *                                                 feeds both the no-database mode
 *                                                 (CATALOG_SEED=yody) and
 *                                                 `npm run seed:supabase -- --seed yody --reset`
 *
 * Variants are colour × size, from the stock_by_color column
 * ({"Dark Blue (XDM)": {"25": 13, …}}), with SKU <SKU>-<COLOUR CODE>-<SIZE>,
 * the code the photos are named by (<SKU>_<COLOUR CODE>_<NN>.jpg).
 *
 * <dataset> defaults to "../../../Yody- file jpg" (next to the repo); override
 * it with --dataset <dir> or YODY_DATASET_DIR. The output is git-ignored.
 *
 * Run: npm run seed:build:yody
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
const dataset = path.resolve(argValue('--dataset') || process.env.YODY_DATASET_DIR || path.join(root, '../../../Yody- file jpg'));
const csvFile = path.join(dataset, 'catalog_yody_enriched_en.csv');
const manifestFile = path.join(root, 'data/seed/yody-images.json');

for (const [p, hint] of [
  [csvFile, 'Point --dataset (or YODY_DATASET_DIR) at the folder holding catalog_yody_enriched_en.csv.'],
  [manifestFile, 'Upload the photos first: npm run images:upload:yody -- --src <folder>'],
]) {
  if (!fs.existsSync(p)) {
    console.error(`Not found: ${p}\n${hint}`);
    process.exit(1);
  }
}

const handleize = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .replace(/['’]/g, '') // Women's → womens
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const json = (s) => {
  try {
    return JSON.parse(s || '{}');
  } catch {
    return {};
  }
};

const rows = parse(fs.readFileSync(csvFile), { bom: true, columns: true }).sort((a, b) => a.sku.localeCompare(b.sku));
const photos = JSON.parse(fs.readFileSync(manifestFile, 'utf8')).photos;

// ---------------------------------------------------------------------------
// Products, variants (colour × size), images.
// Ids follow the SKU order (product 30001…; its variants and images
// <product id>×1000 + n), so they stay stable while the CSV keeps its SKUs.
// ---------------------------------------------------------------------------
const WEIGHT_G = { Tops: 250, Bottoms: 400, 'Full body': 500, Accessories: 150 };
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
// Newer YODY codes carry the season year (WYTS26S003); "26" is this year's range.
const isNew = (sku) => /26[A-Z]\d{3}$/.test(sku);

const products = [];
const variants = [];
const productImages = [];
const meta = new Map(); // product id → facts the collections below pick by
const noPhotos = [];
const created = Date.UTC(2026, 9, 1, 12);

rows.forEach((r, n) => {
  const sku = r.sku;
  const id = 30001 + n;
  const title = r.product_name.trim();
  const sizes = r.sizes.split('|').map((s) => s.trim()).filter(Boolean);
  const price = Number(r.price_vnd) || 0;

  // "Light Blue (XNH)" → code XNH, name Light Blue. Two codes can share a name;
  // those keep the code so every colour × size pair stays selectable.
  const colours = Object.entries(json(r.stock_by_color)).map(([key, bySize]) => {
    const m = key.match(/^(.*) \(([^)]+)\)$/);
    return { name: (m ? m[1] : key).trim(), code: (m ? m[2] : key).trim().toUpperCase(), bySize };
  });
  const nameCount = new Map();
  for (const c of colours) nameCount.set(c.name, (nameCount.get(c.name) ?? 0) + 1);
  for (const c of colours) c.label = nameCount.get(c.name) > 1 ? `${c.name} (${c.code})` : c.name;
  const colourOf = new Map(colours.map((c) => [c.code, c.label]));

  // Photos: the CSV's main packshot first, then the model shots in that colour
  // (the collection grid shows the second photo on hover), then the remaining
  // packshots and model shots, colour by colour.
  const list = photos[sku] ?? [];
  if (!list.length) noPhotos.push(sku);
  const mainFile = path.basename(r.image_path || '').replace(/\.jpe?g$/i, '');
  const main = list.find((p) => p.set === 'studio' && p.file === mainFile) ?? list.find((p) => p.set === 'studio') ?? list[0];
  const colourRank = (code) => {
    const i = colours.findIndex((c) => c.code === code);
    return i === -1 ? colours.length : i;
  };
  const byColour = (a, b) => colourRank(a.color) - colourRank(b.color) || a.color.localeCompare(b.color) || a.n - b.n;
  const rest = list.filter((p) => p !== main);
  const ordered = main
    ? [
        main,
        ...rest.filter((p) => p.set === 'model' && p.color === main.color).sort(byColour),
        ...rest.filter((p) => p.set === 'studio').sort(byColour),
        ...rest.filter((p) => p.set === 'model' && p.color !== main.color).sort(byColour),
      ]
    : [];
  const imageIdOf = new Map(); // colour code → its first photo
  ordered.forEach((p, i) => {
    const imageId = id * 1000 + i + 1;
    const colour = colourOf.get(p.color);
    productImages.push({ id: imageId, product_id: id, src: p.src, alt: colour ? `${title} – ${colour}` : title, position: i + 1 });
    if (!imageIdOf.has(p.color)) imageIdOf.set(p.color, imageId);
  });

  let v = 0;
  let stock = 0;
  for (const c of colours) {
    const sizeOrder = (s) => (sizes.indexOf(s) === -1 ? sizes.length : sizes.indexOf(s));
    for (const size of Object.keys(c.bySize).sort((a, b) => sizeOrder(a) - sizeOrder(b))) {
      const qty = Math.max(0, Number(c.bySize[size]) || 0);
      stock += qty;
      v++;
      variants.push({
        id: id * 1000 + v,
        product_id: id,
        position: v,
        option1: c.label,
        option2: size,
        option3: null,
        sku: `${sku}-${c.code}-${size}`,
        barcode: null,
        price,
        compare_at_price: 0,
        inventory_quantity: qty,
        inventory_management: 'haravan',
        inventory_policy: 'deny',
        requires_shipping: true,
        weight: WEIGHT_G[r.category] ?? 300,
        // The colour's first photo, else the main one.
        image_id: imageIdOf.get(c.code) ?? (ordered.length ? id * 1000 + 1 : null),
      });
    }
  }

  const specs = SPEC_FIELDS.filter(([, k]) => r[k]).map(([label, k]) => `<li>${label}: ${esc(r[k])}</li>`);
  const features = r.features ? r.features.split('|').filter(Boolean) : [];
  if (features.length) specs.push(`<li>Details: ${esc(features.join(', '))}</li>`);

  const families = (r.color_family || '').split('|').map((s) => s.trim()).filter(Boolean);
  products.push({
    id,
    handle: `${handleize(title)}-${sku.toLowerCase()}`,
    title,
    description: `<p>${esc(r.description)}</p><ul>${specs.join('')}</ul><p>Product code: ${sku}</p>`,
    summary: r.description,
    vendor: r.brand || 'YODY',
    product_type: r.product_type,
    tags: [
      ...new Set([
        handleize(r.product_type),
        handleize(r.gender),
        handleize(r.category),
        handleize(r.collection),
        ...families.map((f) => `color-${handleize(f)}`),
        ...sizes.map((s) => `size-${handleize(s)}`),
        `brand-${handleize(r.brand || 'yody')}`,
        ...(isNew(sku) ? ['new'] : []),
      ]),
    ].filter(Boolean),
    options: ['Color', 'Size'],
    seo_title: `${title} | MODA`,
    seo_description: r.description.slice(0, 160),
    published: true,
    created_at: '',
  });
  meta.set(id, {
    gender: r.gender,
    category: r.category,
    type: r.product_type,
    stock,
    stockCase: r.stock_case,
    hasModel: list.some((p) => p.set === 'model'),
    isNew: isNew(sku),
  });
});

// Newest first on "sort by date": this year's codes, then the rest. Within each,
// women / men / kids alternate, so "New arrivals" is not a page of one shopper.
const interleave = (ps) => {
  const lists = ['Women', 'Men', 'Kids', 'Unisex'].map((g) => ps.filter((p) => meta.get(p.id).gender === g));
  const out = [];
  for (let i = 0; out.length < ps.length; i++) for (const l of lists) if (l[i]) out.push(l[i]);
  return out;
};
const byAge = [...interleave(products.filter((p) => meta.get(p.id).isNew)), ...interleave(products.filter((p) => !meta.get(p.id).isNew))];
byAge.forEach((p, i) => (p.created_at = new Date(created - i * 3600 * 1000).toISOString()));

// ---------------------------------------------------------------------------
// Collections. The handles the theme already wires into the homepage
// (womens-tops, womens-bottoms, dresses-skirts, accessories, new-arrivals,
// best-sellers, frontpage) are kept and refilled.
// ---------------------------------------------------------------------------
const m = (p) => meta.get(p.id);
const inStock = (p) => m(p).stock > 0;
// Alternate women / men / kids so the homepage rows are not all one shopper.
const mix = (ps, count) => {
  const groups = ['Women', 'Men', 'Kids'].map((g) => ps.filter((p) => m(p).gender === g));
  const out = [];
  for (let i = 0; out.length < count && groups.some((g) => i < g.length); i++) {
    for (const g of groups) if (g[i] && out.length < count) out.push(g[i]);
  }
  return out;
};
const women = (p) => ['Women', 'Unisex'].includes(m(p).gender);
const men = (p) => ['Men', 'Unisex'].includes(m(p).gender);
const collectionDefs = [
  { handle: 'frontpage', title: 'Featured', pick: (ps) => mix(byAge.filter((p) => inStock(p) && m(p).hasModel), 12) },
  // Newest first (created_at alternates women / men / kids, see byAge).
  { handle: 'new-arrivals', title: 'New Arrivals', description: 'Fresh designs from this season.', rule_tags: ['new'], sort_order: 'created-descending', pick: () => [] },
  {
    handle: 'best-sellers',
    title: 'Best Sellers',
    description: 'The pieces everyone is reaching for this season.',
    // Demo heuristic: the lines running low read as "selling fast".
    pick: (ps) => mix(ps.filter((p) => inStock(p) && m(p).hasModel && ['last_units', 'low_stock'].includes(m(p).stockCase)), 16),
  },
  { handle: 'womens', title: 'Women', description: 'Everyday, office and sport wear for women.', pick: (ps) => ps.filter(women) },
  { handle: 'womens-tops', title: "Women's Tops", description: 'T-shirts, polos, shirts and jackets.', pick: (ps) => ps.filter((p) => women(p) && m(p).category === 'Tops') },
  { handle: 'womens-bottoms', title: "Women's Bottoms", description: 'Trousers, jeans, shorts and skirts.', pick: (ps) => ps.filter((p) => women(p) && m(p).category === 'Bottoms') },
  { handle: 'dresses-skirts', title: 'Dresses & Skirts', description: 'Dresses and skirts for the workweek and the weekend.', pick: (ps) => ps.filter((p) => women(p) && ['Dress', 'Skirt'].includes(m(p).type)) },
  { handle: 'mens', title: 'Men', description: 'Everyday, office and sport wear for men.', pick: (ps) => ps.filter(men) },
  { handle: 'mens-tops', title: "Men's Tops", description: 'T-shirts, polos, shirts and jackets.', pick: (ps) => ps.filter((p) => men(p) && m(p).category === 'Tops') },
  { handle: 'mens-bottoms', title: "Men's Bottoms", description: 'Trousers, jeans and shorts.', pick: (ps) => ps.filter((p) => men(p) && m(p).category === 'Bottoms') },
  { handle: 'kids', title: 'Kids', description: 'Clothes for girls and boys.', pick: (ps) => ps.filter((p) => m(p).gender === 'Kids') },
  { handle: 'sets', title: 'Sets & Homewear', description: 'Lounge sets, sports sets and dresses.', pick: (ps) => ps.filter((p) => m(p).category === 'Full body') },
  { handle: 'accessories', title: 'Accessories', description: 'Bags, belts, socks, hats and shoes.', pick: (ps) => ps.filter((p) => m(p).category === 'Accessories') },
];
const collections = [];
const collectionProducts = [];
collectionDefs.forEach(({ pick, ...c }, i) => {
  const row = { id: 2001 + i, description: '', image_url: null, sort_order: 'manual', rule_tags: null, published: true, ...c };
  collections.push(row);
  pick(byAge).forEach((p, j) => collectionProducts.push({ collection_id: row.id, product_id: p.id, position: j + 1 }));
});

// ---------------------------------------------------------------------------
// Store content from the demo seed, rewired to this catalogue.
// ---------------------------------------------------------------------------
const base = JSON.parse(fs.readFileSync(path.join(root, 'data/seed/tables.json'), 'utf8'));
const handleWhere = (test) => byAge.find((p) => inStock(p) && m(p).hasModel && test(m(p)))?.handle ?? '';

// Homepage and blog images made from this catalogue's photos
// (scripts/build-yody-banners.mjs); without them the demo pictures stay.
const bannersFile = path.join(root, 'data/seed/yody-banners.json');
const banners = fs.existsSync(bannersFile) ? JSON.parse(fs.readFileSync(bannersFile, 'utf8')) : null;
const handleOfSku = new Map(rows.map((r, n) => [r.sku, products[n].handle]));
const bannerTheme = banners
  ? {
      ...Object.fromEntries(Object.entries(banners.theme).filter(([, v]) => v != null)),
      ...Object.fromEntries(
        banners.pins.flatMap((pin, i) => [
          [`stl_pin${i + 1}_product`, handleOfSku.get(pin.sku) ?? ''],
          [`stl_pin${i + 1}_x`, String(pin.x)],
          [`stl_pin${i + 1}_y`, String(pin.y)],
        ])
      ),
    }
  : {};
if (!banners) console.warn('No data/seed/yody-banners.json: the homepage keeps the demo pictures (npm run banners:build:yody).');
const storeSettings = base.store_settings.map((s) =>
  s.key !== 'theme'
    ? s
    : {
        ...s,
        value: {
          ...s.value,
          cat1_collection: 'womens-tops',
          cat1_label: "Women's Tops",
          cat2_collection: 'womens-bottoms',
          cat2_label: "Women's Bottoms",
          cat3_collection: 'mens',
          cat3_label: 'Men',
          cat4_collection: 'accessories',
          cat4_label: 'Accessories',
          ptabs_tab3_collection: 'kids',
          ptabs_tab3_label: 'Kids',
          stl_pin1_product: handleWhere((x) => x.gender === 'Women' && x.category === 'Tops'),
          stl_pin2_product: handleWhere((x) => x.gender === 'Women' && x.category === 'Bottoms'),
          stl_pin3_product: handleWhere((x) => x.category === 'Accessories'),
          ...bannerTheme,
        },
      }
);
const articles = base.articles.map((a) => (banners?.articles?.[a.id] ? { ...a, image_url: banners.articles[a.id] } : a));

const menus = {
  'main-menu': [
    { title: 'New Arrivals', url: '/collections/new-arrivals' },
    { title: 'Women', url: '/collections/womens', links: [
      { title: 'Tops', url: '/collections/womens-tops' },
      { title: 'Bottoms', url: '/collections/womens-bottoms' },
      { title: 'Dresses & Skirts', url: '/collections/dresses-skirts' },
      { title: 'Sets', url: '/collections/womens/lounge-set' },
    ] },
    { title: 'Men', url: '/collections/mens', links: [
      { title: 'Tops', url: '/collections/mens-tops' },
      { title: 'Polo shirts', url: '/collections/mens/polo-shirt' },
      { title: 'Shirts', url: '/collections/mens/shirt' },
      { title: 'Bottoms', url: '/collections/mens-bottoms' },
    ] },
    { title: 'Kids', url: '/collections/kids' },
    { title: 'Accessories', url: '/collections/accessories' },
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
  articles,
};

fs.writeFileSync(path.join(root, 'data/seed/tables.yody.json'), JSON.stringify(tables) + '\n');
console.log(
  `data/seed/tables.yody.json: ${products.length} products, ${variants.length} variants, ${productImages.length} images, ` +
    `${collections.length} collections`
);
if (noPhotos.length) console.warn(`${noPhotos.length} products have no uploaded photo yet: ${noPhotos.slice(0, 10).join(', ')}${noPhotos.length > 10 ? ' …' : ''}`);
