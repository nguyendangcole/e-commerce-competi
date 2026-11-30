#!/usr/bin/env node
/**
 * "Xác minh với chính chủ" on real SMS: the Vietnamese SMS Dataset with Quality Assurance
 * (Trần Nguyễn Thái Tuấn et al., 2026, CC BY 4.0). 2,991 real messages from 05–08/2026, personal data
 * replaced by tokens ([PHONE], [BANK_ACC], [MONEY]…); label 0 = legitimate, 1 = spam or scam.
 *
 *   npm run eval:sms                                rules only, train and test (no LLM, a few seconds)
 *   npm run eval:sms -- --split=train --verbose     print every alarm on a legitimate message
 *   npm run eval:sms -- --split=test --llm=200      also the LLM claims on a fixed stratified test sample
 *                                                   (one message every 4 s: --delay=<ms>; each message is at
 *                                                   least one request, retries and the fallback model count
 *                                                   too; stops after 3 rate-limited messages in a row.
 *                                                   Gemini free tier: 500 requests/day/model)
 *   npm run eval:sms -- --split=test --labels=<f>   finer labels (scam / ad / shady) for label-1 messages
 *   npm run eval:sms -- --no-registry               without the Tín Nhiệm Mạng registry, to compare
 *
 * Protocol (docs/contest/DANH-GIA-DU-LIEU-THAT.md): read and tune on train only. Run test once per
 * rule version and report its first result. Each run writes .data/eval/sms-<split>-<mode>.json.
 *
 * What it measures: a shopper pastes the message into the check card, not logged in, on the demo
 * shop (MODA). "False alarm" = a legitimate message judged scam (hard) or suspicious (soft).
 */
import { readFileSync } from 'node:fs';
import { createLlm, llmConfigFromEnv } from '../lib/llm/client.ts';
import { extractClaims, MAX_MESSAGE_CHARS, ruleClaims } from '../lib/verify/claims.ts';
import { checkClaims } from '../lib/verify/rules.ts';
import { demoCertified, demoChannels, loadSms, pct, rulesVersion, shuffled, SMS, writeResult } from './real-data.mjs';

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const VERBOSE = process.argv.includes('--verbose');
const splits = arg('split') ? [arg('split')] : ['train', 'test'];
const llmN = Number(arg('llm') ?? 0);
const labelsFile = arg('labels');
const channels = demoChannels();
// --no-registry: without the Tín Nhiệm Mạng registry, to compare (the app always has it).
const NO_REGISTRY = process.argv.includes('--no-registry');
const certified = NO_REGISTRY ? undefined : demoCertified();
const version = rulesVersion();

const verdictOf = (claims, text) => {
  const v = checkClaims(claims, { channels, certified, text });
  return { verdict: v.verdict, rules: v.findings.filter((f) => f.level === 'danger' || f.level === 'warning').map((f) => `${f.rule}:${f.level}`) };
};
const isAlarm = (v) => v === 'scam' || v === 'suspicious';

function summarize(results, title, fine) {
  const legit = results.filter((r) => r.label === 0);
  const bad = results.filter((r) => r.label === 1);
  const count = (rs, v) => rs.filter((r) => r.verdict === v).length;
  console.log(`\n${title}`);
  console.log(`  Legitimate (label 0): ${legit.length}. Judged scam ${count(legit, 'scam')} (${pct(count(legit, 'scam'), legit.length)}), suspicious ${count(legit, 'suspicious')} (${pct(count(legit, 'suspicious'), legit.length)}), no alarm ${legit.length - count(legit, 'scam') - count(legit, 'suspicious')}.`);
  console.log(`  Spam or scam (label 1): ${bad.length}. Judged scam ${count(bad, 'scam')} (${pct(count(bad, 'scam'), bad.length)}), suspicious ${count(bad, 'suspicious')}, no alarm ${bad.length - count(bad, 'scam') - count(bad, 'suspicious')}.`);
  const tally = (rs) => {
    const t = {};
    for (const r of rs) for (const x of new Set(r.rules)) t[x] = (t[x] ?? 0) + 1;
    return Object.entries(t).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ') || 'none';
  };
  console.log(`  Rules behind alarms on legitimate messages: ${tally(legit.filter((r) => isAlarm(r.verdict)))}`);
  console.log(`  Rules behind alarms on spam/scam:           ${tally(bad.filter((r) => isAlarm(r.verdict)))}`);
  const out = {
    legit: { n: legit.length, scam: count(legit, 'scam'), suspicious: count(legit, 'suspicious') },
    bad: { n: bad.length, scam: count(bad, 'scam'), suspicious: count(bad, 'suspicious') },
  };
  if (fine) {
    out.fine = {};
    for (const kind of ['scam', 'shady', 'ad', 'unsure']) {
      const rs = bad.filter((r) => fine.get(r.id) === kind);
      if (!rs.length) continue;
      out.fine[kind] = { n: rs.length, scam: count(rs, 'scam'), suspicious: count(rs, 'suspicious') };
      console.log(`    · relabelled "${kind}": ${rs.length}. Judged scam ${count(rs, 'scam')} (${pct(count(rs, 'scam'), rs.length)}), scam or suspicious ${count(rs, 'scam') + count(rs, 'suspicious')} (${pct(count(rs, 'scam') + count(rs, 'suspicious'), rs.length)}).`);
    }
  }
  return out;
}

/**
 * --unmask (sensitivity only, never the headline): the authors replaced numbers with tokens, so the
 * rules about a stranger's phone or account cannot fire. This puts a fake number back by context
 * (after "STK", "số tài khoản" → an account; after "gọi", "liên hệ", "Zalo", "LH" → a phone; [PHONE]
 * → a phone) in every message, legitimate ones too, to show how much of the gap the masking explains.
 */
const UNMASK = process.argv.includes('--unmask');
const unmask = (text) =>
  text
    .replace(/\[PHONE\]/g, '0129 345 678')
    .replace(/\[BANK_ACC\]/g, '0000 1234 5678')
    .replace(/((?:stk|số\s*tài\s*khoản|so\s*tai\s*khoan|tài\s*khoản|tk)\s*:?\s*)\[NUMBER\]/giu, '$10000 1234 5678')
    .replace(/((?:gọi|goi|liên\s*hệ|lien\s*he|zalo|telegram|hotline|sđt|sdt|lh|nhắn|nhan|số)\s*(?:ngay\s*)?:?\s*)\[NUMBER\]/giu, '$10129 345 678');

const fine = labelsFile ? new Map(JSON.parse(readFileSync(labelsFile, 'utf8')).labels.map((l) => [l.id, l.label])) : null;
console.log(`${SMS.name} (${SMS.credit}), commit ${SMS.commit.slice(0, 7)}. Rules version ${version}${NO_REGISTRY ? ', WITHOUT the Tín Nhiệm Mạng registry' : ''}.`);

for (const split of splits) {
  const loaded = await loadSms(split);
  const { sha256 } = loaded;
  const rows = UNMASK ? loaded.rows.map((r) => ({ ...r, text: unmask(r.text) })) : loaded.rows;
  const tooLong = rows.filter((r) => r.text.normalize('NFC').trim().length > MAX_MESSAGE_CHARS);
  const usable = rows.filter((r) => !tooLong.includes(r) && r.text.trim());
  const results = usable.map((r) => ({ id: r.id, label: r.label, ...verdictOf(ruleClaims(r.text, { shopName: 'MODA' }), r.text) }));
  if (tooLong.length) console.log(`\n${split}: ${tooLong.length} message(s) over ${MAX_MESSAGE_CHARS} characters skipped (the card refuses them).`);
  const rulesSummary = summarize(results, `${split}, rules only (${usable.length} messages${UNMASK ? ', numbers put back: sensitivity only' : ''}):`, split === 'test' ? fine : null);
  if (VERBOSE) {
    for (const r of results.filter((x) => x.label === 0 && isAlarm(x.verdict))) {
      console.log(`  ✖ ${r.id} → ${r.verdict} [${r.rules.join(', ')}] ${usable.find((u) => u.id === r.id).text.replace(/\s+/g, ' ').slice(0, 220)}`);
    }
  }
  const record = { dataset: SMS.name, commit: SMS.commit, file_sha256: sha256, split, rulesVersion: version, at: new Date().toISOString(), rules: { summary: rulesSummary, results } };

  if (llmN && split === 'test') {
    const llm = createLlm(llmConfigFromEnv(process.env));
    if (!llm.configured) throw new Error('Set LLM_BASE_URL, LLM_API_KEY and LLM_MODEL first (npm run check:llm).');
    // Stratified: the same share of label 0 and 1 as the split, the same messages on every run.
    const pick = (label) => shuffled(usable.filter((r) => r.label === label)).slice(0, Math.round((llmN * usable.filter((r) => r.label === label).length) / usable.length));
    const sample = [...pick(0), ...pick(1)];
    // The free tier allows 500 requests a day per model, and every retry counts (30/11: a 200-message run
    // with retries used up the day's quota for both models). Pace the calls, and stop at the first sign
    // of the quota running out instead of burning the rest of it.
    const delay = Number(arg('delay') ?? 4000);
    const llmResults = [];
    let fellBack = 0;
    let limitedInARow = 0;
    let stopped = null;
    for (const [i, r] of sample.entries()) {
      let failed = null;
      const c = await extractClaims(r.text, { llm, shopName: 'MODA', onFallback: (e) => (failed = e) });
      if (failed) fellBack += 1;
      limitedInARow = failed?.kind === 'rate_limited' ? limitedInARow + 1 : 0;
      const v = verdictOf(c, r.text);
      const rv = results.find((x) => x.id === r.id);
      // The claims are kept so a later change to rules.ts can be rechecked without calling the LLM again.
      llmResults.push({ id: r.id, label: r.label, ...v, source: c.source, model: c.model, fallback: failed?.kind ?? null, rulesVerdict: rv.verdict, claims: c });
      if (VERBOSE || (i + 1) % 25 === 0) console.log(`  LLM ${i + 1}/${sample.length}${failed ? ` (fell back: ${failed.kind})` : ''}`);
      if (limitedInARow >= 3) {
        stopped = `stopped after ${i + 1} messages: 3 rate-limited calls in a row (quota running out?)`;
        console.log(`  ✖ ${stopped}`);
        break;
      }
      if (delay) await new Promise((res) => setTimeout(res, delay));
    }
    // Only the messages the LLM actually read measure the LLM; a fallback is the rules again.
    const read = llmResults.filter((r) => r.source === 'llm');
    const readIds = new Set(read.map((r) => r.id));
    const llmSummary = summarize(read, `${split}, LLM claims → rules (${read.length} read by the LLM of a stratified sample of ${sample.length}; ${fellBack} fell back to rules)${stopped ? ' — INCOMPLETE' : ''}:`, fine);
    summarize(results.filter((r) => readIds.has(r.id)), `${split}, rules only on the same ${read.length} messages, for comparison:`, fine);
    record.llm = { model: read.find((r) => r.model)?.model ?? null, sample: sample.length, read: read.length, fellBack, stopped, summary: llmSummary, results: llmResults };
  }
  const file = writeResult(`sms-${split}-${llmN && split === 'test' ? `llm${llmN}` : 'rules'}${UNMASK ? '-unmasked' : ''}${NO_REGISTRY ? '-noregistry' : ''}.json`, record);
  console.log(`  → ${file}`);
}
