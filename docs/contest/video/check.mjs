#!/usr/bin/env node
/**
 * Checks the built video against the contest rules and makes a contact sheet to look at:
 *   - MP4, H.264 yuv420p 1920×1080 30 fps + AAC, at most 3:00, moov atom at the start;
 *   - integrated loudness (about −14 LUFS);
 *   - out/contact-sheet.jpg: one frame every 10 s, with its time.
 *
 *   node check.mjs [out/MODA-demo.mp4]
 * Exit code 1 when a rule fails.
 */
import fs from 'node:fs';
import path from 'node:path';
import { OUT } from './lib/env.mjs';
import { ffmpeg, ffprobe } from './lib/media.mjs';

const file = path.resolve(process.argv[2] || path.join(OUT, 'MODA-demo.mp4'));
let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? '✔' : '✖'} ${label}`);
  if (!ok) failed++;
};

const p = await ffprobe(file);
const v = p.streams.find((s) => s.codec_type === 'video');
const a = p.streams.find((s) => s.codec_type === 'audio');
const seconds = Number(p.format.duration);
check(/mp4/.test(p.format.format_name), `container ${p.format.format_name}`);
check(seconds > 0 && seconds <= 180, `duration ${seconds.toFixed(2)} s (≤ 180)`);
check(v?.codec_name === 'h264' && v.pix_fmt === 'yuv420p', `video ${v?.codec_name} ${v?.profile} ${v?.pix_fmt}`);
check(v?.width === 1920 && v?.height === 1080, `size ${v?.width}×${v?.height}`);
check(v?.r_frame_rate === '30/1', `frame rate ${v?.r_frame_rate}`);
check(a?.codec_name === 'aac', `audio ${a?.codec_name ?? 'none'} ${a?.sample_rate ?? ''} Hz ${a?.channels ?? ''} ch`);
// +faststart: "moov" comes before "mdat".
const head = fs.readFileSync(file).subarray(0, 4 * 1024 * 1024);
const moov = head.indexOf('moov');
const mdat = head.indexOf('mdat');
check(moov >= 0 && (mdat < 0 || moov < mdat), 'moov atom first (+faststart)');
console.log(`  ${(fs.statSync(file).size / 1e6).toFixed(1)} MB`);

if (a) {
  const log = await ffmpeg(['-i', file, '-map', '0:a', '-af', 'ebur128=peak=true', '-f', 'null', '-'], { quiet: false });
  const I = Number(/I:\s+(-?[\d.]+) LUFS/.exec(log.slice(log.lastIndexOf('Summary')))?.[1]);
  const peak = Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(log.slice(log.lastIndexOf('Summary')))?.[1]);
  check(I > -17 && I < -11, `loudness ${I} LUFS integrated, true peak ${peak} dBFS`);
}

// v1 keeps its old name (out/contact-sheet.jpg); any other file gets <name>-contact-sheet.jpg.
const sheet = path.join(path.dirname(file), path.basename(file) === 'MODA-demo.mp4' ? 'contact-sheet.jpg' : `${path.basename(file, path.extname(file))}-contact-sheet.jpg`);
const every = 10;
const n = Math.ceil(seconds / every);
const cols = 4;
await ffmpeg([
  '-i', file,
  '-vf', `fps=1/${every},scale=480:-2,drawtext=fontfile=/System/Library/Fonts/Supplemental/Arial Bold.ttf:text='%{pts\\:hms}':x=8:y=8:fontsize=20:fontcolor=white:box=1:boxcolor=black@0.6:boxborderw=4,tile=${cols}x${Math.ceil(n / cols)}:padding=6:margin=6:color=white`,
  '-frames:v', '1', '-q:v', '3', sheet,
]);
console.log(`  contact sheet: ${path.relative(process.cwd(), sheet)} (${n} frames, one every ${every} s)`);
process.exit(failed ? 1 : 0);
