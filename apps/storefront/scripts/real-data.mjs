/**
 * Shared by scripts/eval-sms.mjs and scripts/eval-phishvn.mjs: the public datasets used to test
 * "Xác minh với chính chủ" on real data (docs/contest/DANH-GIA-DU-LIEU-THAT.md).
 *
 * The data is downloaded on first use into .data/datasets/ (git-ignored), pinned to one version and
 * checked by SHA-256, so a rerun reads the same bytes. It is never committed or put in the submission:
 * both datasets are CC BY 4.0 and credited in README §4.3.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { officialChannels, trustRegistry } from '../lib/verify/rules.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = join(ROOT, '.data', 'datasets');
export const OUT_DIR = join(ROOT, '.data', 'eval');

/** Vietnamese SMS Dataset with Quality Assurance (Trần Nguyễn Thái Tuấn et al., 2026), CC BY 4.0. */
export const SMS = {
  name: 'Vietnamese SMS Dataset with Quality Assurance',
  credit: 'Trần Nguyễn Thái Tuấn, Lê Hoàng Khang, Nguyễn Minh Tài, Nguyễn Văn Thắng, Mai Hoàng Đỉnh (2026), CC BY 4.0',
  url: 'https://github.com/trannguyenthaituan251209/vietnamese_sms_dataset',
  commit: '464a028878023598e16f2f344ee36f7d5d74257f',
  /** The files' SHA-256 goes into each result (loadSms) instead of being checked here. */
  dir: join(DATA_DIR, 'vn-sms'),
};

/** PhishVN v3.1.0 (Mendeley Data, DOI 10.17632/b97hxbxtpd.4, Thai Nguyen Vu, UTC2, 2026), CC BY 4.0. */
export const PHISHVN = {
  name: 'PhishVN v3.1.0',
  credit: 'Thai Nguyen Vu (UTC2), DOI 10.17632/b97hxbxtpd.4, CC BY 4.0; upstream: NCSC Tín Nhiệm Mạng, ChongLuaDao, Tranco',
  url: 'https://data.mendeley.com/datasets/b97hxbxtpd/4',
  zip: 'https://data.mendeley.com/public-files/datasets/b97hxbxtpd/files/d5724d4d-9c2b-46b7-810e-cf290c3bfd87/file_downloaded',
  sha256: '308351e9d0c0fca13a81f2f63524a7dee08ccba6c775848d125b3da5525d0ab5',
  dir: join(DATA_DIR, 'phishvn'),
};

export const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

async function download(url) {
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

/** The SMS split as [{ text, label }], downloading it at the pinned commit when missing. */
export async function loadSms(split) {
  const file = join(SMS.dir, `${split}.csv`);
  if (!existsSync(file)) {
    mkdirSync(SMS.dir, { recursive: true });
    const url = `https://raw.githubusercontent.com/trannguyenthaituan251209/vietnamese_sms_dataset/${SMS.commit}/${split}.csv`;
    console.log(`Downloading ${url}`);
    writeFileSync(file, await download(url));
  }
  const buf = readFileSync(file);
  const rows = parseCsv(buf.toString('utf8'));
  return { sha256: sha256(buf), rows: rows.map((r, i) => ({ id: `${split}-${i}`, text: r.message, label: Number(r.label) })) };
}

/** PhishVN's URL table (data/dataset_url.csv), downloading and checking the open zip when missing. */
export async function loadPhishvn() {
  const zip = join(PHISHVN.dir, 'PhishVN_v3.1.0_open.zip');
  const csv = join(PHISHVN.dir, 'open', 'data', 'dataset_url.csv');
  if (!existsSync(zip)) {
    mkdirSync(PHISHVN.dir, { recursive: true });
    console.log(`Downloading ${PHISHVN.url}`);
    writeFileSync(zip, await download(PHISHVN.zip));
  }
  const got = sha256(readFileSync(zip));
  if (got !== PHISHVN.sha256) throw new Error(`PhishVN zip: SHA-256 ${got}, want ${PHISHVN.sha256}`);
  if (!existsSync(csv)) execFileSync('unzip', ['-oq', zip, '-d', join(PHISHVN.dir, 'open')]);
  return parseCsv(readFileSync(csv, 'utf8'));
}

/** RFC 4180 CSV (quoted fields, "" escapes, newlines inside quotes, a BOM) → objects keyed by the header. */
export function parseCsv(text) {
  const s = text.replace(/^﻿/, '');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') (field += '"'), i++;
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') row.push(field), (field = '');
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field), rows.push(row), (row = []), (field = '');
    } else field += c;
  }
  if (field || row.length) row.push(field), rows.push(row);
  const [head, ...body] = rows.filter((r) => r.length > 1 || r[0]);
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

/** The demo shop's channels exactly as scripts/eval-claims.mjs and the app see them. */
export function demoChannels() {
  return officialChannels({
    shop: { name: 'MODA', phone: '1900 1234', email: 'hello@moda.store' },
    extra: JSON.parse(readFileSync(join(ROOT, 'data', 'verify', 'channels.json'), 'utf8')),
  });
}

/** The Tín Nhiệm Mạng registry exactly as lib/verify/index.ts gives it to the rules. */
export function demoCertified() {
  return trustRegistry(JSON.parse(readFileSync(join(ROOT, 'data', 'verify', 'tin-nhiem-mang.json'), 'utf8')));
}

/** SHA-256 of the rule files, so a result says which version of the rules produced it. */
export function rulesVersion() {
  const files = ['lib/verify/claims.ts', 'lib/verify/rules.ts', 'data/verify/channels.json', 'data/verify/tin-nhiem-mang.json'];
  return sha256(files.map((f) => readFileSync(join(ROOT, f))).join('\n')).slice(0, 12);
}

/** A seeded shuffle (mulberry32), so a sample is the same on every run. */
export function shuffled(items, seed = 20261130) {
  let a = seed >>> 0;
  const rand = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function writeResult(name, value) {
  mkdirSync(OUT_DIR, { recursive: true });
  const file = join(OUT_DIR, name);
  writeFileSync(file, JSON.stringify(value, null, 1));
  return file;
}

export const pct = (n, d) => (d ? `${((100 * n) / d).toFixed(1)}%` : '–');
