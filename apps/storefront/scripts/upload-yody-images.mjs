#!/usr/bin/env node
/**
 * Uploads the YODY product photos to Supabase Storage. Run it once; the site
 * then serves every photo from Storage, so deploys never carry image files.
 *
 * Input:  <src>/ảnh studio/<SKU>/<SKU>_<COLOR>_<NN>.jpg   packshots
 *         <src>/ảnh model/<SKU>/<SKU>_<COLOR>_<NN>.jpg    on-model photos
 *         (the folders inside "ảnh studio.zip" and "ảnh model.zip", unzipped)
 * Output: public bucket "product-images", two WebP widths per photo:
 *           yody/w1000/<SKU>/<set>/<file>.webp   product page, zoom
 *           yody/w480/<SKU>/<set>/<file>.webp    grids, cart, search, chat
 *         (imgUrl() in lib/liquid.ts picks the width from the w1000 URL)
 *         data/seed/yody-images.json             every uploaded photo and its
 *                                                 public URL, read by
 *                                                 scripts/build-yody-seed.mjs
 *
 * The 1200×1600 JPEG originals (~200 KB each) are not uploaded. The two WebP
 * copies come to ~55 KB together, which keeps the ~10,800 studio and model
 * photos at ~0.6 GB, inside the Supabase free plan (1 GB storage, 5 GB egress
 * a month).
 *
 * Re-running skips the photos already listed in yody-images.json, so an
 * interrupted run continues where it stopped. --force uploads everything again.
 *
 * --local writes the same files to public/yody/w1000/… and public/yody/w480/…
 * instead (git-ignored), with site-relative URLs, so the YODY catalogue runs on
 * one machine with no Supabase project: CATALOG_SEED=yody in .env.local.
 *
 * Run: npm run images:upload:yody -- --src "<folder holding ảnh studio and ảnh model>"
 *      [--local] [--sets studio,model] [--concurrency 6] [--limit 20] [--force]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Minimal .env.local / .env loader (same as seed-supabase.mjs).
for (const file of ['.env.local', '.env']) {
  const p = path.join(root, file);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const argValue = (flag) => {
  const i = process.argv.indexOf(flag);
  return i > -1 ? process.argv[i + 1] : undefined;
};
const src = argValue('--src') || process.env.YODY_IMAGES_DIR;
const sets = (argValue('--sets') || 'studio,model').split(',').map((s) => s.trim()).filter(Boolean);
const concurrency = Math.max(1, Number(argValue('--concurrency')) || 6);
const limit = Number(argValue('--limit')) || Infinity;
const force = process.argv.includes('--force');
const local = process.argv.includes('--local');

const BUCKET = 'product-images';
const PREFIX = 'yody';
const WIDTHS = [
  { dir: 'w1000', width: 1000, quality: 78 },
  { dir: 'w480', width: 480, quality: 74 },
];
const manifestFile = path.join(root, 'data/seed/yody-images.json');

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
if (!local && (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY)) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (in .env.local) first, or pass --local.');
  process.exit(1);
}
if (!src || !fs.existsSync(src)) {
  console.error('Pass --src <folder>: the folder holding the unzipped "ảnh studio" and "ảnh model" folders.');
  process.exit(1);
}

// "ảnh studio" may be stored decomposed (NFD) on macOS; compare normalised.
const nfc = (s) => s.normalize('NFC');
function setDir(set) {
  const wanted = [nfc(`ảnh ${set}`), set];
  const hit = fs.readdirSync(src).find((d) => wanted.includes(nfc(d)));
  return hit ? path.join(src, hit) : null;
}

// ---------------------------------------------------------------------------
// Photos to upload: one job per <set>/<SKU>/<file>.jpg.
// ---------------------------------------------------------------------------
const FILE = /^(.+?)_([A-Za-z0-9]+)_(\d+)\.jpe?g$/i;
const jobs = [];
for (const set of sets) {
  const dir = setDir(set);
  if (!dir) {
    console.error(`No "ảnh ${set}" folder in ${src}`);
    process.exit(1);
  }
  for (const sku of fs.readdirSync(dir).map(nfc).sort()) {
    const skuDir = path.join(dir, sku);
    if (!fs.statSync(skuDir).isDirectory()) continue;
    for (const name of fs.readdirSync(skuDir).map(nfc).sort()) {
      const m = name.match(FILE);
      if (!m) continue;
      const file = name.replace(/\.jpe?g$/i, '');
      jobs.push({ set, sku, file, color: m[2].toUpperCase(), n: Number(m[3]), from: path.join(skuDir, name) });
    }
  }
}

const target = local ? 'local' : 'supabase';
const previous = fs.existsSync(manifestFile) && !force ? JSON.parse(fs.readFileSync(manifestFile, 'utf8')) : null;
// A manifest from the other target lists URLs this run does not write: start over.
const manifest = previous && (previous.target ?? 'supabase') === target
  ? previous
  : { target, bucket: local ? null : BUCKET, prefix: PREFIX, widths: WIDTHS.map((w) => w.width), photos: {} };
const done = new Set(Object.values(manifest.photos).flat().map((p) => `${p.set}/${p.sku}/${p.file}`));
const pending = jobs.filter((j) => !done.has(`${j.set}/${j.sku}/${j.file}`));
const todo = pending.slice(0, limit);
console.log(
  `${jobs.length} photos found (${sets.join(' + ')}), ${jobs.length - pending.length} already uploaded, ` +
    `${pending.length} to go${todo.length < pending.length ? ` (this run: ${todo.length})` : ''}.`
);

const db = local ? null : createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

async function ensureBucket() {
  if (local) return;
  const { data } = await db.storage.getBucket(BUCKET);
  if (data) {
    if (!data.public) await db.storage.updateBucket(BUCKET, { public: true });
    return;
  }
  const { error } = await db.storage.createBucket(BUCKET, {
    public: true,
    fileSizeLimit: '5MB',
    allowedMimeTypes: ['image/webp', 'image/jpeg', 'image/png'],
  });
  if (error) throw new Error(`create bucket ${BUCKET}: ${error.message}`);
  console.log(`created public bucket "${BUCKET}"`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Stores one file and returns its public URL. */
async function put(objectPath, body) {
  if (local) {
    const to = path.join(root, 'public', objectPath);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, body);
    return `/${objectPath}`;
  }
  for (let attempt = 1; ; attempt++) {
    const { error } = await db.storage.from(BUCKET).upload(objectPath, body, {
      contentType: 'image/webp',
      cacheControl: '31536000', // a year: the object path changes if the photo does
      upsert: true,
    });
    if (!error) return db.storage.from(BUCKET).getPublicUrl(objectPath).data.publicUrl;
    if (attempt >= 4) throw new Error(`${objectPath}: ${error.message}`);
    await sleep(1000 * 2 ** attempt);
  }
}

function saveManifest() {
  for (const list of Object.values(manifest.photos)) list.sort((a, b) => (a.set + a.file).localeCompare(b.set + b.file));
  fs.mkdirSync(path.dirname(manifestFile), { recursive: true });
  fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 1) + '\n');
}

let uploaded = 0;
let bytes = 0;
const failed = [];
const started = Date.now();

async function work(job) {
  const input = fs.readFileSync(job.from);
  const record = { set: job.set, sku: job.sku, file: job.file, color: job.color, n: job.n, src: '', bytes: 0 };
  for (const w of WIDTHS) {
    const body = await sharp(input)
      .rotate()
      .resize({ width: w.width, withoutEnlargement: true })
      .webp({ quality: w.quality })
      .toBuffer();
    const objectPath = `${PREFIX}/${w.dir}/${job.sku}/${job.set}/${job.file}.webp`;
    const url = await put(objectPath, body);
    record.bytes += body.length;
    if (w.dir === 'w1000') record.src = url;
  }
  (manifest.photos[job.sku] ??= []).push(record);
  uploaded++;
  bytes += record.bytes;
  if (uploaded % 100 === 0) saveManifest();
  if (uploaded % 250 === 0 || uploaded === todo.length) {
    const secs = (Date.now() - started) / 1000;
    const eta = Math.round(((todo.length - uploaded) * secs) / uploaded / 60);
    console.log(`${uploaded}/${todo.length} photos, ${(bytes / 1e6).toFixed(0)} MB, ${Math.round(secs)} s elapsed, ~${eta} min left`);
  }
}

async function run() {
  await ensureBucket();
  let next = 0;
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (next < todo.length) {
        const job = todo[next++];
        try {
          await work(job);
        } catch (err) {
          failed.push(`${job.set}/${job.sku}/${job.file}: ${err.message}`);
        }
      }
    })
  );
  saveManifest();
  const all = Object.values(manifest.photos).flat();
  const totalMb = all.reduce((s, p) => s + p.bytes, 0) / 1e6;
  console.log(
    `done: ${uploaded} uploaded this run; ${all.length} photos for ${Object.keys(manifest.photos).length} SKUs in ` +
      `${local ? `public/${PREFIX}` : `${BUCKET}/${PREFIX}`} (${totalMb.toFixed(0)} MB) — ${path.relative(root, manifestFile)}`
  );
  if (failed.length) {
    console.error(`${failed.length} failed (run again to retry):\n  ${failed.slice(0, 20).join('\n  ')}`);
    process.exit(1);
  }
}

process.on('SIGINT', () => {
  saveManifest();
  console.log(`\ninterrupted: ${uploaded} uploaded, progress saved — run again to continue.`);
  process.exit(130);
});

run().catch((err) => {
  saveManifest();
  console.error(err.message);
  process.exit(1);
});
