#!/usr/bin/env node
/**
 * Builds the homepage and blog images for the YODY catalogue out of its own
 * product photos, and uploads them to Supabase Storage. Replaces the theme's
 * demo pictures (Haravan CDN), which showed clothes this store does not sell.
 *
 * Input:  the product photos already in Storage (scripts/upload-yody-images.mjs),
 *         read from their public w1000 URLs, so it runs on any machine
 * Output: product-images/yody/site/<slot>-<hash>.webp      one image per slot,
 *                                                          at the slot's size
 *         data/seed/yody-banners.json                      theme settings (images
 *                                                          and the copy that goes
 *                                                          with them), Shop-the-look
 *                                                          pins, article images;
 *                                                          read by build-yody-seed.mjs
 *
 * Slots and their shapes (components/home/*): hero 2048×896 (16:7) + mobile
 * 4:5, category tiles 1:1, promo mosaic 4:5 + two wide tiles, showcase 4:5 on a
 * dark background, Shop the look 21:10 with pins, Instagram grid 1:1, newsletter
 * background, blog cards 16:10. The model photos are 3:4 portraits on a light
 * studio background, so wide slots set two or three of them side by side.
 *
 * --local reads the photos from public/yody/w1000 and writes the images to
 * public/yody/site (both made by `images:upload:yody -- --local`), for a
 * catalogue with no Supabase project.
 *
 * Run: npm run banners:build:yody   (then seed:build:yody and seed:supabase)
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
for (const file of ['.env.local', '.env']) {
  const p = path.join(root, file);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
const local = process.argv.includes('--local');
const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
if (!local && (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY)) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (in .env.local) first, or pass --local.');
  process.exit(1);
}
const BUCKET = 'product-images';
const db = local ? null : createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const photoUrl = (p) => db.storage.from(BUCKET).getPublicUrl(`yody/w1000/${p}`).data.publicUrl;
const readLocal = (p) => fs.promises.readFile(path.join(root, 'public/yody/w1000', p)).catch(() => {
  throw new Error(`${p}: not in public/yody/w1000 (run images:upload:yody -- --local first)`);
});

// ---------------------------------------------------------------------------
// Image helpers. A "photo" is <SKU>/<set>/<file>.webp under yody/w1000.
// ---------------------------------------------------------------------------
const cache = new Map();
async function photo(p) {
  if (!cache.has(p)) {
    cache.set(
      p,
      local ? readLocal(p) : fetch(photoUrl(p)).then(async (r) => {
        if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`);
        return Buffer.from(await r.arrayBuffer());
      })
    );
  }
  return cache.get(p);
}

/**
 * The studio backdrop's colour: the average of thin strips along an image's
 * side edges (the model stands in the middle; the corners are vignetted).
 * `sides` picks the left edge, the right edge or both; `band` the rows, as a
 * fraction of the height.
 */
async function backdrop(input, { sides = ['left', 'right'], band = [0.15, 0.6] } = {}) {
  const buf = typeof input === 'string' ? await photo(input) : input;
  const { width, height } = await sharp(buf).metadata();
  const w = Math.max(4, Math.round(width * 0.03));
  const top = Math.round(height * band[0]);
  const h = Math.round(height * (band[1] - band[0]));
  // stats() reads the input image, not the pipeline: render the strip first.
  const strips = await Promise.all(
    sides.map(async (side) => {
      const part = await sharp(buf).extract({ left: side === 'left' ? 0 : width - w, top, width: w, height: h }).png().toBuffer();
      return (await sharp(part).stats()).channels;
    })
  );
  const mean = (c) => Math.round(strips.reduce((s, ch) => s + ch[c].mean, 0) / strips.length);
  return { r: mean(0), g: mean(1), b: mean(2) };
}

/** A horizontal fade from `bg` (opaque at the left) to clear, `w` px wide. */
const fadeRight = (w, h, bg) =>
  Buffer.from(
    `<svg width="${w}" height="${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="0">` +
      `<stop offset="0" stop-color="rgb(${bg.r},${bg.g},${bg.b})" stop-opacity="1"/>` +
      `<stop offset="1" stop-color="rgb(${bg.r},${bg.g},${bg.b})" stop-opacity="0"/></linearGradient></defs>` +
      `<rect width="100%" height="100%" fill="url(#g)"/></svg>`
  );

/** The photo cropped to w×h; `focus` is the vertical centre of the crop (0 top … 1 bottom). */
async function crop(p, w, h, focus = 0.5) {
  const img = sharp(await photo(p));
  const { width, height } = await img.metadata();
  const scale = Math.max(w / width, h / height);
  const sw = Math.round(width * scale);
  const sh = Math.round(height * scale);
  const left = Math.round((sw - w) / 2);
  const top = Math.min(sh - h, Math.max(0, Math.round(sh * focus - h / 2)));
  return sharp(await photo(p)).resize(sw, sh).extract({ left, top, width: w, height: h }).toBuffer();
}

/** Photos side by side across a w×h area, `gap` px apart. */
async function strip(list, w, h, gap) {
  const pw = Math.floor((w - gap * (list.length - 1)) / list.length);
  return Promise.all(
    list.map(async (it, i) => ({ input: await crop(it.photo ?? it, pw, h, it.focus ?? 0.5), left: i * (pw + gap), top: 0 }))
  );
}

const canvas = (w, h, bg) => sharp({ create: { width: w, height: h, channels: 3, background: bg } });
const webp = (img, q = 82) => img.webp({ quality: q }).toBuffer();
const flatten = async (img) => sharp(await img.png().toBuffer());

/** A light gradient up from the bottom, so dark text reads over a photo. */
const fadeUp = (w, h, bg, from = 0.5) =>
  Buffer.from(
    `<svg width="${w}" height="${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">` +
      `<stop offset="${from}" stop-color="rgb(${bg.r},${bg.g},${bg.b})" stop-opacity="0"/>` +
      `<stop offset="1" stop-color="rgb(${bg.r},${bg.g},${bg.b})" stop-opacity="0.94"/></linearGradient></defs>` +
      `<rect width="100%" height="100%" fill="url(#g)"/></svg>`
  );

/** Wide hero: the studio backdrop on the left for the text, photos on the right. */
async function hero(list) {
  const W = 2048, H = 896, gap = 14, feather = 120;
  const pw = Math.round((H * 3) / 4);
  const area = pw * list.length + gap * (list.length - 1);
  const tiles = (await strip(list, area, H, gap)).map((t) => ({ ...t, left: t.left + (W - area) }));
  // The text side takes the colour next to the first photo's left edge, and
  // that edge fades into it, so the backdrop runs on without a seam.
  const bg = await backdrop(tiles[0].input, { sides: ['left'], band: [0.05, 0.95] });
  const fade = { input: fadeRight(feather, H, bg), left: W - area, top: 0 };
  return webp(canvas(W, H, bg).composite([...tiles, fade]));
}

/** Mobile hero 4:5: one photo, faded to its backdrop at the bottom for the text. */
async function heroMobile(p) {
  const W = 1080, H = 1350;
  const img = await crop(p, W, H, 0.42);
  const bg = await backdrop(img, { band: [0.55, 0.95] });
  return webp(sharp(img).composite([{ input: fadeUp(W, H, bg, 0.48) }]));
}

/** A dark, blurred backdrop for sections with white text. */
async function darkBackdrop(list, w, h) {
  const img = await flatten(canvas(w, h, '#222').composite(await strip(list, w, h, 0)));
  return webp(img.blur(28).modulate({ brightness: 0.32, saturation: 0.7 }), 70);
}

/** Packshots in a grid, each on its own backdrop. */
async function grid(list, cols, w, h, gap = 10) {
  const rows = Math.ceil(list.length / cols);
  const cw = Math.floor((w - gap * (cols - 1)) / cols);
  const ch = Math.floor((h - gap * (rows - 1)) / rows);
  const tiles = await Promise.all(
    list.map(async (p, i) => {
      const bg = await backdrop(p);
      const fitted = await sharp(await photo(p)).resize(Math.round(cw * 0.92), Math.round(ch * 0.92), { fit: 'contain', background: bg }).toBuffer();
      const cell = await canvas(cw, ch, bg).composite([{ input: fitted, gravity: 'centre' }]).png().toBuffer();
      return { input: cell, left: (i % cols) * (cw + gap), top: Math.floor(i / cols) * (ch + gap) };
    })
  );
  return webp(canvas(w, h, '#ffffff').composite(tiles));
}

// ---------------------------------------------------------------------------
// The slots. Photos are named <SKU>/<set>/<file>.webp (see yody-images.json).
// ---------------------------------------------------------------------------
const P = {
  coatCamel: 'WCJA25F071/model/WCJA25F071_Nu148_01.webp',
  teeBrown: 'WCLT25F042/model/WCLT25F042_Nu123_01.webp',
  poloOlive: 'MCPO25A166/model/MCPO25A166_SI029_01.webp',
  shirtBlack: 'MOSH25S090/model/MOSH25S090_SK002_01.webp',
  kidsHat: 'BKTS25S091/model/BKTS25S091_SW001_01.webp',
  kidsPink: 'GTTS25S099/model/GTTS25S099_SM018_01.webp',
  poloLilac: 'WCPO25S035/model/WCPO25S035_SP002_01.webp',
  jeansWomen: 'WCJE25S043/model/WCJE25S043_WD002_01.webp',
  poloBlueMen: 'MCPO26A061/model/MCPO26A061_XanhDaTri242_01.webp',
  toteBeige: 'TUN6006/model/TUN6006_BEE_06.webp',
  blazerSetRed: 'SET7028/model/SET7028_DEN_01.webp',
  sweaterMen: 'ALM7007/model/ALM7007_NAN_01.webp',
  sweaterWomen: 'ALN7023/model/ALN7023_DEN_01.webp',
  knitKids: 'BCKN25F053/model/BCKN25F053_MN133_01.webp',
  pufferWomen: 'WCPJ25F011/model/WCPJ25F011_SN177_01.webp',
  pufferMen: 'MCPJ25F018/model/MCPJ25F018_SA001_01.webp',
  pufferKids: 'KCPJ25F002/model/KCPJ25F002_XanhL096_01.webp',
  shirtLilac: 'WCSS26S001/model/WCSS26S001_Tm062_01.webp',
  jacketMen: 'AJM7001/model/AJM7001_DEN_01.webp',
  poloKids: 'APK7107/model/APK7107_DEN_01.webp',
  cardigan: 'WCKN26F009/model/WCKN26F009_OE091_01.webp',
  toteBlack: 'TUN6010/model/TUN6010_DN1_06.webp',
  redShirt: 'SCN7215/model/SCN7215_TRA_01.webp',
  poloSkirtBlue: 'WCPO26A028/model/WCPO26A028_SW001_01.webp',
  sunJacket: 'WCSJ26A003/model/WCSJ26A003_SM115_01.webp',
  outdoorWomen: 'WCJS26A004/model/WCJS26A004_Be189_01.webp',
  poloMenBlue: 'MCPO26A034/model/MCPO26A034_SB113_01.webp',
  outdoorKids: 'KCTS26S006/model/KCTS26S006_SV058_01.webp',
  thermalCamel: 'ATM7004/model/ATM7004_NAU_01.webp',
  coatTan: 'WCTC26F001/model/WCTC26F001_SN020_01.webp',
  knitPoloMen: 'ALM7034/model/ALM7034_DEN_01.webp',
  blazerBlack: 'VEN7012/model/VEN7012_DEN_01.webp',
  blazerRed: 'VEN7005/model/VEN7005_DEN_01.webp',
};
const capsule = [
  'ATN7024/studio/ATN7024_TRA_06.webp',
  'MCSH25S018/studio/MCSH25S018_SK002_01.webp',
  'QJM7039/studio/QJM7039_XNH_01.webp',
  'MCCH26A004/studio/MCCH26A004_SE006_01.webp',
  'BCKN25F058/studio/BCKN25F058_SE018_01.webp',
  'GIM5023/studio/GIM5023_DEN_01.webp',
];

// Shop the look: three pieces, one per panel; pins sit on the piece (x, y in % of the panel).
const LOOK = [
  { photo: P.cardigan, sku: 'WCKN26F009', pin: { x: 50, y: 48 } },
  { photo: P.jeansWomen, sku: 'WCJE25S043', pin: { x: 50, y: 62 } },
  { photo: P.toteBlack, sku: 'TUN6010', pin: { x: 53, y: 58 } },
];

const slots = {
  hero1: () => hero([P.coatCamel, P.teeBrown]),
  hero1_mobile: () => heroMobile(P.coatCamel),
  hero2: () => hero([P.poloOlive, P.shirtBlack]),
  hero2_mobile: () => heroMobile(P.poloOlive),
  hero3: () => hero([P.kidsHat, P.kidsPink]),
  hero3_mobile: () => heroMobile(P.kidsHat),
  cat1: async () => webp(sharp(await crop(P.poloLilac, 800, 800, 0.36))),
  cat2: async () => webp(sharp(await crop(P.jeansWomen, 800, 800, 0.62))),
  cat3: async () => webp(sharp(await crop(P.poloBlueMen, 800, 800, 0.36))),
  cat4: async () => webp(sharp(await crop(P.toteBeige, 800, 800, 0.45))),
  promo1: async () => webp(sharp(await crop(P.blazerSetRed, 1000, 1250, 0.45))),
  promo2: async () => webp(canvas(1600, 1000, '#fff').composite(await strip([P.sweaterWomen, P.sweaterMen, P.knitKids], 1600, 1000, 8))),
  promo3: async () => webp(canvas(1600, 1000, '#fff').composite(await strip([P.pufferWomen, P.pufferMen, P.pufferKids], 1600, 1000, 8))),
  show1: async () => webp(sharp(await crop(P.shirtLilac, 1000, 1250, 0.45))),
  show2: async () => webp(sharp(await crop(P.jacketMen, 1000, 1250, 0.45))),
  show3: async () => webp(sharp(await crop(P.poloKids, 1000, 1250, 0.45))),
  show_background: () => darkBackdrop([P.shirtLilac, P.jacketMen, P.poloKids], 1600, 1000),
  stl: async () => webp(canvas(2100, 1000, '#fff').composite(await strip(LOOK.map((l) => l.photo), 2100, 1000, 10))),
  sgal1: async () => webp(sharp(await crop(P.redShirt, 800, 800, 0.4))),
  sgal2: async () => webp(sharp(await crop(P.poloSkirtBlue, 800, 800, 0.4))),
  sgal3: async () => webp(sharp(await crop(P.outdoorWomen, 800, 800, 0.4))),
  sgal4: async () => webp(sharp(await crop(P.poloMenBlue, 800, 800, 0.36))),
  sgal5: async () => webp(sharp(await crop(P.sunJacket, 800, 800, 0.4))),
  sgal6: async () => webp(sharp(await crop(P.outdoorKids, 800, 800, 0.4))),
  newsletter: () => darkBackdrop([P.outdoorWomen, P.poloMenBlue, P.outdoorKids], 1600, 1000),
  blog_colours: async () => webp(canvas(1200, 750, '#fff').composite(await strip([P.coatTan, P.thermalCamel, P.teeBrown], 1200, 750, 8))),
  blog_capsule: () => grid(capsule, 3, 1200, 750),
  blog_knit: async () => webp(canvas(1200, 750, '#fff').composite(await strip([P.sweaterWomen, P.knitPoloMen, P.cardigan], 1200, 750, 8))),
  blog_blazer: async () => webp(canvas(1200, 750, '#fff').composite(await strip([P.blazerBlack, P.blazerRed, P.blazerSetRed], 1200, 750, 8))),
};

// ---------------------------------------------------------------------------
// Build, upload, and write the settings that use them.
// ---------------------------------------------------------------------------
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1].split(',') : null;
const previewDir = process.argv.includes('--preview') ? process.argv[process.argv.indexOf('--preview') + 1] : null;
const manifestFile = path.join(root, 'data/seed/yody-banners.json');
const prev = fs.existsSync(manifestFile) ? JSON.parse(fs.readFileSync(manifestFile, 'utf8')) : { urls: {} };
const urls = { ...prev.urls };

for (const [name, build] of Object.entries(slots)) {
  if (only && !only.includes(name)) continue;
  const body = await build();
  if (previewDir) {
    fs.mkdirSync(previewDir, { recursive: true });
    fs.writeFileSync(path.join(previewDir, `${name}.webp`), body);
    continue;
  }
  // The hash is in the name: a rebuilt image gets a new URL, so year-long caching is safe.
  const hash = crypto.createHash('sha1').update(body).digest('hex').slice(0, 10);
  const objectPath = `yody/site/${name}-${hash}.webp`;
  if (local) {
    const to = path.join(root, 'public', objectPath);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, body);
    urls[name] = `/${objectPath}`;
    console.log(`${name}: ${(body.length / 1000).toFixed(0)} KB`);
    continue;
  }
  const { error } = await db.storage.from(BUCKET).upload(objectPath, body, { contentType: 'image/webp', cacheControl: '31536000', upsert: true });
  if (error) throw new Error(`${objectPath}: ${error.message}`);
  urls[name] = db.storage.from(BUCKET).getPublicUrl(objectPath).data.publicUrl;
  console.log(`${name}: ${(body.length / 1000).toFixed(0)} KB`);
}
if (previewDir) {
  console.log(`previews in ${previewDir} (nothing uploaded)`);
  process.exit(0);
}

const u = (k) => urls[k] ?? null;
const heroSlide = (n, sub, heading, label, link) => ({
  [`hero_slide${n}_image`]: u(`hero${n}`),
  [`hero_slide${n}_image_mobile`]: u(`hero${n}_mobile`),
  [`hero_slide${n}_subheading`]: sub,
  [`hero_slide${n}_heading`]: heading,
  [`hero_slide${n}_button_label`]: label,
  [`hero_slide${n}_button_link`]: link,
  [`hero_slide${n}_text_position`]: 'middle-left',
  [`hero_slide${n}_text_position_mobile`]: 'bottom-left',
  // Dark text: the photos sit on a light studio backdrop.
  [`hero_slide${n}_text_scheme`]: 'dark',
});
const theme = {
  ...heroSlide(1, 'New season', 'Warm layers for cool days', 'Shop new arrivals', '/collections/new-arrivals'),
  ...heroSlide(2, 'Menswear', 'Polos and shirts for the workweek', 'Shop men', '/collections/mens'),
  ...heroSlide(3, 'Kids', 'Made for play, all day', 'Shop kids', '/collections/kids'),
  cat1_image: u('cat1'),
  cat2_image: u('cat2'),
  cat3_image: u('cat3'),
  cat4_image: u('cat4'),
  promos_eyebrow: 'New season',
  promos_title: 'The autumn edit',
  promo1_image: u('promo1'),
  promo1_eyebrow: 'Workwear',
  promo1_heading: 'Sharp blazer sets',
  promo1_link_label: 'Shop blazers',
  promo1_link: '/collections/womens/blazer',
  promo2_image: u('promo2'),
  promo2_eyebrow: 'For the whole family',
  promo2_heading: 'Soft knitwear',
  promo2_link_label: 'Shop sweaters',
  promo2_link: '/collections/all/sweater',
  promo3_image: u('promo3'),
  promo3_eyebrow: 'Light and warm',
  promo3_heading: 'Puffer season',
  promo3_link_label: 'Shop puffers',
  promo3_link: '/collections/all/puffer-jacket',
  show1_collection: 'womens',
  show1_image: u('show1'),
  show2_collection: 'mens',
  show2_image: u('show2'),
  show3_collection: 'kids',
  show3_image: u('show3'),
  show_background: u('show_background'),
  stl_image: u('stl'),
  ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`sgal_post${n}_image`, u(`sgal${n}`)])),
  nlb_background: u('newsletter'),
};
// Pins in % of the whole 21:10 image: panel n spans n/3 … (n+1)/3 of the width.
const pins = LOOK.map((l, i) => ({ sku: l.sku, x: +((100 * (i + l.pin.x / 100)) / LOOK.length).toFixed(1), y: l.pin.y }));
const articles = { 4101: u('blog_colours'), 4102: u('blog_capsule'), 4103: u('blog_knit'), 4104: u('blog_blazer') };

fs.writeFileSync(manifestFile, JSON.stringify({ urls, theme, pins, articles }, null, 1) + '\n');
console.log(`${path.relative(root, manifestFile)}: ${Object.keys(urls).length} images`);
