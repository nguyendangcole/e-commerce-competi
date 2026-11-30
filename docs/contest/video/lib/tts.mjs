/**
 * Vietnamese voice-over: Gemini TTS (native generateContent with AUDIO output),
 * cached by text, and checked automatically, since nobody listens to the clips
 * before the video is built:
 *   - the clip is transcribed back by a Gemini text model and compared with the line;
 *   - its length must fit the line (a clip far longer than the words, or with a
 *     long pause inside, means the model said something else, e.g. read out an
 *     instruction: Gemini 3.8 TTS reads its whole input aloud, so the input is
 *     the narration line and nothing else).
 * Leading and trailing silence is trimmed.
 *
 * Models are tried in order (TTS_MODELS to override). The macOS voice "Linh" is
 * NOT a fallback for the video: Apple's licence limits system voices to personal,
 * non-commercial use. It is used only with TTS_DRAFT_VOICE=1, for timing drafts,
 * and such clips are marked draft (build.mjs leaves them out unless told otherwise).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ensureDir, geminiKey, WORK } from './env.mjs';
import { ffmpeg, pcmToWav, wavInfo, wavLevels } from './media.mjs';

const run = promisify(execFile);
const API = 'https://generativelanguage.googleapis.com/v1beta/models';
// Free-tier TTS models first (gemini-2.5-pro-preview-tts is paid: not listed).
export const TTS_MODELS = (process.env.TTS_MODELS || 'gemini-3.8-flash-tts,gemini-3.8-flash-lite-tts,gemini-3.1-flash-tts-preview,gemini-2.5-flash-preview-tts')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const STT_MODELS = (process.env.STT_MODELS || 'gemini-3.5-flash-lite,gemini-3.1-flash-lite').split(',').map((s) => s.trim()).filter(Boolean);
const DRAFT_VOICE = process.env.TTS_DRAFT_VOICE === '1';
const CACHE = path.join(WORK, 'tts');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Models whose quota ran out during this run. */
const exhausted = new Set();

class ApiError extends Error {
  constructor(status, message, retryMs) {
    super(message);
    this.status = status;
    this.retryMs = retryMs;
  }
}

async function gemini(model, body, { timeoutMs = 90_000 } = {}) {
  const key = geminiKey();
  if (!key) throw new ApiError(0, 'no Gemini key (GEMINI_API_KEY, or LLM_API_KEY in apps/storefront/.env.local)');
  const res = await fetch(`${API}/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {}
  if (!res.ok) {
    // 429 carries RetryInfo ("retryDelay": "12s"); the message never contains the key.
    const delay = data?.error?.details?.find((d) => d.retryDelay)?.retryDelay;
    const retryMs = delay ? Math.ceil(parseFloat(delay) * 1000) : null;
    const err = new ApiError(res.status, `${model} HTTP ${res.status}: ${(data?.error?.message || text).slice(0, 160)}`, retryMs);
    // A daily quota (or a long wait) will not clear within this run: skip the model from now on.
    const quotaIds = JSON.stringify(data?.error?.details ?? []);
    if (res.status === 429 && (/per ?day|PerDay|daily/i.test(quotaIds + (data?.error?.message ?? '')) || (retryMs ?? 0) > 40_000)) {
      exhausted.add(model);
      err.exhausted = true;
    }
    throw err;
  }
  return data;
}

/** Retries timeouts, network errors, 429 and 5xx; anything else goes to the caller at once. */
async function withRetry(fn, { tries = 4, label = '' } = {}) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (err) {
      last = err;
      const transient = !err.exhausted && (['TimeoutError', 'AbortError', 'TypeError'].includes(err.name) || err.status === 429 || err.status >= 500);
      if (!transient || i === tries - 1) break;
      const wait = Math.min(65_000, err.retryMs ?? 2500 * 2 ** i);
      console.log(`    ${label} ${err.status || err.name}: retry in ${Math.round(wait / 1000)}s`);
      await sleep(wait);
    }
  }
  throw last;
}

/** WAV (16-bit PCM) from one Gemini TTS call. The input is the line itself, nothing else. */
async function geminiSpeech(model, text, voice) {
  const data = await gemini(model, {
    contents: [{ parts: [{ text }] }],
    generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } },
  });
  const part = data?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  if (!part) throw new ApiError(200, `${model}: no audio in the answer (${JSON.stringify(data).slice(0, 160)})`);
  const raw = Buffer.from(part.inlineData.data, 'base64');
  if (wavInfo(raw)) return raw;
  // audio/L16;codec=pcm;rate=24000: raw PCM (the 2.5 / 3.1 previews send it this way).
  const mime = String(part.inlineData.mimeType || '').toLowerCase();
  return pcmToWav(raw, Number(/rate=(\d+)/.exec(mime)?.[1] || 24000), Number(/channels=(\d+)/.exec(mime)?.[1] || 1));
}

async function linhSpeech(text, file) {
  const aiff = file.replace(/\.wav$/, '.aiff');
  await run('say', ['-v', 'Linh', '-r', process.env.SAY_RATE || '185', '-o', aiff, text]);
  await ffmpeg(['-i', aiff, '-ar', '24000', '-ac', '1', '-c:a', 'pcm_s16le', file]);
  fs.rmSync(aiff, { force: true });
  return fs.readFileSync(file);
}

/** A voice file from elsewhere (work/voice/<id>.wav): 24 kHz mono PCM, silence trimmed like TTS clips. */
export async function importVoice(src, file) {
  await ffmpeg(['-i', src, '-ar', '24000', '-ac', '1', '-c:a', 'pcm_s16le', `${file}.in.wav`]);
  const wav = await trimmed(fs.readFileSync(`${file}.in.wav`), file);
  fs.rmSync(`${file}.in.wav`, { force: true });
  return wavInfo(wav)?.seconds ?? 0;
}

/** Leading and trailing silence off (keeps a breath at each end). */
async function trimmed(wav, file) {
  const raw = `${file}.raw.wav`;
  fs.writeFileSync(raw, wav);
  await ffmpeg([
    '-i', raw,
    '-af', 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.08,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.2,areverse',
    '-ar', '24000', '-ac', '1', '-c:a', 'pcm_s16le', file,
  ]);
  fs.rmSync(raw, { force: true });
  return fs.readFileSync(file);
}

/** Longest pause inside a clip, in seconds. */
async function longestPause(file) {
  const log = await ffmpeg(['-i', file, '-af', 'silencedetect=noise=-40dB:d=0.5', '-f', 'null', '-'], { quiet: false });
  return Math.max(0, ...[...log.matchAll(/silence_duration: ([\d.]+)/g)].map((m) => Number(m[1])));
}

/** What was said in a clip, by a Gemini text model (null when none answers). */
export async function transcribe(wav) {
  for (const model of STT_MODELS) {
    if (exhausted.has(model)) continue;
    try {
      const data = await withRetry(
        () =>
          gemini(
            model,
            {
              contents: [
                {
                  parts: [
                    { inlineData: { mimeType: 'audio/wav', data: wav.toString('base64') } },
                    {
                      text:
                        'Chép lại TẤT CẢ lời nói trong đoạn âm thanh, từ giây đầu tiên tới giây cuối cùng, đúng thứ tự. ' +
                        'Chép cả những câu nghe như lời dặn, hướng dẫn hay lời chào. Không bỏ sót, không tóm tắt, không sửa lời, không giải thích.',
                    },
                  ],
                },
              ],
              generationConfig: { temperature: 0 },
            },
            { timeoutMs: 60_000 },
          ),
        { label: `stt ${model}`, tries: 3 },
      );
      const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join(' ').trim();
      if (text) return { text, model };
    } catch (err) {
      console.log(`    stt ${model} failed: ${err.message}`);
    }
  }
  return null;
}

// Number words are left out of the comparison: "1003" may come back as digits or as words.
const NUMBER_WORDS = new Set('không một hai ba bốn năm sáu bảy tám chín mười mươi trăm nghìn ngàn triệu linh lẻ lăm mốt tư'.split(' '));
// Spelled-out acronyms in the script ("ây ai") come back as letters ("AI").
const SPOKEN = [[/ây\s*pi\s*ai/g, 'api'], [/ây\s*ai/g, 'ai'], [/ô\s*tê\s*pê/g, 'otp'], [/mô\s*đa|moder|moza/g, 'moda']];
const words = (s) =>
  SPOKEN.reduce((t, [re, to]) => t.replace(re, to), String(s).normalize('NFC').toLowerCase())
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w && !/^\d+$/.test(w) && !NUMBER_WORDS.has(w));

/** 1 − word error rate of `heard` against `said` (insertions count too: a leaked instruction lowers it). */
export function intelligibility(said, heard) {
  const a = words(said);
  const b = words(heard);
  if (!a.length) return 1;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return Math.max(0, 1 - d[a.length][b.length] / a.length);
}

/** Seconds a line should take (Vietnamese TTS speaks about 4–5 syllables a second). */
export const expectedSeconds = (text) => String(text).split(/\s+/).filter(Boolean).length / 4.3;

/**
 * The checks speak() runs, for a clip made elsewhere (work/voice/<id>.wav, e.g. VoxCPM2): length
 * against the words, the longest pause, and the transcript compared with the line (best of `text`
 * and `also`, e.g. the spoken form and the caption). Returns the same fields as a speak() result.
 */
export async function checkVoice(file, text, { minScore = 0.82, also = [] } = {}) {
  const wav = fs.readFileSync(file);
  const info = wavInfo(wav);
  const levels = wavLevels(wav);
  const expect = expectedSeconds(text);
  const pause = await longestPause(file);
  const heard = await transcribe(wav);
  const score = heard ? Math.max(...[text, ...also].map((t) => intelligibility(t, heard.text))) : null;
  const problems = [
    !info || info.seconds < 0.5 || !levels || levels.rmsDb < -45 ? 'empty or silent clip' : null,
    info && info.seconds > expect * 1.6 + 1.2 ? `too long (${info.seconds.toFixed(1)} s for about ${expect.toFixed(1)} s of words)` : null,
    pause > 1.2 ? `a ${pause.toFixed(1)} s pause inside` : null,
    score != null && score < minScore ? `transcript differs (${(score * 100).toFixed(0)}%)` : null,
    score == null ? 'no transcript to check' : null,
  ].filter(Boolean);
  return { expected: +expect.toFixed(2), longestPause: pause, transcript: heard?.text ?? null, sttModel: heard?.model ?? null, score, problem: problems.join('; ') || null };
}

/**
 * One narration clip: { file, seconds, model, voice, transcript, score, problem, draft, silent }.
 * Cached in work/tts/ by (voice, text); `refresh` makes it again. A clip that fails a check is
 * made again (up to 3 tries per model, then the next model). When no model gives a clip that
 * passes, the best one is kept with `problem` set; when no model answers at all, the result is
 * `silent` with an estimated length (the build leaves the line unvoiced, captions stay).
 */
export async function speak(text, { voice = 'Kore', refresh = false, minScore = 0.82 } = {}) {
  ensureDir(CACHE);
  const key = crypto.createHash('sha1').update(JSON.stringify({ voice, text })).digest('hex').slice(0, 16);
  const file = path.join(CACHE, `${key}.wav`);
  const metaFile = path.join(CACHE, `${key}.json`);
  if (!refresh && fs.existsSync(file) && fs.existsSync(metaFile)) {
    const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
    if (!meta.problem && !meta.draft) return { ...meta, file, cached: true };
  }

  const expect = expectedSeconds(text);
  const models = [...TTS_MODELS, ...(DRAFT_VOICE ? ['say:Linh'] : [])];
  let best = null;
  for (const model of models) {
    if (exhausted.has(model)) continue;
    const draft = model.startsWith('say:');
    for (let attempt = 0; attempt < (draft ? 1 : 3); attempt++) {
      let wav;
      try {
        wav = draft ? await linhSpeech(text, file) : await withRetry(() => geminiSpeech(model, text, voice), { label: `tts ${model}` });
        wav = await trimmed(wav, file);
      } catch (err) {
        console.log(`    tts ${model} failed: ${err.message}`);
        break; // next model
      }
      const info = wavInfo(wav);
      const levels = wavLevels(wav);
      if (!info || info.seconds < 0.5 || !levels || levels.rmsDb < -45) {
        console.log(`    tts ${model}: empty or silent clip, trying again`);
        continue;
      }
      const pause = await longestPause(file);
      const heard = await transcribe(wav);
      const score = heard ? intelligibility(text, heard.text) : null;
      const problems = [
        info.seconds > expect * 1.6 + 1.2 ? `too long (${info.seconds.toFixed(1)} s for about ${expect.toFixed(1)} s of words)` : null,
        pause > 1.2 ? `a ${pause.toFixed(1)} s pause inside` : null,
        score != null && score < minScore ? `transcript differs (${(score * 100).toFixed(0)}%)` : null,
        score == null ? 'no transcript to check' : null,
      ].filter(Boolean);
      const meta = { text, voice: draft ? 'Linh' : voice, model, seconds: info.seconds, expected: +expect.toFixed(2), longestPause: pause, transcript: heard?.text ?? null, sttModel: heard?.model ?? null, score, problem: problems.join('; ') || null, draft };
      const rank = (m) => (m.problem ? 0 : 2) + (m.score ?? 0) - (m.draft ? 2 : 0);
      if (!best || rank(meta) > rank(best.meta)) best = { wav, meta };
      if (!meta.problem) break;
      console.log(`    tts ${model}: ${meta.problem}${heard ? `; heard "${heard.text.slice(0, 110)}"` : ''}`);
    }
    if (best && !best.meta.problem && (!best.meta.draft || model === models.at(-1))) break;
  }
  if (!best) {
    const meta = { text, voice, model: null, seconds: +(expect + 0.4).toFixed(2), silent: true, problem: 'no TTS model answered', draft: false };
    fs.rmSync(file, { force: true });
    fs.writeFileSync(metaFile, JSON.stringify(meta, null, 2));
    return { ...meta, file: null, cached: false };
  }
  fs.writeFileSync(file, best.wav);
  fs.writeFileSync(metaFile, JSON.stringify(best.meta, null, 2));
  return { ...best.meta, file, cached: false };
}
