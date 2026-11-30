#!/usr/bin/env node
/**
 * Builds the video from a take (record.mjs) and the voice-over (tts.mjs):
 *   out/MODA-demo.mp4         captions burned in (the file to submit)
 *   out/MODA-demo-clean.mp4   same picture without burned captions, with a soft Vietnamese subtitle track
 *   out/MODA-demo.srt         the captions, straight from the script (exact diacritics)
 *
 *   node build.mjs                      the latest take (work/take-latest)
 *   node build.mjs --take=work/take-…   a given take
 *   node build.mjs --force              write even if longer than 3:00
 *   node build.mjs --allow-draft-voice  keep "Linh" draft clips (never for the submission)
 *
 * Editing from config.edit, on any take: voice-over lines cut at their pauses and placed
 * at events, minimum times on screen (holds), and zooms into still pages.
 *
 * Layout: the page (1920×936) on top, a 144 px band below for the scene label
 * (left) and the captions. Waiting for the product (LLM) is fast-forwarded where
 * no voice-over plays over it, with "tua nhanh" on screen; other stretches without
 * voice-over (pointer moves, typing, pauses) play at BRISK× (1.25); voiced parts
 * play at real speed.
 */
import fs from 'node:fs';
import path from 'node:path';
import config from './config.mjs';
import { endCard, titleCard } from './lib/cards.mjs';
import { ensureDir, OUT, WORK } from './lib/env.mjs';
import { ffmpeg, ffprobe, jpegSize } from './lib/media.mjs';
import { closeCards, renderCard } from './lib/render-card.mjs';
import { stepsSeconds, zoomFrames, zoomOf } from './lib/zoom.mjs';

const args = process.argv.slice(2);
const FORCE = args.includes('--force');
const ALLOW_DRAFT = args.includes('--allow-draft-voice');
const KEEP_CARDS = args.includes('--keep-cards');
// --prepare: compute the edit and the voice-over mix for compose.mjs (v2, HyperFrames) and stop:
// writes <take>/build/edit.json, frames.txt and narration.wav; out/ is not touched.
const PREPARE = args.includes('--prepare');
const takeArg = args.find((a) => a.startsWith('--take='))?.slice(7);
const TAKE = path.resolve(takeArg || path.join(WORK, 'take-latest'));
const FPS = 30;
const LIMIT = 180;
const FONTS = process.env.CAPTION_FONTS_DIR || '/System/Library/Fonts/Supplemental';
const FONT = process.env.CAPTION_FONT || 'Arial';
// Fast-forward: the first HEAD s and last TAIL s of a wait play as is, the middle at ≥ SPEED×, at most MAX_FAST s.
const HEAD = 0.5;
const TAIL = 0.25;
const SPEED = 6;
const MAX_FAST = 0.6;
// Stretches with neither voice-over nor waiting (pointer moves, typing, pauses) play a little faster.
const BRISK = Number(process.env.BRISK || 1.25);
// The end card stays this long after the last line.
const END_HOLD = 2.6;

const timeline = JSON.parse(fs.readFileSync(path.join(TAKE, 'timeline.json'), 'utf8'));
const clips = JSON.parse(fs.readFileSync(path.join(WORK, 'narration.json'), 'utf8'));
const tempo = timeline.tempo || 1;
const ev = timeline.events;
const build = ensureDir(path.join(TAKE, 'build'));
ensureDir(OUT);

// ------------------------------------------------------------------ voice-over placements

const EDIT = config.edit || {};
/** When an event happened in this take: 'line' (the line's own start), { camera }, { mark, …fields }. */
function eventTime(spec, line) {
  if (!spec || spec === 'line') return line.t;
  const list = ev.filter((e) =>
    spec.camera ? e.type === 'camera' && e.page === spec.camera : e.type === 'mark' && e.name === spec.mark && Object.entries(spec).every(([k, v]) => ['mark', 'first', 'last'].includes(k) || e[k] === v),
  );
  const e = spec.first || (spec.camera && !spec.last) ? list[0] : list.at(-1);
  if (!e) throw new Error(`config.edit: no event ${JSON.stringify(spec)} in this take`);
  return e.t;
}
/** Pauses inside a clip (not the silence at its end), in clip seconds. */
async function pausesOf(file, seconds) {
  const log = await ffmpeg(['-i', file, '-af', 'silencedetect=noise=-38dB:d=0.18', '-f', 'null', '-'], { quiet: false });
  const starts = [...log.matchAll(/silence_start: ([\d.]+)/g)].map((m) => Number(m[1]));
  const ends = [...log.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
  return starts.map((a, i) => ({ a, b: ends[i] ?? seconds })).filter((p) => p.a > 0.2 && p.b < seconds - 0.05);
}
// One placement per voice-over clip, or per part of a split line (config.edit.split):
// t (source s), dur (as played, after tempo), a..b (the part of the clip, in clip s), text (caption).
const placements = [];
for (const l of ev.filter((e) => e.type === 'line')) {
  const clip = clips[l.id];
  const parts = EDIT.split?.[l.id];
  if (!parts || !clip?.file) {
    placements.push({ id: l.id, part: 0, t: l.t, dur: l.dur, a: 0, b: clip?.seconds ?? l.dur * tempo, text: clip?.text ?? '' });
    continue;
  }
  // Each cut at the pause nearest to where the text puts it (share of the characters before it),
  // preferring long pauses: robust to another voice or speed.
  const all = await pausesOf(clip.file, clip.seconds);
  const total = parts.reduce((n, p) => n + p.text.length, 0);
  const pauses = [];
  for (let k = 1; k < parts.length; k++) {
    const expect = (clip.seconds * parts.slice(0, k).reduce((n, p) => n + p.text.length, 0)) / total;
    const pick = all.filter((p) => !pauses.includes(p) && p.b - p.a >= 0.15).sort((x, y) => Math.abs((x.a + x.b) / 2 - expect) - 0.6 * (x.b - x.a) - (Math.abs((y.a + y.b) / 2 - expect) - 0.6 * (y.b - y.a)))[0];
    if (pick) pauses.push(pick);
  }
  pauses.sort((x, y) => x.a - y.a);
  if (pauses.length < parts.length - 1) throw new Error(`config.edit.split.${l.id}: the clip has only ${pauses.length} usable pause(s) for ${parts.length} parts`);
  const at = [0, ...pauses.map((p) => (p.a + p.b) / 2), clip.seconds];
  parts.forEach((p, k) => placements.push({ id: l.id, part: k + 1, t: eventTime(p.at, l) + (p.offset ?? 0), dur: (at[k + 1] - at[k]) / tempo, a: at[k], b: at[k + 1], text: p.text }));
  console.log(`  ${l.id}: cut at ${pauses.map((p) => ((p.a + p.b) / 2).toFixed(2)).join(' s, ')} s into ${parts.length} parts`);
}
placements.sort((x, y) => x.t - y.t);
for (let k = 1; k < placements.length; k++) {
  const [p, q] = [placements[k - 1], placements[k]];
  if (q.t < p.t + p.dur - 0.05) console.log(`! ${q.id}${q.part ? `/${q.part}` : ''} starts before ${p.id}${p.part ? `/${p.part}` : ''} ends (${(p.t + p.dur - q.t).toFixed(1)} s of overlap)`);
}

// ------------------------------------------------------------------ time remap

const lastPlaced = placements.reduce((m, p) => Math.max(m, p.t + p.dur), -Infinity);
const endT = Math.min((ev.find((e) => e.type === 'mark' && e.name === 'end') ?? ev.at(-1)).t, Number.isFinite(lastPlaced) ? lastPlaced + END_HOLD : Infinity);
const guard = placements.map((l) => [l.t - 0.2, l.t + l.dur + 0.2]);
const waits = ev
  .filter((e) => e.type === 'wait' && e.t1 > e.t)
  .map((e) => [e.t, e.t1])
  .sort((a, b) => a[0] - b[0])
  .reduce((acc, w) => {
    const last = acc.at(-1);
    if (last && w[0] <= last[1]) last[1] = Math.max(last[1], w[1]);
    else acc.push([...w]);
    return acc;
  }, []);
const minus = ([a, b], [p, q]) => (q <= a || p >= b ? [[a, b]] : [[a, Math.min(b, p)], [Math.max(a, q), b]].filter(([x, y]) => y - x > 0.01));
// The video starts when the first page goes on camera (sign-in and page loads before that are cut).
const T0 = ev.find((e) => e.type === 'camera')?.t ?? 0;
const fast = waits
  .flatMap((w) => guard.reduce((segs, g) => segs.flatMap((s) => minus(s, g)), [w]))
  .map(([a, b]) => ({ s0: Math.max(T0, a) + HEAD, s1: b - TAIL }))
  .filter((s) => s.s1 - s.s0 > 0.4)
  .map((s) => ({ ...s, speed: Math.max(SPEED, (s.s1 - s.s0) / MAX_FAST), kind: 'wait' }));
// Cooldowns (director.cooldown): static pauses taken out of the video, except under a voice-over.
const cuts = ev
  .filter((e) => e.type === 'cut' && e.t1 > e.t)
  .flatMap((e) => guard.reduce((segs, g) => segs.flatMap((x) => minus(x, g)), [[e.t, e.t1]]))
  .filter(([a, b]) => b - a > 0.05)
  .map(([a, b]) => ({ s0: a, s1: b, speed: Infinity, kind: 'cut' }));
const brisk = BRISK > 1
  ? [...guard, ...waits, ...cuts.map((c) => [c.s0, c.s1])]
      .reduce((segs, g) => segs.flatMap((s) => minus(s, g)), [[T0, endT]])
      .filter(([a, b]) => b - a > 0.8)
      .map(([a, b]) => ({ s0: a, s1: b, speed: BRISK, kind: 'brisk' }))
  : [];
const segments = [...fast, ...cuts, ...brisk];

/**
 * Breakpoints (source s, output s) of the piecewise-linear map: segments play at their speed
 * (Infinity: cut), elsewhere real speed; a freeze holds the frame at source t for `hold` s.
 */
function buildMap(freezes) {
  const xs = [...new Set([T0, endT, ...segments.flatMap((s) => [s.s0, s.s1]), ...freezes.map((f) => f.t)])].filter((x) => x >= T0 && x <= endT).sort((a, b) => a - b);
  const pts = [[xs[0], 0]];
  let o = 0;
  xs.forEach((x, i) => {
    const hold = freezes.filter((f) => f.t === x).reduce((n, f) => n + f.hold, 0);
    if (hold) pts.push([x, (o += hold)]);
    if (i + 1 < xs.length) {
      const y = xs[i + 1];
      const seg = segments.find((s) => (x + y) / 2 > s.s0 && (x + y) / 2 < s.s1);
      o += (y - x) / (seg ? seg.speed : 1);
      pts.push([y, o]);
    }
  });
  return pts;
}
function lerp(points, x, from, to) {
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    if (x <= b[from]) return a[to] + ((x - a[from]) / (b[from] - a[from] || 1)) * (b[to] - a[to]);
  }
  const last = points.at(-1);
  return last[to] + (x - last[from]);
}
const cams = ev.filter((e) => e.type === 'camera').map((c, i, all) => ({ page: c.page, t0: c.t, t1: all[i + 1]?.t ?? Infinity }));
// Holds (config.edit.holds), and the time a zoomed page needs (config.edit.zoom), measured on a first map.
const map0 = buildMap([]);
const freezes = [];
for (const h of EDIT.holds || []) {
  const from = eventTime(h.from);
  const to = eventTime(h.to);
  const have = lerp(map0, to, 0, 1) - lerp(map0, from, 0, 1);
  if (have < h.atLeast) freezes.push({ t: to - 0.03, hold: h.atLeast - have, why: `${JSON.stringify(h.from)} → ${JSON.stringify(h.to)}: ${have.toFixed(1)} s → ${h.atLeast} s` });
}
for (const [page, z] of Object.entries(EDIT.zoom || {})) {
  const cam = cams.find((c) => c.page === page);
  if (!cam) continue;
  const end = Math.min(cam.t1, endT);
  const have = lerp(map0, end, 0, 1) - lerp(map0, cam.t0, 0, 1);
  const need = stepsSeconds(z.steps);
  if (have < need) freezes.push({ t: end - 0.03, hold: need - have, why: `zoom ${page}: ${have.toFixed(1)} s → ${need.toFixed(1)} s` });
}
const points = buildMap(freezes);
const toOut = (t) => lerp(points, t, 0, 1);
const toSrc = (o) => lerp(points, o, 1, 0);
const D = Math.ceil(toOut(endT) * FPS) / FPS;
const saved = endT - T0 - D;
for (const f of freezes) console.log(`  hold ${f.hold.toFixed(1)} s at ${toOut(f.t).toFixed(1)} s (${f.why})`);

// ------------------------------------------------------------------ frames

const frames = Object.fromEntries(Object.entries(timeline.frames).map(([k, list]) => [k, [...list].sort((a, b) => a.t - b.t)]));
// The title and end cards follow config.mjs as it is now (numbers, LIVE_URL): rendered again here,
// replacing the take's card frames, so changing them needs no new take. --keep-cards keeps the take's.
if (!KEEP_CARDS && !PREPARE) { // v2 lays its own animated cards over these moments
  const sceneMarks = ev.filter((e) => e.type === 'mark' && e.name === 'scene');
  for (const cam of cams.filter((c) => c.page === 'card')) {
    const scene = sceneMarks.filter((m) => m.t <= cam.t0 + 0.05).at(-1)?.scene;
    const html = scene === 'end' ? endCard(config) : scene === 'title' ? titleCard() : null;
    if (!html) continue;
    const shots = await renderCard(html, path.join(build, `card-${scene}`));
    const start = cam.t0 + 0.12;
    frames.card = (frames.card || [])
      .filter((f) => f.t < cam.t0 - 0.05 || f.t >= cam.t1)
      .concat(shots.map((x) => ({ t: start + x.dt, file: path.relative(TAKE, x.file) })))
      .sort((a, b) => a.t - b.t);
  }
  await closeCards();
}
function frameAt(t) {
  const cam = cams.find((c) => t >= c.t0 && t < c.t1) ?? cams[0];
  const list = frames[cam.page] || [];
  // Last frame of this camera period at or before t, else its first frame.
  let lo = 0;
  let hi = list.length - 1;
  let best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].t <= t) {
      best = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  if (best >= 0 && list[best].t >= cam.t0 - 0.05) return list[best];
  return list.find((f) => f.t >= cam.t0 - 0.05 && f.t < cam.t1) ?? (best >= 0 ? list[best] : list[0]);
}
// Zoomed still pages (config.edit.zoom): their frames come from lib/zoom.mjs, by output time.
const zooms = [];
for (const [page, z] of Object.entries(EDIT.zoom || {})) {
  const cam = cams.find((c) => c.page === page);
  const still = frames[page]?.find((f) => f.t >= cam?.t0 - 0.05) ?? frames[page]?.[0];
  if (!cam || !still) continue;
  const made = await zoomFrames(path.join(TAKE, still.file), z.steps, path.join(build, `zoom-${page}`), FPS);
  const firstMove = z.steps.findIndex((st) => st.move);
  const labelAt = z.steps.slice(0, Math.max(0, firstMove)).reduce((n, st) => n + (st.hold || 0), 0);
  zooms.push({ page, o0: toOut(cam.t0), o1: toOut(Math.min(cam.t1, endT)), frames: made.frames.map((f) => ({ dt: f.dt, file: path.relative(TAKE, f.file) })), label: z.label, labelAt });
  console.log(`  zoom ${page}: ${made.frames.length} frames over ${made.total.toFixed(1)} s, up to ×${Math.max(...z.steps.filter((st) => st.box).map((st) => zoomOf(st.box))).toFixed(2)}`);
}
const zoomAt = (z, dt) => z.frames.reduce((best, f) => (f.dt <= dt + 1e-6 ? f : best), z.frames[0]);
const entries = [];
for (let k = 0; k < Math.round(D * FPS); k++) {
  const o = k / FPS;
  const z = zooms.find((x) => o >= x.o0 && o < x.o1);
  const f = z ? zoomAt(z, o - z.o0) : frameAt(toSrc(o));
  if (!f) continue;
  const last = entries.at(-1);
  if (last && last.file === f.file) last.n += 1;
  else entries.push({ file: f.file, n: 1 });
}
if (!entries.length) throw new Error('no frames in this take');
// Every frame must be 1920×936: a page that rendered at another size is scaled (and padded) to it.
// (Takes recorded before 29/11 18:00 have CSS-pixel frames: all of them are scaled, 8 at a time.)
const fixedDir = ensureDir(path.join(build, 'fixed'));
const odd = [...new Set(entries.map((e) => e.file))].filter((file) => {
  const size = jpegSize(fs.readFileSync(path.join(TAKE, file)));
  return size && !(size.w === 1920 && size.h === 936);
});
const fixedOf = new Map(odd.map((file) => [file, path.join(fixedDir, file.replace(/[\/]/g, '_'))]));
const queue = [...odd];
await Promise.all(
  Array.from({ length: 8 }, async () => {
    for (let file = queue.shift(); file; file = queue.shift()) {
      if (fs.existsSync(fixedOf.get(file))) continue;
      await ffmpeg(['-i', path.join(TAKE, file), '-vf', 'scale=1920:936:force_original_aspect_ratio=decrease:flags=lanczos,pad=1920:936:(ow-iw)/2:(oh-ih)/2:color=white', '-q:v', '2', fixedOf.get(file)]);
    }
  }),
);
for (const e of entries) if (fixedOf.has(e.file)) e.file = path.relative(TAKE, fixedOf.get(e.file));
if (odd.length) console.log(`  ${odd.length} frame(s) not at 1920×936 were scaled to it`);
const list = entries.map((e) => `file '${path.join(TAKE, e.file).replace(/'/g, "'\\''")}'\nduration ${(e.n / FPS).toFixed(6)}`).join('\n');
fs.writeFileSync(path.join(build, 'frames.txt'), `${list}\nfile '${path.join(TAKE, entries.at(-1).file)}'\n`);

// ------------------------------------------------------------------ captions

const pad2 = (n) => String(n).padStart(2, '0');
const srtTime = (s) => `${pad2(Math.floor(s / 3600))}:${pad2(Math.floor((s % 3600) / 60))}:${pad2(Math.floor(s % 60))},${String(Math.round((s % 1) * 1000)).padStart(3, '0').slice(0, 3)}`;
const assTime = (s) => `${Math.floor(s / 3600)}:${pad2(Math.floor((s % 3600) / 60))}:${pad2(Math.floor(s % 60))}.${pad2(Math.floor((s % 1) * 100))}`;
const assText = (s) => String(s).replace(/\\/g, '＼').replace(/[{}]/g, '').replace(/\n/g, '\\N');

/** A caption line cut into screenfuls: whole sentences, long ones at a comma or colon. */
function chunks(text, max = 104) {
  const sentences = text.split(/(?<=[.!?…])\s+/).filter(Boolean);
  const out = [];
  for (const s of sentences) {
    if (s.length <= max) out.push(s);
    else {
      let rest = s;
      while (rest.length > max) {
        const window = rest.slice(0, max);
        const cut = Math.max(window.lastIndexOf(', '), window.lastIndexOf(': '), window.lastIndexOf('; '));
        const at = cut > max * 0.35 ? cut + 1 : window.lastIndexOf(' ');
        out.push(rest.slice(0, at).trim());
        rest = rest.slice(at).trim();
      }
      if (rest) out.push(rest);
    }
  }
  // Fold a very short piece into its neighbour.
  return out.reduce((acc, c) => {
    if (acc.length && (c.length < 28 || acc.at(-1).length < 28) && acc.at(-1).length + c.length + 1 <= max + 10) acc[acc.length - 1] += ` ${c}`;
    else acc.push(c);
    return acc;
  }, []);
}

const cues = [];
for (const l of placements) {
  if (!l.text) continue;
  const start = toOut(l.t);
  const dur = l.dur;
  const parts = chunks(l.text);
  const weight = parts.map((p) => p.length + 12);
  const total = weight.reduce((a, b) => a + b, 0);
  let t = start;
  parts.forEach((p, i) => {
    const d = (dur * weight[i]) / total;
    cues.push({ start: t, end: i === parts.length - 1 ? start + dur + 0.25 : t + d, text: p });
    t += d;
  });
}
fs.writeFileSync(path.join(build, 'captions.srt'), cues.map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(Math.min(c.end, D))}\n${c.text}\n`).join('\n'));

// Scene labels (left of the band) and notes (top of the page), from the label events.
function spans(kind) {
  const evs = ev.filter((e) => e.type === 'label' && e.kind === kind);
  return evs
    .map((e, i) => ({ text: e.text, start: toOut(e.t), end: i + 1 < evs.length ? toOut(evs[i + 1].t) : D }))
    .filter((s) => s.text && s.end - s.start > 0.2);
}
const ASS_HEAD = `[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Caption,${FONT},39,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,2,340,56,26,1
Style: Scene,${FONT},27,&H00FDC593,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,1,44,1630,40,1
Style: Note,${FONT},25,&H00271811,&H00FFFFFF,&H008AE6FD,&H00000000,-1,0,0,0,100,100,0,0,3,9,0,8,0,0,14,1
Style: Fast,${FONT},24,&H00FFFFFF,&H00FFFFFF,&H00271811,&H00000000,-1,0,0,0,100,100,0,0,3,8,0,9,0,30,22,1
Style: Zoom,${FONT},30,&H00FFFFFF,&H00FFFFFF,&H002A170F,&H00000000,-1,0,0,0,100,100,0,0,3,11,0,8,0,0,62,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
const dialog = (style, s, e, text) => `Dialogue: 0,${assTime(s)},${assTime(Math.min(e, D))},${style},,0,0,0,,${assText(text)}`;
// Said on screen whenever waiting for the AI is fast-forwarded.
const ffMarks = fast.map((f) => ({ start: toOut(f.s0) - 0.1, end: toOut(f.s1) + 0.5, text: `»» tua nhanh lúc chờ AI (×${Math.round(f.speed)})` }));
const overlay = [
  ...spans('scene').map((s) => dialog('Scene', s.start, s.end, s.text)),
  ...spans('note').map((s) => dialog('Note', s.start, s.end, s.text)),
  ...ffMarks.map((m) => dialog('Fast', m.start, m.end, m.text)),
  ...zooms.filter((z) => z.label).map((z) => dialog('Zoom', z.o0 + z.labelAt, z.o1, z.label)),
];
fs.writeFileSync(path.join(build, 'overlay.ass'), ASS_HEAD + overlay.join('\n') + '\n');
fs.writeFileSync(path.join(build, 'captions.ass'), ASS_HEAD + [...overlay, ...cues.map((c) => dialog('Caption', c.start, c.end, c.text))].join('\n') + '\n');

// ------------------------------------------------------------------ audio

const voiced = placements.filter((l) => {
  const c = clips[l.id];
  if (!c?.file || c.silent) return false;
  if (c.draft && !ALLOW_DRAFT) return false;
  return fs.existsSync(c.file);
});
const unvoiced = [...new Set(placements.filter((l) => !voiced.includes(l)).map((l) => l.id))];
const audioIn = ['-f', 'lavfi', '-t', D.toFixed(3), '-i', 'anullsrc=r=48000:cl=stereo', ...voiced.flatMap((l) => ['-i', clips[l.id].file])];
const graph = [
  ...voiced.map((l, i) => {
    const ms = Math.max(0, Math.round(toOut(l.t) * 1000));
    const trim = l.part ? `atrim=start=${l.a.toFixed(3)}:end=${l.b.toFixed(3)},asetpts=PTS-STARTPTS,` : '';
    return `[${i + 1}:a]${trim}aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo${tempo !== 1 ? `,atempo=${tempo}` : ''},adelay=delays=${ms}:all=1[a${i + 1}]`;
  }),
  `[0:a]${voiced.map((_, i) => `[a${i + 1}]`).join('')}amix=inputs=${voiced.length + 1}:normalize=0:duration=first:dropout_transition=0[mix]`,
];
const mixFile = path.join(build, 'mix.wav');
await ffmpeg([...audioIn, '-filter_complex', graph.join(';'), '-map', '[mix]', '-c:a', 'pcm_s16le', mixFile]);
// Two-pass loudness normalisation to about −14 LUFS.
const pass1 = await ffmpeg(['-i', mixFile, '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-'], { quiet: false });
const m = JSON.parse(pass1.slice(pass1.lastIndexOf('{'), pass1.lastIndexOf('}') + 1));
const narration = path.join(build, 'narration.wav');
await ffmpeg([
  '-i', mixFile,
  '-af', `loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true,aresample=48000`,
  '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2', narration,
]);

// ------------------------------------------------------------------ v2 hand-off (compose.mjs)

if (PREPARE) {
  const span = (list) => list.map((x) => ({ start: +x.start.toFixed(3), end: +Math.min(x.end, D).toFixed(3), text: x.text }));
  const sceneMarks = ev.filter((e) => e.type === 'mark' && e.name === 'scene');
  const cards = cams
    .filter((c) => c.page === 'card')
    .map((c) => ({ kind: sceneMarks.filter((m2) => m2.t <= c.t0 + 0.05).at(-1)?.scene, start: +toOut(c.t0).toFixed(3), end: +toOut(Math.min(c.t1, endT)).toFixed(3) }))
    .filter((c) => c.kind === 'title' || c.kind === 'end');
  const edit = {
    take: path.basename(fs.realpathSync(TAKE)),
    seconds: D,
    fps: FPS,
    frames: path.join(build, 'frames.txt'),
    narration,
    cues: cues.map((c) => ({ start: +c.start.toFixed(3), end: +Math.min(c.end, D).toFixed(3), text: c.text })),
    scenes: span(spans('scene')),
    notes: span(spans('note')),
    fast: span(ffMarks),
    zoomLabels: zooms.filter((z) => z.label).map((z) => ({ start: +(z.o0 + z.labelAt).toFixed(3), end: +z.o1.toFixed(3), text: z.label })),
    cards,
    placements: placements.map((l) => ({ id: l.id, part: l.part, start: +toOut(l.t).toFixed(3), end: +(toOut(l.t) + l.dur).toFixed(3) })),
    // Every event of the take on the video's clock (v2 places zooms and transitions by them).
    events: ev.filter((e) => typeof e.t === 'number' && e.t >= T0 && e.t <= endT).map((e) => ({ ...e, t: +toOut(e.t).toFixed(3), ...(typeof e.t1 === 'number' ? { t1: +toOut(Math.min(e.t1, endT)).toFixed(3) } : {}) })),
    pages: Object.fromEntries(cams.map((c) => [c.page, true])),
    voice: Object.fromEntries(voiced.map((l) => [l.id, clips[l.id].model])),
    unvoiced,
  };
  if (D > LIMIT && !FORCE) {
    console.error(`✖ ${D.toFixed(1)} s is over the 3:00 limit (see config.edit, or --force).`);
    process.exit(1);
  }
  fs.writeFileSync(path.join(build, 'edit.json'), JSON.stringify(edit, null, 1));
  console.log(`✔ prepared ${path.relative(process.cwd(), path.join(build, 'edit.json'))}: ${D.toFixed(1)} s, ${cues.length} captions, ${cards.length} cards (out/ untouched)`);
  process.exit(0);
}

// ------------------------------------------------------------------ video

const esc = (p) => p.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
async function encode(assFile, outFile, withSubs) {
  const vf = `scale=1920:936:flags=lanczos,pad=1920:1080:0:0:color=0x0f172a,fps=${FPS},ass='${esc(assFile)}':fontsdir='${esc(FONTS)}',format=yuv420p`;
  const video = path.join(build, `${path.basename(outFile, '.mp4')}.video.mp4`);
  await ffmpeg(['-f', 'concat', '-safe', '0', '-i', path.join(build, 'frames.txt'), '-vf', vf, '-r', String(FPS), '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-an', video]);
  await ffmpeg([
    '-i', video, '-i', narration, ...(withSubs ? ['-i', path.join(build, 'captions.srt')] : []),
    '-map', '0:v', '-map', '1:a', ...(withSubs ? ['-map', '2:s', '-c:s', 'mov_text', '-metadata:s:s:0', 'language=vie'] : []),
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2',
    '-t', D.toFixed(3), '-movflags', '+faststart',
    '-metadata', 'title=MODA: bàn làm việc chung giữa AI và con người chống lừa đảo mạo danh shop',
    '-metadata', 'comment=Quay sản phẩm đang chạy thật. Giọng đọc: Gemini TTS. Dữ liệu demo tự tạo.',
    outFile,
  ]);
  fs.rmSync(video, { force: true });
}

const savedWait = fast.reduce((n, f) => n + (f.s1 - f.s0) * (1 - 1 / f.speed), 0);
const savedBrisk = brisk.reduce((n, f) => n + (f.s1 - f.s0) * (1 - 1 / f.speed), 0);
const savedCuts = cuts.reduce((n, f) => n + (f.s1 - f.s0), 0);
console.log(`Take ${path.relative(process.cwd(), TAKE)}: ${(endT - T0).toFixed(1)} s recorded → ${D.toFixed(1)} s video (waiting fast-forwarded in ${fast.length} places: −${savedWait.toFixed(1)} s; unvoiced stretches at ${BRISK}×: −${savedBrisk.toFixed(1)} s${cuts.length ? `; ${cuts.length} cooldowns cut: −${savedCuts.toFixed(1)} s` : ''}).`);
if (D > LIMIT && !FORCE) {
  console.error(`✖ ${D.toFixed(1)} s is over the 3:00 limit. Shorten lines in config.mjs (or TTS_TEMPO=1.06), record again, or --force to write it anyway.`);
  process.exit(1);
}
const outMain = path.join(OUT, 'MODA-demo.mp4');
const outClean = path.join(OUT, 'MODA-demo-clean.mp4');
await encode(path.join(build, 'captions.ass'), outMain, false);
await encode(path.join(build, 'overlay.ass'), outClean, true);
fs.copyFileSync(path.join(build, 'captions.srt'), path.join(OUT, 'MODA-demo.srt'));

const probe = await ffprobe(outMain);
const v = probe.streams.find((s) => s.codec_type === 'video');
const a = probe.streams.find((s) => s.codec_type === 'audio');
console.log(`✔ ${path.relative(process.cwd(), outMain)}: ${Number(probe.format.duration).toFixed(2)} s, ${v.codec_name} ${v.width}×${v.height} ${v.pix_fmt} ${v.r_frame_rate}, ${a.codec_name} ${a.sample_rate} Hz ${a.channels} ch, ${(Number(probe.format.size) / 1e6).toFixed(1)} MB`);
console.log(`✔ ${path.relative(process.cwd(), outClean)} (soft subtitles) and out/MODA-demo.srt (${cues.length} captions).`);
if (unvoiced.length) console.log(`! Lines without voice (captions only): ${unvoiced.join(', ')}`);
const draftUsed = [...new Set(voiced.filter((l) => clips[l.id].draft).map((l) => l.id))];
if (draftUsed.length) console.log(`! Draft voice (Linh) used for: ${draftUsed.join(', ')}. Not for the submission.`);
fs.writeFileSync(
  path.join(OUT, 'build.json'),
  JSON.stringify(
    {
      take: path.basename(fs.realpathSync(TAKE)),
      seconds: D,
      recorded: endT,
      fastForwarded: saved,
      unvoiced,
      draftVoice: draftUsed,
      models: Object.fromEntries(voiced.map((l) => [l.id, clips[l.id].model])),
      lines: placements.map((l) => ({ id: l.id, part: l.part || undefined, start: +toOut(l.t).toFixed(2), end: +(toOut(l.t) + l.dur).toFixed(2) })),
      holds: freezes.map((f) => ({ at: +toOut(f.t).toFixed(2), seconds: +f.hold.toFixed(2), why: f.why })),
      zooms: zooms.map((z) => ({ page: z.page, from: +z.o0.toFixed(2), to: +z.o1.toFixed(2) })),
      loudness: { measuredI: m.input_i },
    },
    null,
    2,
  ),
);
