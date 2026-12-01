/**
 * Records a take: several pages (shopper, staff, scammer channel, title cards)
 * in headless Chrome, but only the page "on camera" is captured, with CDP
 * Page.startScreencast (sharp JPEG frames at the device pixel size; Playwright's
 * recordVideo is blurry). Everything is logged on one source timeline (seconds
 * since the take started) in timeline.json:
 *   camera   which page is on screen from t
 *   line     a voice-over line starts at t (its clip lasts `dur`)
 *   wait     t0..t1 spent waiting for the product (LLM): build.mjs may fast-forward
 *            the part no voice-over plays over
 *   label    a scene label or a note shown from t (text null clears it)
 *   mark     anything worth knowing later (ids, fallbacks, checks)
 * build.mjs turns frames + timeline + clips into the video.
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { CHROME, ensureDir } from './env.mjs';
import { jpegSize } from './media.mjs';

const CURSOR = fs.readFileSync(new URL('./cursor.js', import.meta.url), 'utf8');
const ARGS = ['--hide-scrollbars', '--force-color-profile=srgb', '--font-render-hinting=none', '--disable-features=Translate', '--lang=vi-VN'];

/**
 * Chrome whose pages are exactly viewport.width × viewport.height CSS px at `scale`. Headless
 * windows keep some px for browser UI (87 on this Mac), so the window is made that much taller,
 * measured on a first page and corrected once. On Windows the window frame also takes some
 * width (18 px), corrected the same way; on the Mac that correction stays 0.
 */
export async function launchScaled(viewport, scale, headless = true) {
  let extra = 87;
  let extraW = 0;
  for (let attempt = 0; attempt < 3; attempt++) {
    const browser = await chromium.launch({
      executablePath: CHROME,
      headless,
      args: [...ARGS, `--force-device-scale-factor=${scale}`, `--window-size=${viewport.width + extraW},${viewport.height + extra}`],
    });
    const ctx = await browser.newContext({ viewport: null });
    const page = await ctx.newPage();
    const [w, h, dpr] = await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]);
    await ctx.close();
    if (w === viewport.width && h === viewport.height && Math.abs(dpr - scale) < 0.01) return browser;
    await browser.close();
    extra += viewport.height - h;
    extraW += viewport.width - w;
  }
  throw new Error(`could not size the Chrome window to ${viewport.width}×${viewport.height}`);
}
// 1920×936 frames: the video is 1920×1080 with a 144 px caption band under the page (build.mjs).
export const VIEWPORT = { width: 1280, height: 624 };
export const SCALE = 1.5;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Director {
  constructor({ dir, clips = {}, tempo = 1, quality = 88 }) {
    this.dir = ensureDir(dir);
    this.framesDir = ensureDir(path.join(dir, 'frames'));
    this.clips = clips;
    this.tempo = tempo;
    this.quality = quality;
    this.events = [];
    this.frames = {}; // page name → [{ t, file }]
    this.pages = {}; // name → { page, cdp, recording }
    this.current = null;
    this.startMs = null;
    this.mouse = {}; // page name → { x, y }
  }

  now() {
    return (Date.now() - this.startMs) / 1000;
  }

  log(type, data = {}) {
    const e = { type, t: +this.now().toFixed(3), ...data };
    this.events.push(e);
    return e;
  }

  async launch({ headless = true } = {}) {
    this.headless = headless;
    this.browsers = {};
    this.startMs = Date.now();
    return this;
  }

  /**
   * One Chrome per device scale, with a real scale (--force-device-scale-factor) and no
   * viewport emulation: CDP screencast frames then come at device pixels (1920 wide).
   * With Playwright's deviceScaleFactor emulation they come at CSS pixels (blurry once
   * scaled up) and now and then at the window's own size.
   */
  async browserFor(viewport, scale) {
    const key = `${viewport.width}x${viewport.height}@${scale}`;
    if (this.browsers[key]) return this.browsers[key];
    this.browsers[key] = launchScaled(viewport, scale, this.headless);
    return this.browsers[key];
  }

  /** A browser context showing `viewport` CSS px at `scale` (default 1280×624 at 1.5). */
  async context(name, { viewport = VIEWPORT, scale = SCALE, ...opts } = {}) {
    const browser = await this.browserFor(viewport, scale);
    const ctx = await browser.newContext({
      viewport: null,
      locale: 'vi-VN',
      timezoneId: 'Asia/Ho_Chi_Minh',
      colorScheme: 'light',
      reducedMotion: 'no-preference',
      ignoreHTTPSErrors: true,
      ...opts,
    });
    await ctx.addInitScript(CURSOR);
    // Chrome on Windows draws red spell-check squiggles under the words the director types
    // ("link", "Bank", names). They are browser chrome, not the product: off for the recording.
    await ctx.addInitScript(() => {
      document.addEventListener('focusin', (e) => { if (e.target instanceof HTMLElement) e.target.spellcheck = false; }, true);
    });
    ctx.__name = name;
    ctx.__scale = scale;
    ctx.__viewport = viewport;
    return ctx;
  }

  /** Registers a page under a name, so camera(name) can capture it. */
  async attach(name, page) {
    const cdp = await page.context().newCDPSession(page);
    const entry = { name, page, cdp, recording: false };
    this.pages[name] = entry;
    this.frames[name] = this.frames[name] || [];
    ensureDir(path.join(this.framesDir, name));
    let seq = this.frames[name].length;
    cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
      cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
      if (!entry.recording) return;
      // Now and then Chrome sends a frame at 1× and the window's own size (seen: 1280×537,
      // e.g. while the browser closes): not the page as emulated. Keep only full-size frames.
      const jpeg = Buffer.from(data, 'base64');
      const size = jpegSize(jpeg);
      const vp = page.context().__viewport || VIEWPORT;
      const scale = page.context().__scale || SCALE;
      if (size && (size.w !== Math.round(vp.width * scale) || size.h !== Math.round(vp.height * scale))) {
        entry.odd = (entry.odd || 0) + 1;
        return;
      }
      const ts = metadata?.timestamp ? metadata.timestamp * 1000 : Date.now();
      const t = (ts - this.startMs) / 1000;
      const file = path.join(this.framesDir, name, `${String(seq++).padStart(6, '0')}.jpg`);
      fs.writeFileSync(file, jpeg);
      this.frames[name].push({ t: +t.toFixed(4), file: path.relative(this.dir, file).split(path.sep).join("/") }); // "/" on Windows too: the take must open on the Mac
    });
    page.on('dialog', (d) => {
      // window.confirm (e.g. "Duyệt"): headless draws no dialog; accept and log what it said.
      this.log('mark', { name: 'dialog', page: name, text: d.message() });
      d.accept().catch(() => {});
    });
    return page;
  }

  async newPage(name, ctx) {
    const page = await ctx.newPage();
    await this.attach(name, page);
    return page;
  }

  /**
   * Puts a page on screen: its frames are captured from now on. `still`: a static page
   * captured by screenshots instead (Chrome's JSON viewer screencasts at 1× whatever the
   * device scale); call snap() after it changes.
   */
  async camera(name, { still = false } = {}) {
    const next = this.pages[name];
    if (!next) throw new Error(`no page ${name}`);
    if (this.current === name) return;
    const prev = this.current && this.pages[this.current];
    if (prev) {
      prev.recording = false;
      await prev.cdp.send('Page.stopScreencast').catch(() => {});
    }
    await next.page.bringToFront().catch(() => {});
    this.log('camera', { page: name, still });
    this.current = name;
    if (still) {
      await this.snap(name);
      return;
    }
    next.recording = true;
    // Frames at the page's device size (every context renders 1920 px wide; see record.mjs).
    const vp = next.page.context().__viewport || VIEWPORT;
    const scale = next.page.context().__scale || SCALE;
    await next.cdp.send('Page.startScreencast', { format: 'jpeg', quality: this.quality, maxWidth: Math.round(vp.width * scale), maxHeight: Math.round(vp.height * scale), everyNthFrame: 1 });
    // A static page may send no frame until something repaints: nudge the pointer.
    const m = this.mouse[name];
    if (m) await next.page.mouse.move(m.x + 1, m.y, { steps: 1 }).catch(() => {});
    await sleep(120);
  }

  /** One frame of a page by screenshot (at the device scale), for still pages. */
  async snap(name) {
    const entry = this.pages[name];
    const t = this.now();
    const file = path.join(this.framesDir, name, `${String(this.frames[name].length).padStart(6, '0')}.jpg`);
    await entry.page.screenshot({ path: file, type: 'jpeg', quality: 92 });
    this.frames[name].push({ t: +t.toFixed(4), file: path.relative(this.dir, file).split(path.sep).join("/") }); // "/" on Windows too: the take must open on the Mac
  }

  /** Length of a voice-over clip once sped up by `tempo`. */
  clipSeconds(id) {
    const c = this.clips[id];
    if (!c) throw new Error(`no clip for line "${id}" (run node tts.mjs)`);
    return c.seconds / this.tempo;
  }

  /**
   * A voice-over line starts now; `fn` runs meanwhile. Resolves when both the
   * clip and `fn` are done, plus `pad` seconds.
   */
  async say(id, fn = null, { pad = 0.35, early = 0 } = {}) {
    const dur = this.clipSeconds(id);
    const e = this.log('line', { id, dur: +dur.toFixed(3) });
    const ends = this.startMs + (e.t + dur - early) * 1000;
    const result = fn ? await fn() : undefined;
    const left = ends - Date.now();
    if (left > 0) await sleep(left);
    if (pad) await sleep(pad * 1000);
    return result;
  }

  /** Waiting for the product (e.g. an LLM reply): the build may fast-forward it. */
  async wait(label, work) {
    const t0 = this.now();
    try {
      return await (typeof work === 'function' ? work() : work);
    } finally {
      this.events.push({ type: 'wait', label, t: +t0.toFixed(3), t1: +this.now().toFixed(3) });
    }
  }

  /**
   * A pause the video leaves out (build.mjs cuts it where no voice-over plays): spaces out
   * LLM calls for the free tier's per-minute limit. Call it only when nothing moves on screen.
   */
  async cooldown(seconds) {
    const t0 = this.now();
    await sleep(seconds * 1000);
    this.events.push({ type: 'cut', label: 'cooldown', t: +t0.toFixed(3), t1: +this.now().toFixed(3) });
  }

  label(kind, text) {
    this.log('label', { kind, text });
  }

  mark(name, data = {}) {
    this.log('mark', { name, ...data });
  }

  async hold(seconds) {
    await sleep(seconds * 1000);
  }

  // ---------------------------------------------------------------- input

  pos(name) {
    return this.mouse[name] || { x: VIEWPORT.width * 0.62, y: VIEWPORT.height * 0.7 };
  }

  /** Glides the pointer to a point (steps ≈ distance) on the named page. */
  async glide(name, x, y, { ms = null } = {}) {
    const { page } = this.pages[name];
    const from = this.pos(name);
    const dist = Math.hypot(x - from.x, y - from.y);
    const steps = Math.max(6, Math.min(40, Math.round(dist / 14)));
    const per = (ms ?? Math.min(700, 220 + dist * 0.9)) / steps;
    for (let i = 1; i <= steps; i++) {
      const k = i / steps;
      const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2; // ease in-out
      await page.mouse.move(from.x + (x - from.x) * e, from.y + (y - from.y) * e);
      await sleep(per);
    }
    this.mouse[name] = { x, y };
  }

  async point(name, locator, { dx = 0.5, dy = 0.5 } = {}) {
    await locator.scrollIntoViewIfNeeded({ timeout: 10_000 }).catch(() => {});
    const box = await locator.boundingBox({ timeout: 10_000 });
    if (!box) throw new Error(`not visible: ${locator}`);
    await this.glide(name, box.x + box.width * dx, box.y + box.height * dy);
    return box;
  }

  /** Clicks like a person. opts.label: logged as a 'click' event (with the element's box, CSS px) for v2's zooms. */
  async click(name, locator, opts = {}) {
    await locator.waitFor({ state: 'visible', timeout: opts.timeout ?? 15_000 });
    const box = await this.point(name, locator, opts);
    await sleep(120);
    const { page } = this.pages[name];
    if (opts.label) this.log('click', { page: name, label: opts.label, x: +this.mouse[name].x.toFixed(1), y: +this.mouse[name].y.toFixed(1), box, scale: page.context().__scale || SCALE });
    await page.mouse.down();
    await sleep(70);
    await page.mouse.up();
    await sleep(opts.after ?? 250);
  }

  /** Types like a person (short texts). */
  async type(name, locator, text, { delay = 38 } = {}) {
    await this.click(name, locator, { after: 120 });
    await locator.pressSequentially(text, { delay });
  }

  /** Pastes a long text at once (a received message). */
  async paste(name, locator, text) {
    await this.click(name, locator, { after: 150 });
    await locator.fill(text);
  }

  /** Scrolls with the mouse wheel over an element, in small steps. */
  async wheel(name, locator, dy, { steps = 10, ms = 650 } = {}) {
    const { page } = this.pages[name];
    if (locator) await this.point(name, locator, { dx: 0.5, dy: 0.45 });
    for (let i = 0; i < steps; i++) {
      await page.mouse.wheel(0, dy / steps);
      await sleep(ms / steps);
    }
  }

  save(extra = {}) {
    const file = path.join(this.dir, 'timeline.json');
    fs.writeFileSync(file, JSON.stringify({ startedAt: new Date(this.startMs).toISOString(), viewport: VIEWPORT, scale: SCALE, tempo: this.tempo, events: this.events, frames: this.frames, ...extra }, null, 1));
    return file;
  }

  async close() {
    for (const p of Object.values(this.pages)) {
      p.recording = false;
      await p.cdp.send('Page.stopScreencast').catch(() => {});
    }
    for (const b of Object.values(this.browsers || {})) await (await b).close().catch(() => {});
  }

  /** Frames dropped because they were not at the page's device size, per page. */
  oddFrames() {
    return Object.fromEntries(Object.entries(this.pages).filter(([, p]) => p.odd).map(([n, p]) => [n, p.odd]));
  }
}
