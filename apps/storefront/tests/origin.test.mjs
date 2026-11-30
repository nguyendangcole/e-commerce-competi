// Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publicOrigin, siteUrl } from '../lib/origin.ts';

/** The NextRequest fields publicOrigin reads: next start -H 0.0.0.0 behind Caddy. */
function req(headers, nextOrigin = 'https://0.0.0.0:3000') {
  const u = new URL(nextOrigin);
  return { headers: new Headers(headers), nextUrl: { origin: u.origin, protocol: u.protocol } };
}

test('behind Caddy the browser-facing host wins over the bind address', () => {
  const r = req({ host: 'moda.example.com', 'x-forwarded-host': 'moda.example.com', 'x-forwarded-proto': 'https' });
  assert.equal(publicOrigin(r), 'https://moda.example.com');
  assert.equal(siteUrl(r, '/account?x=1').href, 'https://moda.example.com/account?x=1');
});

test('Host alone is enough (next dev, no proxy)', () => {
  assert.equal(publicOrigin(req({ host: 'localhost:3000' }, 'http://localhost:3000')), 'http://localhost:3000');
});

test('a chain of proxies: the first hop is the one the browser used', () => {
  const r = req({ host: 'storefront:3000', 'x-forwarded-host': 'moda.example.com, storefront:3000', 'x-forwarded-proto': 'https, http' });
  assert.equal(publicOrigin(r), 'https://moda.example.com');
});

test('no Host header falls back to nextUrl', () => {
  assert.equal(publicOrigin(req({}, 'http://localhost:3000')), 'http://localhost:3000');
});
