#!/usr/bin/env node
/**
 * Builds the judges' 1-page guide (index.html → out/HUONG-DAN-SU-DUNG.pdf).
 *
 *   node docs/contest/huong-dan/build.mjs
 *
 * The giamkhao password is read from the Railway service (STAFF_USERS) with the
 * Railway CLI, so it never sits in git; out/ is git-ignored. CONTACT (optional
 * env) fills the "Liên hệ khi lỗi" line; without it the line is left out.
 * Renders with headless Chrome and fails unless the PDF is exactly 1 page.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SITE = process.env.SITE_URL || 'https://e-commerce-competi-production.up.railway.app';
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const CONTACT = (process.env.CONTACT || '').trim();

const vars = JSON.parse(execFileSync('railway', ['variable', 'list', '--json'], { encoding: 'utf8' }));
const judge = (vars.STAFF_USERS || '').split(',').find((e) => e.startsWith('giamkhao:'));
if (!judge) throw new Error('No giamkhao account in STAFF_USERS on Railway.');
const password = judge.slice('giamkhao:'.length);

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
let html = fs.readFileSync(path.join(here, 'index.html'), 'utf8')
  .replaceAll('{{SITE}}', SITE)
  .replaceAll('{{SITE_LABEL}}', SITE.replace(/^https:\/\//, ''))
  .replaceAll('{{STAFF_PASSWORD}}', esc(password));
html = CONTACT
  ? html.replace('{{CONTACT}}', esc(CONTACT))
  : html.replace(/<!--CONTACT-->[\s\S]*?<!--\/CONTACT-->/, '');

const out = path.join(here, 'out');
fs.mkdirSync(out, { recursive: true });
const filled = path.join(out, 'HUONG-DAN-SU-DUNG.html');
const pdf = path.join(out, 'HUONG-DAN-SU-DUNG.pdf');
fs.writeFileSync(filled, html);
execFileSync(CHROME, ['--headless', '--disable-gpu', '--no-pdf-header-footer', `--print-to-pdf=${pdf}`, `file://${filled}`], { stdio: 'ignore' });

const pages = Number(/Pages:\s+(\d+)/.exec(execFileSync('pdfinfo', [pdf], { encoding: 'utf8' }))?.[1]);
if (pages !== 1) throw new Error(`The guide is ${pages} pages; it must fit on 1 A4 page.`);
console.log(`✔ ${path.relative(process.cwd(), pdf)} (1 page${CONTACT ? '' : ', no contact line'})`);
