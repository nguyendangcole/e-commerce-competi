#!/usr/bin/env node
/**
 * Builds data/verify/tin-nhiem-mang.json: the domains certified by Tín Nhiệm Mạng (NCSC), as captured in
 * PhishVN v3.1.0 (Thai Nguyen Vu, UTC2, 2026, DOI 10.17632/b97hxbxtpd.4, CC BY 4.0): its "tinnhiem_web"
 * rows (certified websites) and "tinnhiem_org" rows (the directory of certified organisations, with names).
 * Scraped by the PhishVN author in July 2026.
 *
 *   npm run build:tin-nhiem-mang
 *
 * The rules (lib/verify/rules.ts trustRegistry) read it so that a link to a certified site, in a message
 * that does not pretend to be the shop, is a note instead of a warning (docs/contest/DANH-GIA-DU-LIEU-THAT.md).
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadPhishvn, PHISHVN } from './real-data.mjs';

const OUT = join(import.meta.dirname, '..', 'data', 'verify', 'tin-nhiem-mang.json');
// Never certify everything under a public suffix or a site anyone can publish on.
const NEVER = /^(?:(?:com|net|org|edu|gov|ac|info|biz|name|pro|health|int)\.vn|vn|[a-z]+)$/;
const SHARED_HOSTING = new Set(['google.com', 'sites.google.com', 'weebly.com', 'blogspot.com', 'wixsite.com', 'wordpress.com', 'github.io', 'zalo.me', 'facebook.com', 'firebaseapp.com', 'web.app', 'vercel.app', 'netlify.app', 'pages.dev', 'page.link', 'canva.site', 'notion.site']);

const rows = await loadPhishvn();
const domains = {};
let skipped = 0;
for (const r of rows) {
  if (r.label !== 'benign' || (r.source !== 'tinnhiem_web' && r.source !== 'tinnhiem_org')) continue;
  const domain = r.domain.toLowerCase().trim().replace(/^www\./, '').replace(/\.$/, '');
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain) || NEVER.test(domain) || SHARED_HOSTING.has(domain)) {
    skipped += 1;
    continue;
  }
  const org = r.impersonated_org && r.impersonated_org !== 'nan' ? r.impersonated_org.trim() : null;
  if (!(domain in domains) || (org && !domains[domain])) domains[domain] = org;
}
const sorted = Object.fromEntries(Object.entries(domains).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(
  OUT,
  `${JSON.stringify(
    {
      about:
        'Domains certified by Tín Nhiệm Mạng (NCSC, tinnhiemmang.vn): certified websites and the directory of certified organisations (with the organisation name when the directory gives one). A link to one of these, or to a subdomain of one, in a message that does not pretend to be the shop, is a note rather than a warning (lib/verify/rules.ts trustRegistry). Certification is about the site, not about the message: a scam can still link to a real site, and a certified site can be hacked. Built by scripts/build-tin-nhiem-mang.mjs.',
      source: `${PHISHVN.name} (${PHISHVN.credit}), ${PHISHVN.url}; rows "tinnhiem_web" and "tinnhiem_org", scraped by the PhishVN author in 07/2026`,
      license: 'CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Credit: NCSC Tín Nhiệm Mạng; PhishVN, Thai Nguyen Vu (UTC2), DOI 10.17632/b97hxbxtpd.4',
      count: Object.keys(sorted).length,
      domains: sorted,
    },
    null,
    0,
  )}\n`,
);
console.log(`${Object.keys(sorted).length} domains (${Object.values(sorted).filter(Boolean).length} with an organisation name), ${skipped} skipped → ${OUT}`);
