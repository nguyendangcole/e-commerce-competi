#!/usr/bin/env node
/**
 * Records one take of the demo story (docs/contest/PLAN.md §2.1) against the real
 * product at BASE_URL, in headless Chrome, driven by the voice-over timing
 * (work/narration.json from tts.mjs). Output: work/take-<time>/ (frames +
 * timeline.json + quality.json), and work/take-latest pointing at it.
 *
 *   node record.mjs                     the whole story (about 25 LLM calls)
 *   node record.mjs --until=verify      stop after a scene (title, verify, montage,
 *                                       handoff, decoy, evidence, loop, end)
 *   BASE_URL=https://… node record.mjs  against the deployed site
 *
 * Needs a fresh instance (README §1): the staff console should start empty and the
 * story's order #1003 must belong to mai.demo@example.com (npm run seed:demo).
 */
import fs from 'node:fs';
import path from 'node:path';
import config from './config.mjs';
import { Director } from './lib/director.mjs';
import { demoPassword, ensureDir, staffLogin, WORK } from './lib/env.mjs';
import { endCard, titleCard } from './lib/cards.mjs';

const args = process.argv.slice(2);
const UNTIL = args.find((a) => a.startsWith('--until='))?.slice(8) || 'end';
const HEADED = args.includes('--headed');
const BASE = config.baseUrl.replace(/\/$/, '');
const SCENES = ['title', 'verify', 'montage', 'handoff', 'decoy', 'evidence', 'loop', 'end'];
if (!SCENES.includes(UNTIL)) throw new Error(`--until must be one of ${SCENES.join(', ')}`);
const want = (scene) => SCENES.indexOf(scene) <= SCENES.indexOf(UNTIL);
// Seconds between LLM-heavy steps (cut from the video): the Gemini free tier limits calls per minute.
const COOLDOWN = Number(process.env.COOLDOWN ?? 4);

const narrationFile = path.join(WORK, 'narration.json');
if (!fs.existsSync(narrationFile)) throw new Error('Run node tts.mjs first (work/narration.json is missing).');
const clips = JSON.parse(fs.readFileSync(narrationFile, 'utf8'));
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const takeDir = ensureDir(path.join(WORK, `take-${stamp}`));
const dir = new Director({ dir: takeDir, clips, tempo: config.voice.tempo });
const quality = { baseUrl: BASE, scenes: [], verdicts: [], brief: null, decoy: null, problems: [] };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const digits = (s) => String(s ?? '').replace(/\D/g, '');
const problem = (msg) => {
  quality.problems.push(msg);
  console.log(`  ! ${msg}`);
};

// ------------------------------------------------------------------ helpers

/** Verdict blocks the shopper's chat received (from /api/assistant and /api/verify answers). */
function watchVerdicts(page, who) {
  page.on('response', async (res) => {
    const url = res.url();
    if (!/\/api\/(assistant|verify)(\?|$)/.test(url) || res.request().method() !== 'POST') return;
    let text = '';
    try {
      text = await res.text();
    } catch {
      return;
    }
    const docs = [];
    try {
      docs.push(JSON.parse(text));
    } catch {
      for (const line of text.split('\n')) if (line.startsWith('data:')) try { docs.push(JSON.parse(line.slice(5))); } catch {}
    }
    const found = [];
    const visit = (v) => {
      if (!v || typeof v !== 'object') return;
      if (typeof v.verdict === 'string' && Array.isArray(v.findings)) found.push(v);
      for (const x of Object.values(v)) visit(x);
    };
    docs.forEach(visit);
    for (const v of found) {
      const entry = { who, verdict: v.verdict, rules: v.findings.map((f) => f.rule), claims: v.source ?? v.claims?.source ?? null, explanation: v.explanation?.source ?? null };
      quality.verdicts.push(entry);
      dir.mark('verdict', entry);
    }
  });
}

const chat = (page) => page.locator('.assistant-page__chat');
const verdicts = (page) => chat(page).locator('.assistant-verdict');

async function waitNewVerdict(page, before, label) {
  await dir.wait(label, () => page.waitForFunction((n) => document.querySelectorAll('.assistant-page__chat .assistant-verdict').length > n, before, { timeout: 60_000 }));
  await sleep(400);
  return verdicts(page).nth(before);
}

/** Scrolls the chat log so an element's top sits near the top of the log. */
async function scrollLogTo(page, locator, offset = 12) {
  await locator.evaluate((node, off) => {
    const log = node.closest('[data-assistant-log]');
    if (!log) return node.scrollIntoView({ block: 'start', behavior: 'smooth' });
    const top = node.getBoundingClientRect().top - log.getBoundingClientRect().top + log.scrollTop - off;
    log.scrollTo({ top, behavior: 'smooth' });
  }, offset);
  await sleep(700);
}

async function signInShopper(ctx) {
  const res = await ctx.request.post(`${BASE}/account/login`, {
    form: { form_type: 'customer_login', 'customer[email]': 'mai.demo@example.com', 'customer[password]': demoPassword() },
    maxRedirects: 0,
  });
  const location = res.headers().location || '';
  if (res.status() < 300 || res.status() >= 400 || location.includes('error')) throw new Error(`shopper sign-in failed (${res.status()} ${location}): run npm run seed:demo on ${BASE}`);
}

async function signInStaff(ctx) {
  const { name, password } = staffLogin();
  const res = await ctx.request.post(`${BASE}/api/staff/login`, { data: { name, password } });
  if (!res.ok()) throw new Error(`staff sign-in failed (${res.status()}): check STAFF_USERS in infra/deploy/.env`);
  return name;
}

async function staffApi(page, url) {
  return page.evaluate((u) => fetch(u, { headers: { Accept: 'application/json' } }).then((r) => r.json()), url);
}

// ------------------------------------------------------------------ setup

console.log(`Recording against ${BASE} → ${path.relative(process.cwd(), takeDir)}`);
await dir.launch({ headless: !HEADED });
// Shoppers at 1200 px (1.6 scale): /assistant shows two columns there, so the chat is wide and
// legible. Staff (and the scammer channel it opens) at 1280 px (1.5): the console's side panel
// only shows from 1200 px. Every frame is 1920 px wide either way.
const SHOPPER_VIEW = { viewport: { width: 1200, height: 585 }, scale: 1.6 };
const cards = await dir.context('cards');
const shopA = await dir.context('shopper', SHOPPER_VIEW);
const shopB = await dir.context('shopper2', SHOPPER_VIEW);
const staffCtx = await dir.context('staff');
const card = await dir.newPage('card', cards);
const A = await dir.newPage('shopper', shopA);
const B = await dir.newPage('shopper2', shopB);
const S = await dir.newPage('staff', staffCtx);
watchVerdicts(A, 'shopper');
watchVerdicts(B, 'shopper2');
for (const [name, p] of Object.entries({ shopper: A, shopper2: B, staff: S })) {
  p.on('pageerror', (e) => problem(`${name}: page error ${String(e.message).slice(0, 160)}`));
}

const samples = await shopA.request
  .get(`${BASE}/demo/tin-nhan-mau.json`)
  .then((r) => (r.ok() ? r.json() : { messages: [] }))
  .then((d) => new Map((d.messages || []).map((m) => [m.id, m])))
  .catch(() => new Map());
const sampleText = (id, fallback) => {
  const m = samples.get(id);
  if (!m && !fallback) problem(`sample "${id}" is not in /demo/tin-nhan-mau.json`);
  return m?.text ?? fallback;
};

let staffName = 'lan';
try {
  await card.setContent(titleCard(), { waitUntil: 'networkidle' });
  await signInShopper(shopA);
  await signInShopper(shopB);
  staffName = await signInStaff(staffCtx);
  await Promise.all([A.goto(`${BASE}/assistant`), B.goto(`${BASE}/assistant`), S.goto(`${BASE}/staff`)]);
  await Promise.all([
    chat(A).locator('[data-assistant-input]').waitFor({ state: 'visible' }),
    chat(B).locator('[data-assistant-input]').waitFor({ state: 'visible' }),
    S.locator('[data-sd-group="waiting"]').waitFor({ state: 'visible' }),
  ]);
  const stale = await staffApi(S, '/api/staff/conversations').catch(() => null);
  const n = (stale?.conversations || []).length;
  if (n) problem(`the staff console already lists ${n} conversation(s): use a fresh instance (README §1) for a clean take`);
  await sleep(1500); // fonts, first polls
} catch (err) {
  await dir.close();
  throw err;
}

// ------------------------------------------------------------------ scenes

let shopConv = null; // Mai's conversation id (story)
let decoyId = null;
let scam = null; // the scammer channel page

async function scene(name, fn) {
  if (!want(name)) return false;
  const t0 = dir.now();
  dir.mark('scene', { scene: name });
  console.log(`▶ ${name}`);
  await fn();
  quality.scenes.push({ name, seconds: +(dir.now() - t0).toFixed(1) });
  return true;
}

try {
  await scene('title', async () => {
    // The card shows once its fonts are in (body.play starts the entrance); build.mjs renders it again from config.
    await card.setContent(titleCard(), { waitUntil: 'networkidle' });
    await card.evaluate(() => document.fonts.ready);
    await dir.camera('card');
    await card.evaluate(() => document.body.classList.add('play'));
    await dir.say('title', null, { pad: 0.6 });
  });

  await scene('verify', async () => {
    await dir.camera('shopper');
    dir.label('scene', config.scenes.verify);
    const input = chat(A).locator('[data-assistant-input]');
    const story = sampleText(config.story.sampleId, config.story.text);
    await dir.say('receive', async () => {
      await dir.glide('shopper', 640, 470);
      await sleep(900);
      await dir.paste('shopper', input, story);
    }, { pad: 0.2 });
    const before = await verdicts(A).count();
    let verdict;
    await dir.say('paste', async () => {
      await input.press('Enter');
      verdict = await waitNewVerdict(A, before, 'verify');
      await scrollLogTo(A, verdict);
    }, { pad: 0.1 });
    await dir.say('verdict', async () => {
      await sleep(1600);
      await dir.wheel('shopper', verdict.locator('.assistant-verdict__findings'), 260, { steps: 14, ms: 1400 });
      await sleep(1800);
      await dir.wheel('shopper', null, 230, { steps: 12, ms: 1200 });
    }, { pad: 0.3 });
    if (!(await verdict.locator('.assistant-verdict__explain').count())) problem('story verdict: no LLM explanation (template)');
    dir.mark('conversation', { shopConv });
  });

  await scene('montage', async () => {
    await dir.camera('shopper2');
    await dir.say('montage', async () => {
      for (const [i, id] of config.montage.entries()) {
        const text = sampleText(id);
        if (!text) continue;
        if (i > 0) await dir.cooldown(COOLDOWN); // 2 LLM calls per check: spread them out
        const opener = i === 0 ? B.locator('.assistant-page__side [data-assistant-tool="verify"]') : verdicts(B).last().locator('.assistant-verdict__actions [data-assistant-tool="verify"]');
        await dir.click('shopper2', opener, { after: 250 });
        const box = chat(B).locator('form.assistant-tool__form textarea[name="message"]').last();
        await box.waitFor({ state: 'visible' });
        await dir.paste('shopper2', box, text);
        await sleep(250);
        const before = await verdicts(B).count();
        await dir.click('shopper2', chat(B).locator('form.assistant-tool__form [type="submit"]').last(), { after: 100 });
        const v = await waitNewVerdict(B, before, `montage ${id}`);
        await scrollLogTo(B, v);
        await sleep(i === config.montage.length - 1 ? 1900 : 1300);
      }
    }, { pad: 0.2 });
  });

  await scene('handoff', async () => {
    await dir.camera('shopper');
    dir.label('scene', config.scenes.handoff);
    await dir.say('askHuman', async () => {
      const talk = verdicts(A).first().locator('.assistant-verdict__actions .assistant-link--strong');
      await dir.click('shopper', talk, { after: 600, label: 'ask-human' });
    }, { pad: 0.5 });

    await dir.camera('staff');
    await dir.glide('staff', 300, 260);
    await dir.say('brief', async () => {
      const item = S.locator('[data-sd-group="waiting"] .sd-item').first();
      await dir.wait('staff list', () => item.waitFor({ state: 'visible', timeout: 30_000 }));
      shopConv = (await item.getAttribute('data-id')) || shopConv;
      await dir.click('staff', item, { after: 600, label: 'open-chat' });
      await dir.wait('brief', () => S.waitForFunction(() => {
        const need = document.querySelector('[data-sd-brief-need]');
        return need && need.textContent.trim().length > 0 && !document.querySelector('[data-sd-brief]').hidden;
      }, null, { timeout: 30_000 }));
      await sleep(600);
      const brief = S.locator('[data-sd-brief]');
      if (!(await brief.isVisible())) {
        const toggle = S.locator('[data-sd-ctx-toggle]');
        if (await toggle.isVisible()) await dir.click('staff', toggle, { after: 500 });
      }
      await dir.point('staff', S.locator('[data-sd-brief-need]'));
      await sleep(1500);
      await dir.point('staff', S.locator('[data-sd-brief-next]'));
    }, { pad: 0.2 });
    const conv = await staffApi(S, `/api/staff/conversations/${encodeURIComponent(shopConv)}`).catch(() => null);
    quality.brief = conv?.conversation?.meta?.brief?.source ?? null;
    if (quality.brief !== 'llm') problem(`briefing card from ${quality.brief ?? 'nothing'} (not the LLM)`);

    await dir.say('takeOver', async () => {
      await dir.click('staff', S.locator('[data-sd-take]'), { after: 700, label: 'take-over' });
      const input = S.locator('[data-sd-input]');
      await S.waitForFunction(() => !document.querySelector('[data-sd-input]').disabled, null, { timeout: 15_000 });
      await dir.type('staff', input, config.staffReply, { delay: 22 });
      await sleep(300);
      await input.press('Enter');
      await S.locator('[data-sd-log] .sd-msg--staff').last().waitFor({ state: 'visible', timeout: 15_000 });
    }, { pad: 0.3 });

    // The shopper sees the staff member's answer; what she writes next goes to staff only.
    await dir.camera('shopper');
    await dir.wait('staff message on the shopper side', () => chat(A).locator('.assistant-msg--staff').last().waitFor({ state: 'visible', timeout: 20_000 }));
    await sleep(1200);
    const aiBefore = await chat(A).locator('.assistant-msg--bot:not(.assistant-msg--staff):not(.assistant-msg--typing)').count();
    const input = chat(A).locator('[data-assistant-input]');
    await dir.type('shopper', input, config.shopperAfter, { delay: 40 });
    await input.press('Enter');
    await sleep(2600);
    const aiAfter = await chat(A).locator('.assistant-msg--bot:not(.assistant-msg--staff):not(.assistant-msg--typing)').count();
    dir.mark('silence', { aiBefore, aiAfter });
    if (aiAfter > aiBefore) problem(`the AI answered after the hand-over (${aiAfter - aiBefore} message(s))`);
  });

  await scene('decoy', async () => {
    await dir.camera('staff');
    dir.label('scene', config.scenes.decoy);
    await S.locator('[data-sd-log] .sd-msg').last().waitFor({ state: 'visible' }).catch(() => {});
    await sleep(800);
    await dir.say('decoyStart', async () => {
      const decoyBtn = S.locator('[data-sd-decoy]');
      await dir.click('staff', decoyBtn, { after: 300, label: 'hand-to-decoy' });
      await dir.wait('hand to decoy', () => S.locator('[data-sd-decoy-card] a[href^="/mo-phong#"]').waitFor({ state: 'visible', timeout: 45_000 }));
      await sleep(900);
      const link = S.locator('[data-sd-decoy-card] a[href^="/mo-phong#"]');
      decoyId = decodeURIComponent((await link.getAttribute('href')).split('#')[1]);
      dir.mark('decoy', { decoyId });
      const popupP = S.waitForEvent('popup', { timeout: 15_000 });
      await dir.click('staff', link, { after: 100 });
      scam = await popupP;
      await dir.attach('scam', scam);
      await scam.locator('[data-mp-log]').waitFor({ state: 'visible' });
      await scam.waitForFunction(() => document.querySelectorAll('[data-mp-log] .sd-msg--decoy').length > 0, null, { timeout: 20_000 }).catch(() => {});
      await dir.camera('scam');
      dir.label('note', config.roleNote);
      await dir.glide('scam', 420, 560);
    }, { pad: 0.2 });

    const input = scam.locator('[data-mp-input]');
    const herCount = () => scam.locator('[data-mp-log] .sd-msg--decoy:not(.mp-typing)').count();
    const turn = async (text, i) => {
      if (i > 0) await dir.cooldown(COOLDOWN); // 2 LLM calls per scammer message
      const before = await herCount();
      await dir.type('scam', input, text, { delay: 21 });
      await sleep(250);
      await input.press('Enter');
      // Her messages arrive one by one ("đang gõ…" in between); done when the composer is free again.
      await dir.wait('cô Tư replies', async () => {
        await scam.waitForFunction((n) => document.querySelectorAll('[data-mp-log] .sd-msg--decoy:not(.mp-typing)').length > n, before, { timeout: 45_000 });
        await scam.waitForFunction(() => !document.querySelector('[data-mp-log] .mp-typing') && !document.querySelector('[data-mp-log] .is-pending') && !document.querySelector('[data-mp-input]').readOnly, null, { timeout: 30_000 });
      });
      await sleep(1000);
    };
    await dir.say('decoyChat', async () => {
      await turn(config.scammer[0], 0);
    }, { pad: 0 });
    for (const [i, line] of config.scammer.slice(1).entries()) await turn(line, i + 1);
    await sleep(800);
    const d = await staffApi(S, `/api/staff/conversations/${encodeURIComponent(decoyId)}`).catch(() => null);
    const hers = (d?.messages || []).filter((m) => m.role === 'decoy');
    quality.decoy = { replies: hers.length, fallback: hers.filter((m) => m.meta?.source === 'fallback').length, blocked: hers.filter((m) => m.meta?.problem).length };
    if (quality.decoy.fallback) problem(`cô Tư: ${quality.decoy.fallback}/${hers.length} message(s) were fallback lines (LLM busy or blocked)`);
    dir.label('note', null);
  });

  await scene('evidence', async () => {
    await dir.camera('staff');
    const wantDigits = digits(config.scamAccount);
    const item = S.locator('[data-sd-evidence-list] .sd-ev').filter({ has: S.locator('.sd-ev__value') });
    await dir.say('evidence', async () => {
      const panel = S.locator('[data-sd-evidence]');
      if (!(await panel.isVisible())) {
        const toggle = S.locator('[data-sd-ctx-toggle]');
        if (await toggle.isVisible()) await dir.click('staff', toggle, { after: 500 });
      }
      await dir.wait('evidence', async () => {
        await S.waitForFunction((w) => [...document.querySelectorAll('[data-sd-evidence-list] .sd-ev__value')].some((n) => n.textContent.replace(/\D/g, '') === w), wantDigits, { timeout: 40_000 });
        // The list is drawn again on every poll and grows while late evidence comes in: let it settle.
        let last = -1;
        for (let i = 0; i < 12; i++) {
          const n = await S.locator('[data-sd-evidence-list] .sd-ev').count();
          if (n === last) break;
          last = n;
          await sleep(1200);
        }
      });
      const row = () => item.filter({ has: S.locator('.sd-ev__value', { hasText: new RegExp(`^\\D*${wantDigits.split('').join('\\D?')}\\D*$`) }) }).first();
      await row().scrollIntoViewIfNeeded();
      await dir.point('staff', row().locator('.sd-ev__value'));
      await sleep(1600);
      const approved = () => S.waitForFunction((w) => [...document.querySelectorAll('[data-sd-evidence-list] .sd-ev.is-approved .sd-ev__value')].some((n) => n.textContent.replace(/\D/g, '') === w), wantDigits, { timeout: 5000 }).then(() => true, () => false);
      let ok = false;
      for (let i = 0; i < 3 && !ok; i++) {
        const btn = row().locator('.sd-ev__side .sd-btn--danger');
        if (!(await btn.count())) break;
        await dir.click('staff', btn, { after: 400, label: 'approve' });
        ok = await approved();
      }
      if (!ok) problem('evidence: the approval did not show');
      await sleep(600);
    }, { pad: 0.4 });
  });

  await scene('loop', async () => {
    await dir.cooldown(COOLDOWN);
    await dir.camera('shopper2');
    dir.label('scene', config.scenes.loop);
    await dir.say('loop', async () => {
      await dir.click('shopper2', verdicts(B).last().locator('.assistant-verdict__actions [data-assistant-tool="verify"]'), { after: 500 });
      const box = chat(B).locator('form.assistant-tool__form textarea[name="message"]').last();
      await box.waitFor({ state: 'visible' });
      await dir.paste('shopper2', box, config.loopMessage);
      await sleep(400);
      const before = await verdicts(B).count();
      await dir.click('shopper2', chat(B).locator('form.assistant-tool__form [type="submit"]').last(), { after: 100 });
      const v = await waitNewVerdict(B, before, 'loop verify');
      await scrollLogTo(B, v);
      await sleep(2600);
      // What a wallet or bank app gets before a transfer: GET /api/check-account, in Chrome's
      // JSON viewer with "Pretty-print" on (its checkbox sits in a closed shadow root: clicked by position).
      const api = await dir.newPage('api', shopB);
      await api.goto(`${BASE}/api/check-account?account=${encodeURIComponent(config.scamAccount)}`);
      await api.mouse.move(400, 300);
      await api.mouse.click(105, 10);
      await api.mouse.move(520, 120, { steps: 4 });
      await sleep(800); // the click ripple (lib/cursor.js, 0.55 s) is gone before the still
      await dir.camera('api', { still: true });
      await sleep(3600);
    }, { pad: 0.4 });
    const last = quality.verdicts.filter((v) => v.who === 'shopper2').at(-1);
    if (!last?.rules?.includes('reported_account')) problem('loop: the last check did not report the account (reported_account missing)');
  });

  await scene('end', async () => {
    await card.setContent(endCard(config), { waitUntil: 'networkidle' });
    await card.evaluate(() => document.fonts.ready);
    await dir.camera('card');
    dir.label('scene', null);
    await card.evaluate(() => document.body.classList.add('play'));
    await sleep(500);
    await dir.say('end', null, { pad: 0.2 });
    await dir.hold(3.2);
  });
} catch (err) {
  problem(`take stopped: ${err.message.split('\n')[0]}`);
  await A.screenshot({ path: path.join(takeDir, 'error-shopper.png') }).catch(() => {});
  await S.screenshot({ path: path.join(takeDir, 'error-staff.png') }).catch(() => {});
  if (scam) await scam.screenshot({ path: path.join(takeDir, 'error-scam.png') }).catch(() => {});
  process.exitCode = 1;
} finally {
  dir.mark('end');
  const odd = dir.oddFrames();
  if (Object.keys(odd).length) quality.oddFrames = odd;
  const timeline = dir.save({ until: UNTIL, shopConv, decoyId, staff: staffName });
  fs.writeFileSync(path.join(takeDir, 'quality.json'), JSON.stringify(quality, null, 2));
  await dir.close();
  const latest = path.join(WORK, 'take-latest');
  fs.rmSync(latest, { force: true });
  // A junction on Windows (no admin rights needed; it wants an absolute target). The type is ignored elsewhere.
  fs.symlinkSync(process.platform === 'win32' ? takeDir : path.basename(takeDir), latest, 'junction');
  const frames = Object.values(dir.frames).reduce((n, f) => n + f.length, 0);
  console.log(`\n${frames} frames, ${dir.now().toFixed(1)} s recorded → ${path.relative(process.cwd(), timeline)}`);
  console.log(quality.problems.length ? `Problems:\n  - ${quality.problems.join('\n  - ')}` : 'No problems noticed.');
}
