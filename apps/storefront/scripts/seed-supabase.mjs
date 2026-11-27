#!/usr/bin/env node
/**
 * Loads the demo store (data/seed/tables.json) into Supabase.
 *
 *   1. Run supabase/schema.sql once in the Supabase SQL editor.
 *   2. Put SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local.
 *   3. npm run seed:supabase            (add --reset to wipe the catalogue first)
 *
 * --seed <name> loads data/seed/tables.<name>.json instead, e.g.
 * `npm run seed:supabase -- --seed moda --reset` for the MODA test catalogue
 * (build it first with `npm run seed:build:moda`), `--seed yody` for the YODY
 * catalogue (`npm run seed:build:yody`).
 *
 * Rows keep the ids from the seed file, so variant ids stay stable between the
 * no-database mode and the database (carts in cookies survive the switch).
 * Customers, orders and form submissions are never touched.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Minimal .env.local / .env loader (no dependency).
for (const file of ['.env.local', '.env']) {
  const p = path.join(root, file);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (in .env.local) first.');
  process.exit(1);
}

const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const seedIdx = process.argv.indexOf('--seed');
const seedName = seedIdx > -1 ? process.argv[seedIdx + 1] : null;
const seedFile = path.join(root, seedName ? `data/seed/tables.${seedName}.json` : 'data/seed/tables.json');
if (!fs.existsSync(seedFile)) {
  const hint = { moda: 'npm run seed:build:moda', yody: 'npm run seed:build:yody' }[seedName];
  console.error(`Not found: ${path.relative(root, seedFile)}${hint ? ` — run \`${hint}\` first.` : ''}`);
  process.exit(1);
}
const tables = JSON.parse(fs.readFileSync(seedFile, 'utf8'));
const reset = process.argv.includes('--reset');

// Parent tables first. The key column decides upsert conflicts.
const ORDER = [
  ['store_settings', 'key'],
  ['products', 'id'],
  ['product_images', 'id'],
  ['variants', 'id'],
  ['collections', 'id'],
  ['collection_products', 'collection_id,product_id'],
  ['menus', 'handle'],
  ['menu_links', 'id'],
  ['pages', 'id'],
  ['blogs', 'id'],
  ['articles', 'id'],
];

async function run() {
  if (reset) {
    for (const [table, key] of [...ORDER].reverse()) {
      if (table === 'store_settings') continue;
      const col = key.split(',')[0];
      const { error } = await db.from(table).delete().not(col, 'is', null);
      if (error) throw new Error(`reset ${table}: ${error.message}`);
      console.log(`cleared ${table}`);
    }
  }

  for (const [table, key] of ORDER) {
    const rows = tables[table] ?? [];
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await db.from(table).upsert(rows.slice(i, i + 500), { onConflict: key });
      if (error) throw new Error(`${table}: ${error.message}`);
    }
    console.log(`${table}: ${rows.length} rows`);
  }

  // bigserial sequences must move past the explicit ids we inserted.
  const { error } = await db.rpc('sync_id_sequences');
  if (error) throw new Error(`sync_id_sequences: ${error.message}`);
  console.log('id sequences synced — done.');
}

run().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
