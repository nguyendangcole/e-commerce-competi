#!/usr/bin/env node
/**
 * The link rules of "Xác minh với chính chủ" on real URLs: PhishVN v3.1.0 (Thai Nguyen Vu, UTC2, 2026,
 * DOI 10.17632/b97hxbxtpd.4, CC BY 4.0). Verified core: 2,587 phishing URLs from NCSC "Tín Nhiệm Mạng"
 * (gold/silver) and 16,410 legitimate ones (Tín Nhiệm Mạng's certified sites and organisations, Tranco);
 * plus 34,119 lower-confidence "bronze" phishing URLs (ChongLuaDao, OpenPhish), reported separately.
 *
 *   npm run eval:phishvn               rules only (no LLM), a few seconds
 *   npm run eval:phishvn -- --verbose  list every legitimate URL called a look-alike, every missed brand
 *   npm run eval:phishvn -- --no-registry  without the Tín Nhiệm Mạng registry, to compare
 *
 * Each URL is checked on its own, the way it would look pasted alone into the check card: the message
 * claims no sender, so the shop's own context does not apply. The result to read is the look-alike rule
 * (a host using MODA's or a partner's name without being theirs). Any other unknown link gets the same
 * generic warning whether it is phishing or not, so "warned" alone says nothing about phishing.
 * Writes .data/eval/phishvn-rules.json.
 */
import { checkClaims } from '../lib/verify/rules.ts';
import { ruleClaims } from '../lib/verify/claims.ts';
import { demoCertified, demoChannels, loadPhishvn, pct, PHISHVN, rulesVersion, writeResult } from './real-data.mjs';

const VERBOSE = process.argv.includes('--verbose');
const channels = demoChannels();
// --no-registry: without the Tín Nhiệm Mạng registry. With it, the registry's own sites (PhishVN's
// "tinnhiem_web"/"tinnhiem_org" legitimate rows) are certified by construction: read the Tranco rows.
const NO_REGISTRY = process.argv.includes('--no-registry');
const certified = NO_REGISTRY ? undefined : demoCertified();
const version = rulesVersion();
/** Names of the demo shop and its partners, as they appear in hosts (the rules' own list, plus spelled-out names). */
const BRAND_TOKENS = ['moda', 'momo', 'ghn', 'ghtk', 'giaohangnhanh', 'giaohangtietkiem'];

const rows = await loadPhishvn();
console.log(`${PHISHVN.name} (${PHISHVN.credit}). Rules version ${version}${NO_REGISTRY ? ', WITHOUT the Tín Nhiệm Mạng registry' : ''}.`);

function judge(r) {
  const claims = ruleClaims(r.url, { shopName: 'MODA' });
  if (!claims.links.length) return { found: false, rule: null, verdict: 'unknown' };
  const v = checkClaims(claims, { channels, certified, text: r.url });
  const f = v.findings.find((x) => /_link$/.test(x.rule));
  return { found: true, rule: f?.rule ?? null, level: f?.level ?? null, verdict: v.verdict, host: claims.links[0].host };
}

const groups = {
  'phishing, verified (NCSC, gold/silver)': rows.filter((r) => r.label === 'phishing' && (r.tier === 'gold' || r.tier === 'silver')),
  'phishing, bronze (ChongLuaDao, OpenPhish)': rows.filter((r) => r.label === 'phishing' && r.tier === 'bronze'),
  'legitimate, Tín Nhiệm Mạng registry (certified by construction)': rows.filter((r) => r.label === 'benign' && r.source.startsWith('tinnhiem')),
  'legitimate, Tranco top lists (global and .vn)': rows.filter((r) => r.label === 'benign' && r.source.startsWith('tranco')),
};
const out = { dataset: PHISHVN.name, doi: '10.17632/b97hxbxtpd.4', zip_sha256: PHISHVN.sha256, rulesVersion: version, at: new Date().toISOString(), groups: {} };
const hasBrand = (domain) => BRAND_TOKENS.filter((b) => domain.toLowerCase().includes(b));
// A bank's word in the host, the way the rules read it (whole part, or run together from 4 letters, or a
// 3-letter word with digits), on a host that is not a real bank domain.
const bankWords = channels.banks.flatMap((bank) => bank.brands.map((word) => ({ word, bank: bank.name.split(' (')[0] })));
const realBank = (host) => channels.banks.some((b) => b.domains.some((d) => host === d || host.endsWith(`.${d}`)));
const bankIn = (domain) => {
  const host = domain.toLowerCase().replace(/^www\./, '');
  if (realBank(host)) return null;
  const labels = host.split(/[.-]/);
  return bankWords.find(({ word }) => labels.some((l) => l === word || (word.length >= 4 ? l.includes(word) : l.startsWith(word) && /^\d+$/.test(l.slice(word.length)))))?.bank ?? null;
};

for (const [name, rs] of Object.entries(groups)) {
  const judged = rs.map((r) => ({ url: r.url, domain: r.domain, scenario: r.scenario, source: r.source, brands: hasBrand(r.domain), bank: bankIn(r.domain), ...judge(r) }));
  const n = judged.length;
  const tally = {};
  for (const j of judged) tally[j.found ? j.rule ?? 'no_link_rule' : 'link_not_found'] = (tally[j.found ? j.rule ?? 'no_link_rule' : 'link_not_found'] ?? 0) + 1;
  const warned = judged.filter((j) => j.verdict === 'scam' || j.verdict === 'suspicious').length;
  const branded = judged.filter((j) => j.brands.length);
  const brandHit = branded.filter((j) => j.rule === 'lookalike_link');
  console.log(`\n${name}: ${n} URLs`);
  console.log(`  Outcome of the link rules: ${Object.entries(tally).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v} (${pct(v, n)})`).join(', ')}`);
  console.log(`  Any warning (scam or suspicious): ${warned} (${pct(warned, n)})`);
  console.log(`  Hosts containing ${BRAND_TOKENS.join('/')}: ${branded.length}; called a look-alike: ${brandHit.length} (${pct(brandHit.length, branded.length)})`);
  const byToken = {};
  for (const j of branded) for (const b of j.brands) (byToken[b] ??= { n: 0, lookalike: 0 }), byToken[b].n++, j.rule === 'lookalike_link' && byToken[b].lookalike++;
  console.log(`    by name: ${Object.entries(byToken).map(([b, x]) => `${b} ${x.lookalike}/${x.n}`).join(', ') || 'none'}`);
  const banked = judged.filter((j) => j.bank);
  const bankHit = banked.filter((j) => j.rule === 'lookalike_link');
  console.log(`  Hosts with a bank's name that are not a real bank domain: ${banked.length}; called a look-alike: ${bankHit.length} (${pct(bankHit.length, banked.length)})`);
  if (banked.length) {
    const byBank = {};
    for (const j of banked) (byBank[j.bank] ??= [0, 0]), byBank[j.bank][1]++, j.rule === 'lookalike_link' && byBank[j.bank][0]++;
    console.log(`    by bank: ${Object.entries(byBank).sort((a, b) => b[1][1] - a[1][1]).map(([b, [k, n]]) => `${b} ${k}/${n}`).join(', ')}`);
  }
  if (VERBOSE && name.startsWith('legitimate')) for (const j of banked) console.log(`    ✖ legitimate with a bank's name: ${j.domain} → ${j.rule}`);
  if (VERBOSE) {
    for (const j of branded.filter((x) => x.rule !== 'lookalike_link')) console.log(`    · not a look-alike: ${j.domain} → ${j.rule ?? (j.found ? '-' : 'link not found')}`);
    if (name.startsWith('legitimate')) for (const j of judged.filter((x) => x.rule === 'lookalike_link')) console.log(`    ✖ legitimate called a look-alike: ${j.domain}`);
    for (const j of judged.filter((x) => !x.found).slice(0, 15)) console.log(`    · link not found in: ${j.url}`);
  }
  out.groups[name] = { n, tally, warned, branded: branded.length, brandLookalike: brandHit.length, byToken, bankBranded: judged.filter((j) => j.bank).length, bankLookalike: judged.filter((j) => j.bank && j.rule === 'lookalike_link').length, lookalikes: judged.filter((j) => j.rule === 'lookalike_link').map((j) => j.domain), notFound: judged.filter((j) => !j.found).map((j) => j.url).slice(0, 200) };
}
console.log(`  → ${writeResult(`phishvn-rules${NO_REGISTRY ? '-noregistry' : ''}.json`, out)}`);
