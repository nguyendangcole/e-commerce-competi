#!/usr/bin/env node
/**
 * Checks the demo data (npm run seed:demo) against a running storefront with the real LLM:
 * every message in public/demo/tin-nhan-mau.json gets the verdict and the findings it
 * expects for the signed-in shopper Mai, and the order lookups respect privacy.
 *
 *   node scripts/check-demo.mjs [base-url]      (default http://localhost:3000)
 *
 * Accounts: mai.demo@example.com and nam.demo@example.com, password DEMO_PASSWORD (default "moda-demo").
 * Exit code 1 if any check fails.
 */
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const BASE = (args.find((a) => !a.startsWith('--')) || 'http://localhost:3000').replace(/\/$/, '');
const PASSWORD = process.env.DEMO_PASSWORD || 'moda-demo';
const IP = `10.66.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const { messages } = JSON.parse(readFileSync(new URL('../public/demo/tin-nhan-mau.json', import.meta.url), 'utf8'));

let failures = 0;
function check(ok, label, detail) {
  console.log(`${ok ? '✔' : '✖'} ${label}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 600)}` : ''}`);
  if (!ok) failures++;
}

/** Signs in through the storefront's own form (POST /account/login), returns the session cookie. */
async function signIn(email) {
  const body = new URLSearchParams({ form_type: 'customer_login', 'customer[email]': email, 'customer[password]': PASSWORD });
  const res = await fetch(`${BASE}/account/login`, { method: 'POST', body, redirect: 'manual', headers: { 'X-Forwarded-For': IP } });
  const cookie = (res.headers.getSetCookie?.() || []).map((c) => c.split(';')[0]).join('; ');
  const location = res.headers.get('location') || '';
  return res.status >= 300 && res.status < 400 && !location.includes('error') && cookie ? cookie : null;
}
async function verify(message, cookie, extra = {}) {
  const res = await fetch(`${BASE}/api/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': IP, ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify({ message, ...extra }),
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const rules = (d) => (d.findings || []).map((f) => f.rule);
// /api/verify allows 10 checks a minute per client: spread them out a little.
const pause = () => new Promise((r) => setTimeout(r, 6500));

const mai = await signIn('mai.demo@example.com');
check(!!mai, 'Mai signs in (mai.demo@example.com)');
const nam = await signIn('nam.demo@example.com');
check(!!nam, 'Nam signs in (nam.demo@example.com)');
if (!mai || !nam) {
  console.log('\nRun `npm run seed:demo` first (and the same DEMO_PASSWORD).');
  process.exit(1);
}

const orders = await fetch(`${BASE}/api/assistant/tools/orders`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: mai, 'X-Forwarded-For': IP }, body: '{}' }).then((r) => r.json());
// The tool lists the 3 most recent (lib/assistant-tools.ts); the rest are found by number.
check((orders.orders || []).map((o) => o.number).join(',') === '1017,1016,1015', `"Track my order" lists Mai's latest orders: ${(orders.orders || []).map((o) => o.name).join(' ')}`, orders);

for (const m of messages) {
  const r = await verify(m.text, mai);
  const got = rules(r.data);
  const missing = m.expect.rules.filter((x) => !got.includes(x));
  check(r.status === 200 && r.data.verdict === m.expect.verdict && !missing.length, `${m.label} → ${r.data.label ?? r.status}${missing.length ? ` (missing ${missing.join(', ')})` : ''}`, r.data.findings ?? r.data);
  for (const f of (r.data.findings || []).filter((x) => /^order_|amount_/.test(x.rule))) console.log(`    ${f.text}`);
  await pause();
}

// Privacy: someone else's order, and no account at all.
const first = messages.find((m) => m.id === 'scam-refund-1003');
const other = await verify(first.text, nam);
check(rules(other.data).includes('order_not_found') && !rules(other.data).includes('order_contradiction'), "Nam checking Mai's #1003: not in his account (nothing about it shown)", other.data.findings);
await pause();
const anon = await verify(first.text, null);
check(rules(anon.data).includes('order_unverified'), 'signed out: asks to sign in or give the order email', anon.data.findings);
await pause();
const byEmail = await verify(first.text, null, { email: 'mai.demo@example.com' });
check(rules(byEmail.data).includes('order_contradiction'), "signed out with Mai's order email: checked against #1003", byEmail.data.findings);

console.log(failures ? `\n${failures} check(s) failed.` : '\nAll checks passed.');
process.exit(failures ? 1 : 0);
