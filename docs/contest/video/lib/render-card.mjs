/**
 * Renders a title or end card (lib/cards.mjs) to frames, at build time: the
 * entrance animation is captured by screencast once the fonts are in, then the
 * build holds the last frame. So the cards follow config.mjs (numbers, LIVE_URL)
 * without recording the product again.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ensureDir } from './env.mjs';
import { jpegSize } from './media.mjs';
import { launchScaled, SCALE, VIEWPORT } from './director.mjs';

let browser = null;

/** Frames [{ dt, file }] (dt: seconds from the start of the animation). */
export async function renderCard(html, dir, { seconds = 2.6 } = {}) {
  ensureDir(dir);
  browser = browser || (await launchScaled(VIEWPORT, SCALE));
  const ctx = await browser.newContext({ viewport: null });
  const page = await ctx.newPage();
  await page.setContent(html, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  const cdp = await ctx.newCDPSession(page);
  const frames = [];
  let t0 = null;
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    const ts = metadata?.timestamp ?? Date.now() / 1000;
    if (t0 == null) return; // before .play: the empty page
    // Keep only full-size frames (Chrome now and then sends one at 1× and the window's size).
    const jpeg = Buffer.from(data, 'base64');
    const size = jpegSize(jpeg);
    if (size && (size.w !== VIEWPORT.width * SCALE || size.h !== VIEWPORT.height * SCALE)) return;
    const file = path.join(dir, `${String(frames.length).padStart(5, '0')}.jpg`);
    fs.writeFileSync(file, jpeg);
    frames.push({ dt: Math.max(0, ts - t0), file });
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: VIEWPORT.width * SCALE, maxHeight: VIEWPORT.height * SCALE });
  await page.waitForTimeout(150);
  t0 = Date.now() / 1000;
  await page.evaluate(() => document.body.classList.add('play'));
  await page.waitForTimeout(seconds * 1000);
  await cdp.send('Page.stopScreencast').catch(() => {});
  await ctx.close();
  if (!frames.length) throw new Error('card: no frames captured');
  return frames; // the build holds the last one (the animation is over by then)
}

export async function closeCards() {
  await browser?.close().catch(() => {});
  browser = null;
}
