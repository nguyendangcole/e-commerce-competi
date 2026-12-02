#!/usr/bin/env node
/**
 * Measures the claim extraction of "Xác minh với chính chủ" (lib/verify/claims.ts)
 * on the sample messages in tests/fixtures/claim-samples.json: with the real
 * LLM (LLM_* settings) and with the regex rules alone, field by field.
 *
 *   npm run eval:claims              (reads .env.local; one LLM call per sample)
 *   npm run eval:claims -- --verbose (also prints every extraction)
 *   npm run eval:claims -- --set=thuc-te   (held-out samples written from real-world warnings; --set=all for both)
 *   npm run eval:claims -- --delay=4000     (wait between samples, so the free tier does not answer 429)
 *
 * Add held-out samples written by someone who has not read the rules: the
 * rules were written with these samples in view, so their score here is
 * optimistic.
 */
import { readFileSync } from 'node:fs';
import { createLlm, llmConfigFromEnv } from '../lib/llm/client.ts';
import { extractClaims, ruleClaims } from '../lib/verify/claims.ts';
import { explainVerdict } from '../lib/verify/explain.ts';
import { checkClaims, officialChannels, trustRegistry } from '../lib/verify/rules.ts';
import { compareClaims, SCORED_FIELDS, view } from '../tests/fixtures/compare-claims.mjs';

// The demo shop's settings (data/seed/tables.json) plus data/verify/channels.json, as the app sees them.
const channels = officialChannels({
  shop: { name: 'MODA', phone: '1900 1234', email: 'hello@moda.store' },
  extra: JSON.parse(readFileSync(new URL('../data/verify/channels.json', import.meta.url), 'utf8')),
});
// The Tín Nhiệm Mạng registry, as lib/verify/index.ts gives it to the rules.
const certified = trustRegistry(JSON.parse(readFileSync(new URL('../data/verify/tin-nhiem-mang.json', import.meta.url), 'utf8')));
/** Plan §4: a scam must be called a scam; a genuine message must raise no alarm. */
const verdictRight = (sample, verdict) => (sample.scam ? verdict === 'scam' : verdict === 'consistent' || verdict === 'unknown');

const VERBOSE = process.argv.includes('--verbose');
/** Also write the explanation (step 3) for each sample, to read by eye; one more LLM call each. */
const EXPLAIN = process.argv.includes('--explain');
const explained = { llm: 0, template: 0, reasons: [] };
/** Wait between samples (--delay=<ms>): back to back, the free tier answers 429 after about 20 calls (30/11). */
const DELAY = Number((process.argv.find((a) => a.startsWith('--delay=')) ?? '--delay=0').slice(8)) || 0;
// goc: the samples the rules were written with (optimistic); thuc-te: held-out, from police and press warnings.
const SETS = { goc: 'claim-samples.json', 'thuc-te': 'claim-samples-thuc-te.json' };
const SET = (process.argv.find((a) => a.startsWith('--set=')) ?? '--set=goc').slice(6);
const files = SET === 'all' ? Object.values(SETS) : [SETS[SET]];
if (!files[0]) {
  console.log(`✖ Unknown --set=${SET} (goc, thuc-te, all).`);
  process.exit(1);
}
const samples = files.flatMap((f) => JSON.parse(readFileSync(new URL(`../tests/fixtures/${f}`, import.meta.url), 'utf8')).samples);
const llm = createLlm(llmConfigFromEnv(process.env));
if (!llm.configured) {
  console.log('✖ Set LLM_BASE_URL, LLM_API_KEY and LLM_MODEL first (npm run check:llm).');
  process.exit(1);
}

const score = { llm: { ok: 0, fields: 0, fallback: 0, dropped: 0, ms: [], caught: 0, flagged: 0, alarms: 0 }, rules: { ok: 0, fields: 0, caught: 0, flagged: 0, alarms: 0 } };
const fieldMiss = { llm: Object.fromEntries(SCORED_FIELDS.map((f) => [f, 0])), rules: Object.fromEntries(SCORED_FIELDS.map((f) => [f, 0])) };
const show = (d) => d.map((x) => `${x.field}: got ${JSON.stringify(x.got)}, want ${JSON.stringify(x.want)}`).join('; ');

for (const s of samples) {
  const t0 = Date.now();
  let fellBack = null;
  const c = await extractClaims(s.text, { llm, shopName: 'MODA', onFallback: (e) => (fellBack = e) });
  const ms = Date.now() - t0;
  const r = ruleClaims(s.text, { shopName: 'MODA' });

  const dl = compareClaims(c, s.expect);
  const dr = compareClaims(r, s.expect);
  const topicNote = c.topic === s.expect.topic ? '' : ` (topic ${c.topic}, want ${s.expect.topic})`;
  if (c.source === 'rules') score.llm.fallback += 1;
  score.llm.dropped += c.dropped;
  score.llm.ms.push(ms);
  const verdictLlm = checkClaims(c, { channels, certified, text: s.text });
  const vl = verdictLlm.verdict;
  const vr = checkClaims(r, { channels, certified, text: s.text }).verdict;
  for (const [k, diffs, verdict] of [['llm', dl, vl], ['rules', dr, vr]]) {
    if (!diffs.length) score[k].ok += 1;
    score[k].fields += SCORED_FIELDS.length - diffs.length;
    for (const d of diffs) fieldMiss[k][d.field] += 1;
    if (s.scam && verdict === 'scam') score[k].caught += 1;
    if (s.scam && (verdict === 'scam' || verdict === 'suspicious')) score[k].flagged += 1;
    if (!s.scam && (verdict === 'scam' || verdict === 'suspicious')) score[k].alarms += 1;
  }

  const src = c.source === 'llm' ? `${c.model}, ${ms} ms` : `RULES (LLM failed: ${fellBack?.kind ?? '?'})`;
  const verdictNote = `→ ${vl}${verdictRight(s, vl) ? '' : ` ✖ (want ${s.scam ? 'scam' : 'no alarm'})`}${vr === vl ? '' : `; rules alone → ${vr}`}`;
  console.log(`${dl.length || !verdictRight(s, vl) ? '✖' : '✔'} ${s.id} ${verdictNote} [${src}]${c.dropped ? `, dropped ${c.dropped}` : ''}${topicNote}`);
  if (dl.length) console.log(`    LLM:   ${show(dl)}`);
  if (dr.length) console.log(`    rules: ${show(dr)}`);
  if (VERBOSE) console.log(`    ${JSON.stringify({ ...view(c), sender: c.claimedSender, requests: c.requests, urgency: c.urgency })}`);
  if (EXPLAIN) {
    const t1 = Date.now();
    let why = null;
    const e = await explainVerdict(verdictLlm, { llm, channels, onFallback: (r) => (why = r) });
    explained[e.source] += 1;
    if (why) explained.reasons.push(`${s.id}: ${why}`);
    console.log(`    [${e.source}${why ? `: ${why}` : ''}, ${Date.now() - t1} ms] ${e.text}`);
  }
  if (DELAY && s !== samples.at(-1)) await new Promise((res) => setTimeout(res, DELAY));
}

const n = samples.length;
const total = n * SCORED_FIELDS.length;
const ms = score.llm.ms.sort((a, b) => a - b);
const misses = (k) => Object.entries(fieldMiss[k]).filter(([, v]) => v).map(([f, v]) => `${f} ${v}`).join(', ') || 'none';
const scams = samples.filter((s) => s.scam).length;
const genuine = n - scams;
console.log(`\nSamples: ${n} (${scams} scam, ${genuine} genuine; set ${SET})`);
console.log(`Verdict (LLM claims → rules): caught ${score.llm.caught}/${scams} scams (flagged ${score.llm.flagged}/${scams} as scam or suspicious), false alarms on ${score.llm.alarms}/${genuine} genuine messages.`);
console.log(`Verdict (rules alone):        caught ${score.rules.caught}/${scams} scams (flagged ${score.rules.flagged}/${scams} as scam or suspicious), false alarms on ${score.rules.alarms}/${genuine} genuine messages.`);
console.log(`Claims, LLM:   ${score.llm.ok}/${n} samples fully right, ${score.llm.fields}/${total} fields. Misses: ${misses('llm')}.`);
console.log(`               fell back to rules ${score.llm.fallback}×, dropped ${score.llm.dropped} unbacked value(s), median ${ms[Math.floor(ms.length / 2)]} ms, max ${ms.at(-1)} ms`);
console.log(`Claims, rules: ${score.rules.ok}/${n} samples fully right, ${score.rules.fields}/${total} fields. Misses: ${misses('rules')}.`);
if (EXPLAIN) console.log(`Explanations: ${explained.llm} by the LLM, ${explained.template} from the template${explained.reasons.length ? ` (${explained.reasons.join('; ')})` : ''}.`);
