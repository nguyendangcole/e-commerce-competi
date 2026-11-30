#!/usr/bin/env node
/**
 * Merges the human review of the AI's finer labels (scam / shady / ad / unsure) for the label-1 SMS of
 * the test split. People review a random sample on the "Rà nhãn tin lừa đảo" artifact page; its database
 * holds `reviews/<reviewer id>` = { labels: { "test-12": { label, at } } } and `final/<message id>` =
 * { label } (an admin's decision). Export it first (Claude: ArtifactData list with out_dir, collections
 * "reviews" and "final"), then:
 *
 *   node scripts/merge-human-labels.mjs --from=<out_dir> [--ai=.data/eval/sms-test-labels-independent.json]
 *
 * Per message, the human label is the admin's final one, else the reviewers' when they all agree; a
 * message they disagree on with no final label counts as undecided. Prints how often the AI matched
 * (Wilson 95% interval) and writes .data/eval/sms-test-labels-reviewed.json: the human label where there
 * is one, the AI's elsewhere, each marked with its source. Then rerun the evaluation on it:
 *
 *   npm run eval:sms -- --split=test --labels=.data/eval/sms-test-labels-reviewed.json
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pct, writeResult } from './real-data.mjs';

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const from = arg('from');
const aiFile = arg('ai') ?? '.data/eval/sms-test-labels-independent.json';
if (!from) {
  console.log('✖ --from=<directory exported from the artifact database> is required.');
  process.exit(1);
}

/** Every exported document of a collection, as its body. */
function documents(collection) {
  const dir = join(from, collection);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      const raw = JSON.parse(readFileSync(join(dir, f), 'utf8'));
      return { id: raw.id ?? f.replace(/\.json$/, ''), body: raw.data ?? raw };
    });
}

const wilson = (k, n) => {
  if (!n) return null;
  const z = 1.96;
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d;
  const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return { p, lo: Math.max(0, c - h), hi: Math.min(1, c + h) };
};
const range = (w) => (w ? `${pct(w.p * 100, 100)} (95%: ${pct(w.lo * 100, 100)}–${pct(w.hi * 100, 100)})` : '–');

const ai = JSON.parse(readFileSync(aiFile, 'utf8'));
const reviews = documents('reviews');
const finals = new Map(documents('final').map((d) => [d.id, d.body.label]));
const byItem = new Map();
for (const r of reviews) for (const [id, v] of Object.entries(r.body.labels ?? {})) (byItem.get(id) ?? byItem.set(id, []).get(id)).push(v.label);

const out = [];
let decided = 0, agree = 0, undecided = 0, aiScam = 0, aiScamOk = 0, pairs = 0, pairsOk = 0;
for (const l of ai.labels) {
  const people = byItem.get(l.id) ?? [];
  if (people.length >= 2) (pairs += 1), people.every((x) => x === people[0]) && (pairsOk += 1);
  const human = finals.get(l.id) ?? (people.length && people.every((x) => x === people[0]) ? people[0] : null);
  if (people.length && !human) undecided += 1;
  if (human) {
    decided += 1;
    if (human === l.label) agree += 1;
    if (l.label === 'scam') (aiScam += 1), human === 'scam' && (aiScamOk += 1);
    out.push({ id: l.id, label: human, why: l.why, ai: l.label, source: finals.has(l.id) ? 'admin' : 'reviewers' });
  } else out.push({ id: l.id, label: l.label, why: l.why, source: 'ai' });
}

console.log(`${reviews.length} reviewer(s); ${byItem.size} message(s) reviewed; ${finals.size} admin decision(s); ${undecided} undecided (reviewers disagree, no admin decision).`);
console.log(`AI label matches the human one: ${agree}/${decided} → ${range(wilson(agree, decided))}`);
console.log(`AI "scam" confirmed by people:  ${aiScamOk}/${aiScam} → ${range(wilson(aiScamOk, aiScam))}`);
console.log(`Two reviewers on one message agree: ${pairsOk}/${pairs}`);
const file = writeResult('sms-test-labels-reviewed.json', {
  about: `Finer labels for the label-1 test SMS: the human review where there is one (admin decision, else reviewers in agreement), the independent AI annotator's elsewhere. Merged ${new Date().toISOString()} from ${from}.`,
  labels: out,
});
console.log(`→ ${file}`);
