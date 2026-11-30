/**
 * Camera moves over a still frame (a page recorded with camera(…, { still: true })): the
 * build shows the frame as recorded, then zooms into a region of it and pans, so small text
 * (Chrome's JSON viewer) is legible at 1080p. Only crops and scales of the recorded pixels,
 * on a light background with a thin border: nothing is redrawn.
 *
 * steps: [{ hold: seconds } | { move: seconds, box: [x, y, w, h] | null }]
 * box: a region of the 1920×936 frame; null is the whole frame.
 */
import path from 'node:path';
import { ensureDir } from './env.mjs';
import { ffmpeg } from './media.mjs';

const W = 1920;
const H = 936;
const MAX_W = 1840; // the zoomed panel fits in MAX_W × MAX_H, centred
const MAX_H = 860;
const PAD = 22; // white margin around the crop, in frame px (the page is white)
const BG = '0xe9eef5';
const BORDER = '0xc3cfdf';

/** Where a box ends up: crop rect, white margin, and destination rect on the canvas. */
function layout(box) {
  if (!box) return { crop: [0, 0, W, H], pad: 0, dest: [0, 0, W, H] };
  const [x, y, w, h] = box;
  const pw = w + 2 * PAD;
  const ph = h + 2 * PAD;
  const s = Math.min(MAX_W / pw, MAX_H / ph);
  const dw = pw * s;
  const dh = ph * s;
  return { crop: [x, y, w, h], pad: PAD, dest: [(W - dw) / 2, (H - dh) / 2, dw, dh] };
}

const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);
const mix = (a, b, k) => a + (b - a) * k;
const between = (A, B, k) => ({
  crop: A.crop.map((v, i) => mix(v, B.crop[i], k)),
  pad: mix(A.pad, B.pad, k),
  dest: A.dest.map((v, i) => mix(v, B.dest[i], k)),
});

/** The zoom factor a box gets (text size compared with the recording). */
export const zoomOf = (box) => {
  const L = layout(box);
  return L.dest[2] / (L.crop[2] + 2 * L.pad);
};

export const stepsSeconds = (steps) => steps.reduce((n, s) => n + (s.hold || s.move || 0), 0);

function filter(L) {
  const r = Math.round;
  let [cx, cy, cw, ch] = L.crop.map(r);
  cx = Math.max(0, Math.min(W - 2, cx));
  cy = Math.max(0, Math.min(H - 2, cy));
  cw = Math.max(2, Math.min(W - cx, cw));
  ch = Math.max(2, Math.min(H - cy, ch));
  const p = r(L.pad);
  const [dx, dy, dw, dh] = L.dest.map(r);
  const parts = [`crop=${cw}:${ch}:${cx}:${cy}`];
  if (p > 0) parts.push(`pad=${cw + 2 * p}:${ch + 2 * p}:${p}:${p}:color=white`);
  parts.push(`scale=${dw}:${dh}:flags=lanczos`, `pad=${W}:${H}:${dx}:${dy}:color=${BG}`);
  if (p > 0) parts.push(`drawbox=x=${dx - 2}:y=${dy - 2}:w=${dw + 4}:h=${dh + 4}:color=${BORDER}:t=2`);
  return parts.join(',');
}

/** Frames [{ dt, file }] of the camera moves over `still` (dt: seconds from the start), and the total. */
export async function zoomFrames(still, steps, dir, fps = 30) {
  ensureDir(dir);
  const plan = [];
  let cur = layout(null);
  let t = 0;
  for (const st of steps) {
    if (st.hold) {
      plan.push({ dt: t, L: cur });
      t += st.hold;
      continue;
    }
    const next = layout(st.box ?? null);
    const n = Math.max(1, Math.round(st.move * fps));
    for (let i = 1; i <= n; i++) plan.push({ dt: t + (i - 1) / fps, L: between(cur, next, ease(i / n)) });
    t += st.move;
    cur = next;
  }
  plan.push({ dt: t, L: cur });
  const out = plan.map((p, i) => ({ dt: +p.dt.toFixed(4), file: path.join(dir, `z${String(i).padStart(4, '0')}.jpg`), vf: filter(p.L) }));
  const queue = [...out];
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (let f = queue.shift(); f; f = queue.shift()) await ffmpeg(['-i', still, '-vf', f.vf, '-q:v', '2', f.file]);
    }),
  );
  return { frames: out.map(({ dt, file }) => ({ dt, file })), total: t };
}
