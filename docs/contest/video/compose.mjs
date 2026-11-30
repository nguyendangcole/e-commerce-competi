#!/usr/bin/env node
/**
 * v2 of the video, composed with HyperFrames (hyperframes@0.9.106, HTML + GSAP → MP4) over the
 * same take and edit as v1: animated title and end cards, eased zooms on key moments
 * (config.v2.camera), short transitions between the acts, the caption band in HTML.
 *
 *   node build.mjs --prepare                      the edit of a take → <take>/build/edit.json
 *   node compose.mjs                              → out/MODA-demo-v2.mp4, -clean.mp4, .srt, contact sheet
 *   node compose.mjs --draft --from=0 --to=20     a part at draft quality → work/v2-draft/
 *   node compose.mjs --no-render                  write work/v2/ and run lint + check only
 *   node compose.mjs --take=work/take-…           another take (default work/take-latest)
 *   node compose.mjs --workers=2                  HyperFrames render workers (default 2)
 *
 * v1 (out/MODA-demo.mp4 …) is never written here.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import config from './config.mjs';
import { ensureDir, HERE, OUT, WORK } from './lib/env.mjs';
import { ffmpeg, ffprobe } from './lib/media.mjs';
import { v2Html } from './lib/v2-template.mjs';

const args = process.argv.slice(2);
const arg = (name, dflt) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? dflt;
const DRAFT = args.includes('--draft');
const NO_RENDER = args.includes('--no-render');
const TAKE = path.resolve(arg('take', path.join(WORK, 'take-latest')));
const WORKERS = arg('workers', '2');
const editFile = path.join(TAKE, 'build', 'edit.json');
if (!fs.existsSync(editFile)) throw new Error(`no ${path.relative(HERE, editFile)}: run node build.mjs --prepare${arg('take') ? ` --take=${arg('take')}` : ''} first`);
const edit = JSON.parse(fs.readFileSync(editFile, 'utf8'));
const FROM = Number(arg('from', 0));
const TO = Math.min(edit.seconds, Number(arg('to', edit.seconds)));
if (!(TO > FROM)) throw new Error('--to must be after --from');

const HF = path.join(HERE, 'node_modules', '.bin', 'hyperframes');
const ENV = {
  ...process.env,
  HYPERFRAMES_FFMPEG_PATH: path.join(HERE, 'node_modules/ffmpeg-static/ffmpeg'),
  HYPERFRAMES_FFPROBE_PATH: path.join(HERE, 'node_modules/@ffprobe-installer/darwin-arm64/ffprobe'),
  HYPERFRAMES_NO_TELEMETRY: '1',
  DO_NOT_TRACK: '1',
  HYPERFRAMES_SKIP_SKILLS: '1',
  HYPERFRAMES_NO_CAPTURE_DOTENV: '1',
};
const hf = (cmdArgs, opts = {}) => spawnSync(HF, cmdArgs, { cwd: PROJECT, env: ENV, stdio: 'inherit', ...opts });

// ------------------------------------------------------------------ camera moves on the video's clock

const events = edit.events;
function when(spec, what) {
  const fail = () => {
    throw new Error(`config.v2.camera (${what}): no event ${JSON.stringify(spec)} in this take`);
  };
  if (spec.line) {
    const ps = edit.placements.filter((p) => p.id === spec.line && (!spec.part || p.part === spec.part));
    if (!ps.length) fail();
    return spec.edge === 'end' ? ps.at(-1).end : ps[0].start;
  }
  if (spec.wait) {
    const ws = events.filter((e) => e.type === 'wait' && e.label === spec.wait);
    const e = (spec.last ? ws.at(-1) : ws[0]) ?? fail();
    return spec.edge === 'end' ? e.t1 : e.t;
  }
  if (spec.camera) {
    const cs = events.filter((e) => e.type === 'camera' && e.page === spec.camera);
    return ((spec.last ? cs.at(-1) : cs[0]) ?? fail()).t;
  }
  if (spec.mark) {
    const ms = events.filter((e) => e.type === 'mark' && e.name === spec.mark && Object.entries(spec).every(([k, v]) => ['mark', 'first', 'last', 'edge'].includes(k) || e[k] === v));
    return ((spec.first ? ms[0] : ms.at(-1)) ?? fail()).t;
  }
  if (spec.click) {
    const cs = events.filter((e) => e.type === 'click' && e.label === spec.click);
    return ((spec.last ? cs.at(-1) : cs[0]) ?? fail()).t;
  }
  return fail();
}
const EASE = 0.7;
const resolved = [];
for (const m of config.v2.camera || []) {
  try {
    // A click recorded by director.click when the take has it, else the fallback event.
    let at = m.at;
    let offset = m.offset ?? 0;
    if (m.fallback) {
      try {
        when(m.at, m.what);
      } catch {
        at = m.fallback;
        offset = m.fallbackOffset ?? offset;
      }
    }
    const start = when(at, m.what) + offset;
    let end = m.until ? when(m.until, m.what) + (m.untilOffset ?? 0) : start + EASE + (m.hold ?? 2) + EASE;
    // A click target recorded by director.click gives the point when cx/cy are not set.
    let { cx, cy } = m;
    if (at.click && (m.aimAtClick || cx == null || cy == null)) {
      const c = events.find((e) => e.type === 'click' && e.label === at.click);
      if (c?.box) {
        cx = (c.box.x + c.box.width / 2) * (c.scale ?? 1.5);
        cy = (c.box.y + c.box.height / 2) * (c.scale ?? 1.5);
      }
    }
    if (cx == null || cy == null) throw new Error(`config.v2.camera (${m.what}): no cx/cy`);
    if (end - start < 2 * EASE + 0.3) end = start + 2 * EASE + 0.3;
    // Not over a card or a still page that is already zoomed (the API JSON).
    const clash = [...edit.cards, ...edit.zoomLabels].find((c) => start < c.end && end > c.start);
    if (clash) {
      console.log(`! camera "${m.what}" overlaps ${clash.kind ? `the ${clash.kind} card` : 'a zoomed page'}: left out`);
      continue;
    }
    resolved.push({ what: m.what, start: +start.toFixed(3), end: +end.toFixed(3), cx, cy, scale: m.scale ?? 1.35, ease: EASE });
  } catch (err) {
    console.log(`! ${err.message}: left out`);
  }
}
for (let k = 1; k < resolved.length; k++) if (resolved[k].start < resolved[k - 1].end) console.log(`! camera "${resolved[k].what}" starts before "${resolved[k - 1].what}" ends`);
for (const m of resolved) console.log(`  zoom ×${m.scale} on ${m.what}: ${m.start.toFixed(1)}–${m.end.toFixed(1)} s`);

// ------------------------------------------------------------------ the project

const PROJECT = ensureDir(path.join(WORK, DRAFT ? 'v2-draft' : 'v2'));
const A = ensureDir(path.join(PROJECT, 'assets'));
ensureDir(path.join(A, 'fonts'));
for (const f of fs.readdirSync(path.join(HERE, 'assets/fonts'))) fs.copyFileSync(path.join(HERE, 'assets/fonts', f), path.join(A, 'fonts', f));
fs.copyFileSync(path.join(HERE, 'node_modules/gsap/dist/gsap.min.js'), path.join(A, 'gsap.min.js'));

// The footage of [FROM, TO] (the page only, no band, no captions) and its voice-over, trimmed to the window.
const span = ['-ss', FROM.toFixed(3), '-t', (TO - FROM).toFixed(3)];
const footage = path.join(A, 'footage.mp4');
const stamp = `${edit.take} ${FROM} ${TO} ${fs.statSync(edit.frames).mtimeMs}`;
const stampFile = `${footage}.src`;
if (!fs.existsSync(footage) || !fs.existsSync(stampFile) || fs.readFileSync(stampFile, 'utf8') !== stamp) {
  console.log(`  footage ${FROM}–${TO} s …`);
  await ffmpeg(['-f', 'concat', '-safe', '0', '-i', edit.frames, ...span, '-vf', 'scale=1920:936:flags=lanczos,fps=30,format=yuv420p', '-r', '30', '-c:v', 'libx264', '-preset', DRAFT ? 'veryfast' : 'medium', '-crf', DRAFT ? '22' : '15', '-g', '30', '-an', footage]);
  fs.writeFileSync(stampFile, stamp);
}
await ffmpeg(['-i', edit.narration, ...span, '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2', path.join(A, 'narration.wav')]);

const v2 = { ...config.v2, resolvedCamera: resolved };
const html = v2Html({ config: { ...config, v2 }, edit, from: FROM, to: TO, assets: { footage: 'assets/footage.mp4', narration: 'assets/narration.wav', gsap: 'assets/gsap.min.js', fonts: 'assets/fonts' } });
fs.writeFileSync(path.join(PROJECT, 'index.html'), html);
fs.writeFileSync(path.join(PROJECT, 'hyperframes.json'), JSON.stringify({ paths: { blocks: 'compositions', components: 'compositions/components', assets: 'assets' }, media: { autoProxy: true } }, null, 2));
fs.writeFileSync(path.join(PROJECT, 'meta.json'), JSON.stringify({ id: 'moda-demo-v2', name: 'MODA demo v2' }, null, 2));
console.log(`✔ ${path.relative(HERE, PROJECT)}/index.html (${(TO - FROM).toFixed(1)} s from ${FROM} s; take ${edit.take})`);

// ------------------------------------------------------------------ lint + check (both must pass)

if (hf(['lint', '.']).status !== 0) {
  console.error('✖ hyperframes lint failed');
  process.exit(1);
}
if (hf(['check', '.']).status !== 0) {
  console.error('✖ hyperframes check failed');
  process.exit(1);
}
if (NO_RENDER) process.exit(0);

// ------------------------------------------------------------------ render

const outDir = DRAFT ? ensureDir(path.join(WORK, 'v2-draft', 'out')) : OUT;
const base = DRAFT ? `draft-${Math.round(FROM)}-${Math.round(TO)}` : 'MODA-demo-v2';
const srt = path.join(outDir, `${base}.srt`);
const pad2 = (n) => String(n).padStart(2, '0');
const srtTime = (s) => `${pad2(Math.floor(s / 3600))}:${pad2(Math.floor((s % 3600) / 60))}:${pad2(Math.floor(s % 60))},${String(Math.floor((s % 1) * 1000)).padStart(3, '0')}`;
const cues = edit.cues.filter((c) => c.end > FROM && c.start < TO).map((c) => ({ ...c, start: Math.max(0, c.start - FROM), end: Math.min(TO, c.end) - FROM }));
fs.writeFileSync(srt, cues.map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.text}\n`).join('\n'));

async function render(name, variables) {
  const raw = path.join(PROJECT, `${name}.raw.mp4`);
  const r = hf(['render', '-o', raw, '--fps', '30', '--quality', DRAFT ? 'draft' : 'high', '--workers', String(WORKERS), ...(variables ? ['--variables', JSON.stringify(variables)] : [])]);
  if (r.status !== 0 || !fs.existsSync(raw)) throw new Error(`hyperframes render failed (${name})`);
  // +faststart, metadata, and (clean variant) the soft Vietnamese subtitle track.
  const final = path.join(outDir, `${name}.mp4`);
  const subs = variables?.captions === 'off';
  await ffmpeg([
    '-i', raw, ...(subs ? ['-i', srt] : []),
    '-map', '0:v', '-map', '0:a?', ...(subs ? ['-map', '1:s', '-c:s', 'mov_text', '-metadata:s:s:0', 'language=vie'] : []),
    '-c:v', 'copy', '-c:a', 'copy', '-movflags', '+faststart',
    '-metadata', 'title=MODA: bàn làm việc chung giữa AI và con người chống lừa đảo mạo danh shop',
    '-metadata', `comment=Quay sản phẩm đang chạy thật. ${config.v2.credit} Dữ liệu demo tự tạo. Dựng bằng HyperFrames.`,
    final,
  ]);
  fs.rmSync(raw, { force: true });
  const p = await ffprobe(final);
  const v = p.streams.find((s) => s.codec_type === 'video');
  const a = p.streams.find((s) => s.codec_type === 'audio');
  console.log(`✔ ${path.relative(HERE, final)}: ${Number(p.format.duration).toFixed(2)} s, ${v?.codec_name} ${v?.width}×${v?.height} ${v?.pix_fmt} ${v?.r_frame_rate}, ${a ? `${a.codec_name} ${a.sample_rate} Hz` : 'no audio'}`);
  return final;
}

const main = await render(base);
if (!DRAFT) {
  await render(`${base}-clean`, { captions: 'off' });
  spawnSync(process.execPath, [path.join(HERE, 'check.mjs'), main], { stdio: 'inherit', cwd: HERE });
}
console.log(`  captions: ${path.relative(HERE, srt)}`);
