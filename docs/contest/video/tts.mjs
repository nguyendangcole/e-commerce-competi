#!/usr/bin/env node
/**
 * Makes the voice-over clips for every line in config.mjs and writes
 * work/narration.json (id → clip file, length, transcript check).
 *
 *   node tts.mjs            reuse cached clips (work/tts/)
 *   node tts.mjs --refresh  make every clip again
 *   node tts.mjs --only=brief,loop --refresh
 * A clip in work/voice/<id>.wav (a person, or another TTS such as VoxCPM2; any format
 * ffmpeg reads, named .wav) replaces the TTS clip for that line: VOICE_LABEL=VoxCPM2 node tts.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import config from './config.mjs';
import { ensureDir, WORK } from './lib/env.mjs';
import { checkVoice, importVoice, speak } from './lib/tts.mjs';

const args = process.argv.slice(2);
const refresh = args.includes('--refresh');
const only = (args.find((a) => a.startsWith('--only='))?.slice(7) || '').split(',').filter(Boolean);
ensureDir(WORK);
const human = path.join(WORK, 'voice');
const manifestFile = path.join(WORK, 'narration.json');
const previous = fs.existsSync(manifestFile) ? JSON.parse(fs.readFileSync(manifestFile, 'utf8')) : {};

const out = {};
let total = 0;
for (const [id, line] of Object.entries(config.lines)) {
  const own = path.join(human, `${id}.wav`);
  if (fs.existsSync(own)) {
    // A voice made elsewhere (a person, or another TTS such as VoxCPM2): 24 kHz mono, silence trimmed.
    // VOICE_LABEL names it in work/narration.json and out/build.json (default "external").
    const file = path.join(WORK, 'tts', `voice-${id}.wav`);
    ensureDir(path.dirname(file));
    const seconds = await importVoice(own, file);
    const say = line.say || line.text;
    // The same length, pause and transcript checks as TTS clips. Cached by the source file and the
    // line, so a re-run costs no Gemini calls; VOICE_QA=0 skips them (e.g. when the quota is used up).
    const st = fs.statSync(own);
    const qaKey = JSON.stringify({ size: st.size, mtime: st.mtimeMs, say });
    const qaFile = `${file}.qa.json`;
    let qa = fs.existsSync(qaFile) ? JSON.parse(fs.readFileSync(qaFile, 'utf8')) : null;
    if (qa?.key !== qaKey || qa?.transcript == null) qa = null;
    if (!qa && process.env.VOICE_QA !== '0') {
      qa = { key: qaKey, ...(await checkVoice(file, say, { also: [line.text] })) };
      fs.writeFileSync(qaFile, JSON.stringify(qa, null, 2));
    }
    out[id] = { id, text: line.text, say, file, seconds, model: process.env.VOICE_LABEL || 'external', transcript: qa?.transcript ?? null, score: qa?.score ?? null, problem: qa?.problem ?? null, unchecked: !qa };
  } else if (only.length && !only.includes(id) && previous[id] && fs.existsSync(previous[id].file)) {
    out[id] = previous[id];
  } else {
    const r = await speak(line.say || line.text, { voice: config.voice.name, refresh: refresh && (!only.length || only.includes(id)) });
    out[id] = { id, text: line.text, say: line.say || line.text, file: r.file, seconds: r.seconds, model: r.model, voice: r.voice, transcript: r.transcript, score: r.score, problem: r.problem ?? null, draft: !!r.draft, silent: !!r.silent };
  }
  total += out[id].seconds;
  const o = out[id];
  const flag = o.silent ? '✖ silent' : o.problem ? '! ' + o.problem : o.draft ? '! draft voice (Linh, not for the final video)' : o.unchecked ? '! not checked (VOICE_QA=0)' : '';
  console.log(`${o.problem || o.silent ? '✖' : '✔'} ${id.padEnd(11)} ${o.seconds.toFixed(1).padStart(5)} s  ${o.model ?? '-'}${o.score != null ? `  heard ${(o.score * 100).toFixed(0)}%` : ''}  ${flag}`);
}
fs.writeFileSync(manifestFile, JSON.stringify(out, null, 2));
console.log(`\n${Object.keys(out).length} clips, ${total.toFixed(1)} s of speech (tempo ${config.voice.tempo}). → ${path.relative(process.cwd(), manifestFile)}`);
