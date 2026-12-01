#!/usr/bin/env node
/**
 * The demo video in the v3 look (lib/style-template.mjs, HyperFrames), over a recorded take and
 * its edit (build.mjs --prepare). compose.mjs (v2) and everything v1/v2 wrote to out/ stay as
 * fallbacks.
 *
 *   node compose-style.mjs                      full video → work/style-preview/out/MODA-demo-style.mp4 (+ -clean, .srt)
 *   node compose-style.mjs --final              full video → out/MODA-demo-v3.mp4 (+ -clean, .srt)
 *   node compose-style.mjs --preview            the 31 s style preview → work/style-preview/out/MODA-style-preview.mp4
 *   node compose-style.mjs --no-render          write the project, run hyperframes lint + check only
 *   node compose-style.mjs --only=clean         render only one of the two files (main | clean)
 *   node compose-style.mjs --snap=1,5,12.5      PNG stills at those seconds (composition clock) → <project>/snaps/
 *   node compose-style.mjs --take=work/take-…   (default: the 29/11 11:12 take, by its own path)
 *
 * The time it saves: the cold open adds 4 s, the montage becomes a grid of the four recorded
 * verdict cards in step with its line, and the silent part after it is left out.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import config from './config.mjs';
import { ensureDir, FFMPEG, FFPROBE, HERE, OUT, WORK } from './lib/env.mjs';
import { ffmpeg, ffprobe } from './lib/media.mjs';
import { LAYOUT, styleHtml } from './lib/style-template.mjs';

const args = process.argv.slice(2);
const arg = (name, dflt) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? dflt;
const PREVIEW = args.includes('--preview');
const FINAL = args.includes('--final');
const NO_RENDER = args.includes('--no-render');
const SNAP = arg('snap');
const WORKERS = arg('workers', '2');
const TAKE = path.resolve(arg('take', path.join(WORK, 'take-2026-11-29T11-12-03')));
const edit = JSON.parse(fs.readFileSync(path.join(TAKE, 'build', 'edit.json'), 'utf8'));
const timeline = JSON.parse(fs.readFileSync(path.join(TAKE, 'timeline.json'), 'utf8'));

const PROJECT = ensureDir(path.join(WORK, PREVIEW ? 'style-preview' : 'style-full'));
const A = ensureDir(path.join(PROJECT, 'assets'));
ensureDir(path.join(A, 'fonts'));
ensureDir(path.join(A, 'sfx'));
for (const f of fs.readdirSync(path.join(HERE, 'assets/fonts'))) fs.copyFileSync(path.join(HERE, 'assets/fonts', f), path.join(A, 'fonts', f));
fs.copyFileSync(path.join(HERE, 'node_modules/gsap/dist/gsap.min.js'), path.join(A, 'gsap.min.js'));

// The CLI's own .mjs entry run by this Node: .bin/hyperframes is a .cmd shim on Windows, which spawnSync can't start.
const HF = path.join(HERE, 'node_modules', 'hyperframes', 'bin', 'hyperframes.mjs');
const ENV = {
  ...process.env,
  // The same binaries lib/media.mjs uses (ffmpeg-static, @ffprobe-installer for this platform).
  HYPERFRAMES_FFMPEG_PATH: FFMPEG,
  HYPERFRAMES_FFPROBE_PATH: FFPROBE,
  HYPERFRAMES_NO_TELEMETRY: '1',
  DO_NOT_TRACK: '1',
  HYPERFRAMES_SKIP_SKILLS: '1',
  HYPERFRAMES_NO_CAPTURE_DOTENV: '1',
};
const hf = (cmdArgs) => spawnSync(process.execPath, [HF, ...cmdArgs], { cwd: PROJECT, env: ENV, stdio: 'inherit' });
const fail = (msg) => { throw new Error(`${msg} (take ${edit.take})`); };

// ------------------------------------------------------------------ events of the take (take clock)

const events = edit.events;
const find = (pred, what) => events.find(pred) ?? fail(`no ${what}`);
const findLast = (pred) => events.filter(pred).at(-1);
const line = (id, part) => edit.placements.find((p) => p.id === id && (!part || p.part === part)) ?? fail(`no line ${id}`);
const lineEnd = (id) => edit.placements.filter((p) => p.id === id).at(-1).end;
const cameras = events.filter((e) => e.type === 'camera').sort((a, b) => a.t - b.t);
const camAt = (page, after = 0) => cameras.find((e) => e.page === page && e.t >= after) ?? fail(`no camera on ${page} after ${after}`);
const click = (label) => events.find((e) => e.type === 'click' && e.label === label);
/** Centre of a recorded click in footage px (takes from 30/11 on), else the fallback. */
const clickPoint = (label, fallback) => {
  const c = click(label);
  if (!c?.box) return fallback;
  const s = c.scale ?? timeline.scale ?? 1.5;
  return { cx: (c.box.x + c.box.width / 2) * s, cy: (c.box.y + c.box.height / 2) * s, box: c.box, s };
};
/** When a word is said: by its place in the captions of [from, to]. */
function wordTime(word, from = 0, to = Infinity) {
  for (const c of edit.cues) {
    if (c.end < from || c.start > to) continue;
    const i = c.text.indexOf(word);
    if (i >= 0) return c.start + (i / c.text.length) * (c.end - c.start) - 0.1;
  }
  return fail(`"${word}" is not in the captions between ${from} and ${to}`);
}

const send = find((e) => e.type === 'wait' && e.label === 'verify', 'verify wait').t;
const askHuman = line('askHuman');
const staffCam = camAt('staff', askHuman.start).t;
const montage = line('montage');
const montageEnd = Math.max(...edit.cues.filter((c) => c.start >= montage.start - 0.05 && c.start < montage.end).map((c) => c.end));
const handoffShopper = cameras.filter((e) => e.page === 'shopper' && e.t <= askHuman.start + 0.05).at(-1);

// ------------------------------------------------------------------ the windows of the take on the video's clock

const COLD = 4.0;
const segs = [];
if (PREVIEW) {
  const briefCue = edit.cues.find((c) => c.start >= line('brief').start - 0.05);
  segs.push({ id: 'a', from: 0, to: send + 1.4, voiceTo: send - 0.02, fadeOut: 0.25 });
  segs.push({ id: 'b', from: Math.max(askHuman.start - 0.45, handoffShopper.t + 0.04), to: briefCue.end + 0.1, voiceTo: briefCue.end + 0.05, fadeOut: 0.25 });
} else {
  segs.push({ id: 'a', from: 0, to: montageEnd + 0.3 });
  const bFrom = Math.max(askHuman.start - 0.45, handoffShopper.t + 0.04);
  // The decoy chat has no voice between "Kẻ gian sốt ruột…" and "Số tài khoản…": that part runs
  // faster (with its own "tua nhanh" badge) so the silence stays under about 6 s.
  const chatEnd = lineEnd('decoyChat');
  const evidence = line('evidence');
  const backToStaff = cameras.find((e) => e.page === 'staff' && e.t > chatEnd && e.t <= evidence.start + 0.05);
  const gapFrom = chatEnd + 0.4;
  const gapTo = Math.min(evidence.start, backToStaff?.t ?? evidence.start) - 0.35;
  const len = gapTo - gapFrom;
  const rate = len > 5 ? Math.ceil((len / (6 - (gapFrom - chatEnd) - (evidence.start - gapTo) - 0.3)) * 10) / 10 : 1;
  if (rate > 1.05) {
    segs.push({ id: 'b', from: bFrom, to: gapFrom });
    segs.push({ id: 'c', from: gapFrom, to: gapTo, rate, noVoice: true });
    segs.push({ id: 'd', from: gapTo, to: edit.seconds });
  } else segs.push({ id: 'b', from: bFrom, to: edit.seconds });
}
let at = COLD;
for (const s of segs) {
  s.rate ??= 1;
  s.at = at;
  s.voiceTo ??= s.to;
  at += (s.to - s.from) / s.rate;
}
const DUR = at;
const segOf = (t) => segs.find((x) => t >= x.from - 1e-6 && t <= x.to + 1e-6);
const inSegs = (t) => !!segOf(t);
/** Take time → composition time. */
const C = (t) => {
  const s = segOf(t) ?? fail(`take time ${t.toFixed(2)} is outside the windows`);
  return +(s.at + (t - s.from) / s.rate).toFixed(3);
};
const [segA, segB] = segs;

// Footage and voice of each window.
const stampOf = (s) => `${edit.take} ${s.from} ${s.to} ×${s.rate} ${fs.statSync(edit.frames).mtimeMs}`;
for (const s of segs) {
  const f = path.join(A, `foot-${s.id}.mp4`);
  if (!fs.existsSync(f) || !fs.existsSync(`${f}.src`) || fs.readFileSync(`${f}.src`, 'utf8') !== stampOf(s)) {
    console.log(`  footage ${s.id}: ${s.from.toFixed(2)}–${s.to.toFixed(2)} s of the take …`);
    const span = s.rate === 1
      ? ['-ss', s.from.toFixed(3), '-t', (s.to - s.from).toFixed(3), '-vf', 'scale=1920:936:flags=lanczos,fps=30,format=yuv420p']
      : ['-vf', `trim=start=${s.from.toFixed(3)}:end=${s.to.toFixed(3)},setpts=(PTS-STARTPTS)/${s.rate},scale=1920:936:flags=lanczos,fps=30,format=yuv420p`];
    await ffmpeg(['-f', 'concat', '-safe', '0', '-i', edit.frames, ...span, '-r', '30', '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-g', '30', '-an', f]);
    fs.writeFileSync(`${f}.src`, stampOf(s));
  }
  if (s.noVoice) continue;
  await ffmpeg(['-i', edit.narration, '-ss', s.from.toFixed(3), '-t', (s.voiceTo - s.from).toFixed(3), '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2', path.join(A, `voice-${s.id}.wav`)]);
}

// Stills: the frame on screen at a take time, straight from the take's frames.
const frameList = fs.readFileSync(edit.frames, 'utf8').split('\n');
function frameAt(t) {
  let clock = 0;
  let file = null;
  for (const l of frameList) {
    if (l.startsWith('file ')) file = l.slice(6, -1);
    else if (l.startsWith('duration ')) {
      const dd = Number(l.slice(9));
      if (t < clock + dd) return file;
      clock += dd;
    }
  }
  return file;
}
const pageOf = (file) => /[\\/](?:frames|build)[\\/]([^\\/]+)[\\/]/.exec(file)?.[1]; // \ in Windows paths
async function still(name, t, { page, crop } = {}) {
  const src = frameAt(t);
  if (page && pageOf(src) !== page) fail(`still ${name} at ${t.toFixed(2)} s is on ${pageOf(src)}, not ${page}`);
  const out = path.join(A, `${name}.jpg`);
  if (crop) await ffmpeg(['-i', src, '-vf', `scale=1920:936,crop=${crop[2]}:${crop[3]}:${crop[0]}:${crop[1]}`, '-q:v', '2', out]); // crop=w:h:x:y
  else await ffmpeg(['-i', src, '-vf', 'scale=1920:936', '-q:v', '2', out]);
  return `assets/${name}.jpg`;
}

// ------------------------------------------------------------------ sound effects (generated, no third-party audio)

const SFX = {
  buzz: ["aevalsrc=exprs='0.7*sin(2*PI*165*t)*(0.55+0.45*sin(2*PI*28*t))*lt(mod(t\\,0.26)\\,0.17)':s=48000:d=0.5", 'lowpass=f=1100,afade=t=out:st=0.4:d=0.1'],
  ting: ["aevalsrc=exprs='0.42*sin(2*PI*1318.5*t)*exp(-6*t)+0.2*sin(2*PI*2637*t)*exp(-9*t)+gt(t\\,0.11)*(0.4*sin(2*PI*1760*(t-0.11))*exp(-5*(t-0.11))+0.16*sin(2*PI*3520*(t-0.11))*exp(-8*(t-0.11)))':s=48000:d=1.1", 'afade=t=out:st=0.9:d=0.2'],
  whoosh: ['anoisesrc=d=0.6:c=pink:a=0.8:seed=11', 'highpass=f=320,lowpass=f=3400,afade=t=in:d=0.27:curve=qsin,afade=t=out:st=0.27:d=0.33:curve=qsin'],
  pop: ["aevalsrc=exprs='0.6*sin(2*PI*(420*t+900*t*t))*exp(-26*t)':s=48000:d=0.2", 'afade=t=out:st=0.17:d=0.03'],
  thud: ["aevalsrc=exprs='0.9*sin(2*PI*(110*t-30*t*t))*exp(-6.5*t)':s=48000:d=0.7", 'lowpass=f=420,afade=t=out:st=0.6:d=0.1'],
};
const sfxDur = {};
for (const [name, [src, filt]] of Object.entries(SFX)) {
  const f = path.join(A, 'sfx', `${name}.wav`);
  if (!fs.existsSync(f)) await ffmpeg(['-f', 'lavfi', '-i', src, '-af', `${filt},aformat=sample_fmts=s16:channel_layouts=stereo`, '-ar', '48000', '-c:a', 'pcm_s16le', f]);
  sfxDur[name] = Number((await ffprobe(f)).format.duration);
}

// ------------------------------------------------------------------ the opening

const receive = line('receive');
const tags = [
  { id: 'brand', word: 'tự xưng', match: 'MODA thông báo', icon: 'shield', text: 'Tự xưng là MODA' },
  { id: 'order', word: 'đơn #1003', match: 'đơn #1003 của quý khách bị lỗi kho', icon: 'box', text: 'Đơn #1003 “bị lỗi kho”' },
  { id: 'link', word: 'bấm link', match: 'bấm bit.ly/moda-hoantien', icon: 'link', text: 'Bấm link để “hoàn 450.000đ”' },
  { id: 'otp', word: 'đọc mã OTP', match: 'đọc mã OTP cho nhân viên', icon: 'lock', text: 'Đọc mã OTP cho “nhân viên”' },
].map((g) => ({ ...g, t: C(wordTime(g.word, receive.start - 0.05, receive.end + 0.4)) }));

const TK = {
  titleOut: edit.cards.find((c) => c.kind === 'title').end - 0.15,
  winIn: send - 0.95,
  fly: send - 0.6,
  expand: send + 0.05,
};
const t = {
  titleIn: COLD + 0.1,
  titleOut: C(TK.titleOut),
  winIn: C(TK.winIn),
  fly: C(TK.fly),
  expand: C(TK.expand),
};

// ------------------------------------------------------------------ "AI tách lời khẳng định" (full video)

/** What each fixed rule found, short, grouped by the source it checks (lib/verify/rules.ts). */
const RULES = {
  order_contradiction: ['order', 'không khớp hồ sơ đơn hàng', false],
  order_matches: ['order', 'khớp hồ sơ đơn hàng', true],
  short_link: ['channel', 'link rút gọn', false],
  unofficial_link: ['channel', 'link không phải của shop', false],
  lookalike_link: ['channel', 'tên miền giả', false],
  bank_link: ['channel', 'ngân hàng không gửi link', false],
  unofficial_phone: ['channel', 'số không phải của shop', false],
  partner_link: ['channel', 'kênh của đối tác chính thức', true],
  asks_otp: ['policy', 'shop không bao giờ hỏi OTP', false],
  asks_credentials: ['policy', 'shop không hỏi mật khẩu, PIN', false],
  transfer_request: ['policy', 'shop không đòi chuyển tiền qua tin nhắn', false],
  fee_first: ['policy', 'không đòi phí trước', false],
  asks_install_app: ['policy', 'không bắt cài ứng dụng', false],
  reported_account: ['policy', 'tài khoản đã bị báo cáo', false],
};
let claims = null;
if (!PREVIEW) {
  const v = find((e) => e.type === 'mark' && e.name === 'verdict' && e.who === 'shopper', 'first verdict');
  const story = config.story.text;
  const pick = (re) => re.exec(story)?.[0];
  const chipFor = {
    order_contradiction: pick(/đơn #\d+/i)?.replace(/^đ/, 'Đ'),
    order_matches: pick(/đơn #\d+/i)?.replace(/^đ/, 'Đ'),
    short_link: pick(/\b[\w-]+\.(?:ly|gl|gd|co|io|to|me)\/[\w-]+/i),
    unofficial_phone: (() => { const p = pick(/0\d{2,3} \d{3} \d{3}/); return p ? `Hotline ${p}` : null; })(),
    asks_otp: /OTP/.test(story) ? 'Đọc mã OTP' : null,
    urgency: pick(/trong \d+ (?:phút|giờ)/i)?.replace(/^t/, 'T'),
  };
  const chips = ['order_contradiction', 'order_matches', 'short_link', 'unofficial_phone', 'asks_otp', 'urgency'].filter((r) => v.rules.includes(r)).map((r) => chipFor[r]).filter(Boolean);
  const SOURCES = [
    { key: 'order', name: 'Đơn hàng thật', icon: 'box', word: 'đơn hàng thật' },
    { key: 'channel', name: 'Kênh liên hệ chính thức', icon: 'phone', word: 'kênh liên hệ' },
    { key: 'policy', name: 'Chính sách của shop', icon: 'book', word: 'chính sách' },
  ];
  const paste = line('paste');
  const sources = SOURCES.map((s) => {
    const found = v.rules.map((r) => RULES[r]).filter((x) => x && x[0] === s.key);
    const bad = found.filter((x) => !x[2]);
    const text = (bad.length ? bad : found).map((x) => x[1]).slice(0, 2).join(' · ');
    return { name: s.name, icon: s.icon, ok: found.length > 0 && bad.length === 0, result: text ? text[0].toUpperCase() + text.slice(1) : 'không có gì để đối chiếu', t: C(wordTime(s.word, paste.start, paste.end + 0.5)) };
  });
  claims = {
    in: t.expand + 0.35,
    chipsT: C(wordTime('tách ra', paste.start, paste.end)),
    h2: C(wordTime('quy tắc cố định', paste.start, paste.end)),
    chips, sources,
    out: C(line('verdict').start) - 0.1,
  };
}

// ------------------------------------------------------------------ the montage as a grid (full video)

let grid = null;
if (!PREVIEW) {
  const LABELS = {
    'scam-leaked-order-1017': ['Biết đúng mã đơn, vẫn đòi OTP', 'tin biết đúng'],
    'scam-redelivery-fee-1015': ['Giả hãng giao hàng đòi phí giao lại', 'giả hãng giao hàng'],
    'scam-bank-biometric': ['Giả ngân hàng bắt cài ứng dụng', 'giả ngân hàng'],
    'legit-shipper-call-1015': ['Tin thật của hãng giao hàng', 'tin thật'],
  };
  const verdicts = events.filter((e) => e.type === 'mark' && e.name === 'verdict' && e.who === 'shopper2' && e.t > montage.start && e.t < askHuman.start).sort((a, b) => a.t - b.t);
  if (verdicts.length !== config.montage.length) fail(`montage: ${verdicts.length} verdicts for ${config.montage.length} samples`);
  const gIn = Math.min(C(montage.start) - 0.15, C(camAt('shopper2', montage.start - 2).t) - 0.25);
  const cells = [];
  let prev = gIn + 0.3;
  for (const [i, id] of config.montage.entries()) {
    const [label, word] = LABELS[id] ?? [`Tin mẫu ${i + 1}`, null];
    const img = await still(`verdict-${i}`, verdicts[i].t + 0.8, { page: 'shopper2', crop: LAYOUT.grid.crop });
    const said = word ? C(wordTime(word, montage.start - 0.05, montageEnd + 0.1)) : prev + 1.5;
    const ct = Math.max(prev, said);
    cells.push({ img, label, verdict: verdicts[i].verdict === 'scam' ? 'scam' : 'consistent', t: +ct.toFixed(3), stampT: +(ct + 0.5).toFixed(3) });
    prev = ct + 0.6;
  }
  grid = { in: +gIn.toFixed(3), out: +(C(segA.to) - 0.4).toFixed(3), cells, title: `${config.montage.length} tin mẫu, kiểm tra lần lượt`, sub: 'Ảnh chụp kết quả thật của sản phẩm · đã bỏ thời gian chờ AI giữa các tin' };
}

// ------------------------------------------------------------------ hand-over to staff (both)

const TKd = { duoIn: staffCam - 0.7, ticket: staffCam - 0.03, land: staffCam + 0.62, expandB: staffCam + 0.85 };
TKd.end = TKd.expandB + 0.56;
const btn = clickPoint('ask-human', { cx: 686, cy: 300 }); // "Đã báo nhân viên" in this take
const openChat = clickPoint('open-chat', null);
const rowBox = openChat ? [openChat.cx - 235, openChat.cy - 55, 470, 110] : [20, 240, 470, 110]; // the first row of "Khách cần người"
const duo = {
  in: C(TKd.duoIn), ticketT: C(TKd.ticket), end: C(TKd.end),
  btn: { cx: btn.cx, cy: btn.cy },
  row: { box: rowBox, cx: rowBox[0] + 235, cy: rowBox[1] + 55 },
  stills: { left: await still('still-left', TKd.duoIn, { page: 'shopper' }), right: await still('still-right', TKd.end, { page: 'staff' }) },
};
Object.assign(t, { duoIn: duo.in, ticket: duo.ticketT, land: C(TKd.land), expandB: C(TKd.expandB), duoEnd: duo.end });

// ------------------------------------------------------------------ camera moves (v2's, plus "Giao cho mồi nhử")

function when(spec, what) {
  if (spec.line) {
    const ps = edit.placements.filter((p) => p.id === spec.line && (!spec.part || p.part === spec.part));
    if (!ps.length) fail(`camera ${what}: no line ${spec.line}`);
    return spec.edge === 'end' ? ps.at(-1).end : ps[0].start;
  }
  if (spec.wait) {
    const ws = events.filter((e) => e.type === 'wait' && e.label === spec.wait);
    const e = (spec.last ? ws.at(-1) : ws[0]) ?? fail(`camera ${what}: no wait ${spec.wait}`);
    return spec.edge === 'end' ? e.t1 : e.t;
  }
  if (spec.camera) return (cameras.find((e) => e.page === spec.camera) ?? fail(`camera ${what}: no page ${spec.camera}`)).t;
  if (spec.mark) {
    const ms = events.filter((e) => e.type === 'mark' && e.name === spec.mark && Object.entries(spec).every(([k, v]) => ['mark', 'first', 'last', 'edge'].includes(k) || e[k] === v));
    return ((spec.first ? ms[0] : ms.at(-1)) ?? fail(`camera ${what}: no mark ${spec.mark}`)).t;
  }
  if (spec.click) return (click(spec.click) ?? fail(`camera ${what}: no click ${spec.click}`)).t;
  return fail(`camera ${what}: bad spec`);
}
const handWait = events.find((e) => e.type === 'wait' && e.label === 'hand to decoy');
const cameraSpecs = [
  ...config.v2.camera,
  ...(handWait ? [{ what: 'nút "Giao cho mồi nhử"', at: { click: 'hand-to-decoy' }, offset: -1.2, fallback: { wait: 'hand to decoy' }, fallbackOffset: -1.5, hold: 1.4, cx: 1583, cy: 152, scale: 1.6 }] : []),
];
const EASE = 0.7;
const zooms = [];
const busy = []; // composition windows where the window is not full on the stage
for (const m of cameraSpecs) {
  try {
    let atSpec = m.at;
    let offset = m.offset ?? 0;
    if (m.fallback && !(atSpec.click && click(atSpec.click))) {
      if (atSpec.click) { atSpec = m.fallback; offset = m.fallbackOffset ?? offset; }
    }
    let start = when(atSpec, m.what) + offset;
    let end = m.until ? when(m.until, m.what) + (m.untilOffset ?? 0) : start + EASE + (m.hold ?? 2) + EASE;
    let { cx, cy } = m;
    if (atSpec.click) {
      const p = clickPoint(atSpec.click, null);
      if (p && (m.aimAtClick || cx == null || cy == null)) ({ cx, cy } = p);
    }
    if (!inSegs(start) || !inSegs(end) || segOf(start) !== segOf(end)) { console.log(`  zoom "${m.what}" is outside the windows: left out`); continue; }
    zooms.push({ what: m.what, start: C(start), end: C(end), cx, cy, scale: m.scale ?? 1.35 });
  } catch (err) {
    console.log(`! ${err.message}: left out`);
  }
}

// ------------------------------------------------------------------ the rest of the story (full video)

let owner = null;
let cast = null;
let iris = null;
let loopFx = null;
let end = null;
const pushes = [];
if (!PREVIEW) {
  // Who holds the conversation, after "Nhận chat".
  const takeOver = line('takeOver');
  const zTake = zooms.find((z) => /Nhận chat/.test(z.what));
  owner = { in: +Math.max(C(wordTime('im lặng', takeOver.start, takeOver.end)), (zTake?.end ?? 0) + 0.1).toFixed(3), out: C(lineEnd('takeOver')) };

  // ②→③: the cast, then the iris into the scammer's channel.
  const decoyStart = line('decoyStart');
  const scamCam = camAt('scam', decoyStart.start).t;
  cast = { in: C(wordTime('Cô Tư là', decoyStart.start, decoyStart.end + 1)), scamT: C(wordTime('thành viên', decoyStart.start, decoyStart.end + 1)), out: C(scamCam) + 1.9 };
  iris = { t: C(scamCam), img: await still('still-iris', scamCam - 0.05, { page: 'staff' }) };

  // ③→④: the account into the warning list, the loop closes.
  const evidenceEnd = lineEnd('evidence');
  const loop1 = line('loop', 1);
  const m = /STK ([\d ]+?) ([A-Za-zÀ-ỹ ]+?), tên ([A-Z][A-Z ]*[A-Z])\b/.exec(config.scammer.join(' '));
  const acct = config.scamAccount.replace(/(\d{4})(?=\d)/g, '$1 ');
  loopFx = { in: C(evidenceEnd) - 0.55, chip: C(evidenceEnd) - 0.2, close: C(loop1.start) + 0.2, out: C(loop1.end) + 0.3, account: `STK ${acct}`, accountSub: m ? `${m[2].trim()} · ${m[3].trim()}` : 'tài khoản nhận tiền của kẻ gian' };
  loopFx.in = +loopFx.in.toFixed(3);
  loopFx.chip = +loopFx.chip.toFixed(3);

  end = { start: C(edit.cards.find((c) => c.kind === 'end').start) };

  // Page switches with no designed transition get a push.
  const designed = [staffCam, scamCam, ...cameras.filter((e) => e.page === 'card' || (e.t >= montage.start - 2 && e.t <= askHuman.start + 0.1)).map((e) => e.t)];
  for (let k = 1; k < cameras.length; k++) {
    const e = cameras[k];
    if (e.page === cameras[k - 1].page || e.t < segB.from + 0.5 || !inSegs(e.t) || !inSegs(e.t - 0.05)) continue;
    if (designed.some((x) => Math.abs(x - e.t) < 0.3)) continue;
    const c = C(e.t);
    if (c > loopFx.in - 0.2 && c < loopFx.out + 0.2) continue;
    pushes.push({ t: c, img: await still(`push-${pushes.length}`, e.t - 0.05) });
  }
}

// Zooms never run while the window is moving or covered.
const covers = [
  ...(claims ? [[t.expand, claims.out + 0.75]] : []),
  ...(grid ? [[grid.in, segB.at + 0.6]] : []),
  [duo.in, duo.end],
  ...pushes.map((p) => [p.t, p.t + 0.65]),
  ...(iris ? [[iris.t, iris.t + 0.9]] : []),
  ...(loopFx ? [[loopFx.in, loopFx.out]] : []),
  ...(end ? [[end.start, DUR]] : []),
];
for (const z of zooms) {
  const c = covers.find(([a, b]) => z.start < b && z.end > a);
  if (c && z.start < c[1] && z.start >= c[0]) z.start = +(c[1] + 0.05).toFixed(3);
}
for (let k = zooms.length - 1; k >= 0; k--) {
  const z = zooms[k];
  if (z.end - z.start < 2 * EASE + 0.3 || covers.some(([a, b]) => z.start < b && z.end > a)) { console.log(`  zoom "${z.what}" clashes with a transition: left out`); zooms.splice(k, 1); }
}
for (const z of zooms) console.log(`  zoom ×${z.scale} on ${z.what}: ${z.start.toFixed(1)}–${z.end.toFixed(1)} s`);

// ------------------------------------------------------------------ band: captions, acts, who is acting; labels

const mapItems = (items) => items
  .flatMap((x) => {
    const parts = segs.filter((s) => x.end > s.from && x.start < s.voiceTo).map((s) => ({ ...x, start: C(Math.max(s.from, x.start)), end: C(Math.min(s.voiceTo, x.end, s.to)) }));
    const joined = [];
    for (const p of parts) {
      const last = joined.at(-1);
      if (last && p.start - last.end < 0.02) last.end = p.end;
      else joined.push(p);
    }
    return joined;
  })
  .filter((x) => x.end - x.start > 0.3);
const cues = mapItems(edit.cues);
const notes = mapItems(edit.notes);
// Badges: the build's own fast-forwards, except inside a window this script speeds up, which gets one badge.
const fastSegs = segs.filter((s) => s.rate > 1);
const fast = [
  ...mapItems(edit.fast.filter((f) => !fastSegs.some((s) => f.end > s.from && f.start < s.to))),
  ...fastSegs.map((s) => {
    const inner = edit.fast.filter((f) => f.end > s.from && f.start < s.to).map((f) => Number(/×(\d+)/.exec(f.text)?.[1] || 1));
    const max = inner.length ? Math.round(Math.max(...inner) * s.rate) : null;
    const r = String(s.rate).replace('.', ',');
    return { start: s.at, end: +(s.at + (s.to - s.from) / s.rate).toFixed(3), text: `»» tua nhanh ×${r}${max ? ` · lúc chờ AI ×${max}` : ''}` };
  }),
].sort((a, b) => a.start - b.start);
const zlabels = mapItems(edit.zoomLabels);

const actIdx = (text) => Object.values(config.scenes).indexOf(text);
const labels = Object.values(config.scenes).map((s) => s.replace(/^\S+\s/, '').split(':')[0]);
const firstAct = edit.scenes.find((s) => inSegs(s.start));
const acts = edit.scenes.filter((s) => s !== firstAct && segs.some((x) => s.start > x.from && s.start < x.to)).map((s) => ({ t: C(s.start), idx: actIdx(s.text) }));

const WHO = { shopper: 'mai', shopper2: 'guest', staff: 'lan', scam: 'duo' };
const spans = [];
for (const s of segs) {
  const inside = cameras.filter((e) => e.t > s.from && e.t < s.to);
  const first = cameras.filter((e) => e.t <= s.from).at(-1);
  const list = [...(first ? [{ ...first, t: s.from }] : []), ...inside];
  const isHandoff = (e) => e.page === 'staff' && Math.abs(e.t - staffCam) < 0.01; // the staff desk starts under the duo
  for (const [k, e] of list.entries()) {
    const a = isHandoff(e) ? TKd.land : e.t;
    const next = list[k + 1];
    const b = next ? (isHandoff(next) ? TKd.land : next.t) : s.to;
    spans.push({ who: WHO[e.page] ?? null, start: C(a), end: C(b) });
  }
}
const speakers = [];
for (const sp of spans) {
  let { start, end: e } = sp;
  if (!sp.who) continue;
  if (start < t.expand + 0.6) start = t.expand + 0.6; // the opening shows Mai on the stage
  if (grid && start < segB.at && e > grid.in) e = Math.min(e, grid.in);
  if (loopFx && sp.who === 'guest' && start < loopFx.out && e > loopFx.in) start = loopFx.out;
  if (sp.who === 'lan' && loopFx && start < loopFx.in && e > loopFx.in) e = loopFx.in;
  if (end && e > end.start) e = end.start;
  if (e - start < 0.4) continue;
  const last = speakers.at(-1);
  if (last && last.who === sp.who && Math.abs(last.end - start) < 0.05 && start >= segB.at === last.start >= segB.at) last.end = e;
  else speakers.push({ who: sp.who, start: +start.toFixed(3), end: +e.toFixed(3) });
}

const skip = PREVIEW ? { start: segB.at + 0.05, end: duo.in - 0.1, text: `Bản thử · tua ${Math.round(segB.from - segA.to)} giây tới cảnh ②` } : null;

// Scope label (config.v2.scope.shop): the first time the shop is on screen, say that the shop and
// its chat box are the declared base, and the cards and buttons inside it are the entry. From just
// after the window leaves the phone (T.expand) while it sits beside the claims panel; it lives in
// the strip above the window, so the composer, the claims panel and the phone stay clear.
const SCOPE_MIN = 3.5;
const scopeIn = +(t.expand + 0.3).toFixed(3);
const scopeOut = +Math.min(scopeIn + 5.0, claims ? claims.out - 0.3 : Infinity, C(segA.to) - 0.2).toFixed(3);
const scopeShop = scopeOut - scopeIn >= (PREVIEW ? 0.8 : SCOPE_MIN) ? { start: scopeIn, end: scopeOut } : null;
if (!scopeShop) console.log(`! scope label left out: only ${(scopeOut - scopeIn).toFixed(1)} s before the claims panel closes`);
else console.log(`  scope label: ${scopeShop.start.toFixed(1)}–${scopeShop.end.toFixed(1)} s`);

// ------------------------------------------------------------------ sound effects on the clock

const sx = (name, at, vol) => ({ src: `assets/sfx/${name}.wav`, start: +at.toFixed(3), dur: +sfxDur[name].toFixed(3), vol });
const sfx = [
  sx('buzz', 0.82, 0.55), sx('ting', 1.12, 0.42), sx('whoosh', 1.72, 0.28), sx('thud', 3.1, 0.5),
  ...tags.map((g) => sx('pop', g.t + 0.02, 0.32)),
  sx('whoosh', t.fly - 0.05, 0.34), sx('pop', t.fly + 0.5, 0.3), sx('whoosh', t.expand, 0.18),
  ...(claims ? [sx('pop', claims.chipsT, 0.26), ...claims.sources.map((s) => sx('pop', s.t + 0.4, 0.3)), sx('whoosh', claims.out, 0.18)] : []),
  ...(grid ? [sx('whoosh', grid.in, 0.24), ...grid.cells.map((c) => sx('thud', c.stampT + 0.2, 0.36)), sx('whoosh', segB.at, 0.18)] : []),
  ...acts.map((a) => sx('pop', a.t + 0.32, 0.28)),
  sx('whoosh', t.duoIn, 0.26), sx('whoosh', t.ticket + 0.08, 0.38), sx('ting', t.land, 0.4), sx('whoosh', t.expandB, 0.18),
  ...pushes.map((p) => sx('whoosh', p.t, 0.2)),
  ...(owner ? [sx('pop', owner.in + 0.35, 0.28)] : []),
  ...(cast ? [sx('pop', cast.in, 0.28), sx('pop', cast.scamT, 0.28)] : []),
  ...(iris ? [sx('whoosh', iris.t, 0.3)] : []),
  // Each new bubble in the decoy chat: the scammer sends (a wait starts), cô Tư's reply lands (it ends).
  ...events.filter((e) => e.type === 'wait' && /cô Tư/.test(e.label) && inSegs(e.t) && inSegs(e.t1)).flatMap((e) => [sx('pop', C(e.t), 0.22), sx('pop', C(e.t1), 0.26)]),
  ...(loopFx ? [sx('whoosh', loopFx.chip, 0.32), sx('thud', loopFx.chip + 0.9, 0.45), sx('ting', loopFx.close + 0.5, 0.36)] : []),
  ...(end ? [sx('whoosh', end.start, 0.22)] : []),
].filter((x) => x.start >= 0 && x.start + x.dur <= DUR);

// ------------------------------------------------------------------ write the project

const LINK_WARNING = config.liveUrl ? null : `LIVE_URL trống: thẻ cuối đang ghi "${config.liveUrlPlaceholder}". Đặt LIVE_URL=https://… khi chạy, hoặc bỏ dòng này, trước khi nộp.`;
if (LINK_WARNING && FINAL) console.log(`\n⚠⚠⚠ ${LINK_WARNING}\n`);

const d = {
  dur: DUR, cold: COLD, t, tags, cues, acts, act0: actIdx(firstAct.text), trackerIn: C(firstAct.start), labels, speakers, skip, sfx, scopeShop,
  notes, fast, zlabels, zooms, claims, grid, duo, owner, pushes, cast, iris, loopFx, end,
  bIn: grid ? segB.at : null,
  story: config.story.text,
  segs: segs.map((x) => ({ id: x.id, at: x.at, dur: (x.to - x.from) / x.rate, footage: `assets/foot-${x.id}.mp4`, voice: x.noVoice ? null : `assets/voice-${x.id}.wav`, voiceDur: x.voiceTo - x.from, fadeOut: x.fadeOut })),
};
fs.writeFileSync(path.join(PROJECT, 'index.html'), styleHtml({ config, d, assets: { gsap: 'assets/gsap.min.js', fonts: 'assets/fonts' } }));
fs.writeFileSync(path.join(PROJECT, 'hyperframes.json'), JSON.stringify({ paths: { blocks: 'compositions', components: 'compositions/components', assets: 'assets' }, media: { autoProxy: true } }, null, 2));
fs.writeFileSync(path.join(PROJECT, 'meta.json'), JSON.stringify({ id: PREVIEW ? 'moda-style-preview' : 'moda-demo-style', name: PREVIEW ? 'MODA style preview' : 'MODA demo (v3 look)' }, null, 2));
fs.writeFileSync(path.join(PROJECT, 'timing.json'), JSON.stringify({ take: edit.take, segs, t, claims, grid, duo: { ...duo, stills: undefined }, zooms, owner, pushes, cast, iris, loopFx, end, speakers, acts, scopeShop, dur: DUR }, null, 2));
console.log(`✔ ${path.relative(HERE, PROJECT)}/index.html: ${DUR.toFixed(1)} s (cold open ${COLD} s${segs.map((s) => ` + take ${s.from.toFixed(1)}–${s.to.toFixed(1)} s`).join('')})`);
if (DUR > 180) fail(`the video would be ${DUR.toFixed(1)} s, over 3:00`);

// ------------------------------------------------------------------ lint + check, snapshots, render

if (hf(['lint', '.']).status !== 0) { console.error('✖ hyperframes lint failed'); process.exit(1); }
if (hf(['check', '.']).status !== 0) { console.error('✖ hyperframes check failed'); process.exit(1); }
if (SNAP) {
  const dir = ensureDir(path.join(PROJECT, 'snaps'));
  hf(['snapshot', '.', '--at', SNAP, '--no-end', '-o', dir]);
}
if (NO_RENDER || SNAP) process.exit(0);

const outDir = FINAL ? OUT : ensureDir(path.join(WORK, 'style-preview', 'out'));
const base = PREVIEW ? 'MODA-style-preview' : FINAL ? 'MODA-demo-v3' : 'MODA-demo-style';
const srt = path.join(outDir, `${base}.srt`);
const pad2 = (n) => String(n).padStart(2, '0');
const srtTime = (s) => `${pad2(Math.floor(s / 3600))}:${pad2(Math.floor((s % 3600) / 60))}:${pad2(Math.floor(s % 60))},${String(Math.floor((s % 1) * 1000)).padStart(3, '0')}`;
fs.writeFileSync(srt, cues.map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.text}\n`).join('\n'));

async function render(name, variables) {
  const raw = path.join(PROJECT, `${name}.raw.mp4`);
  const r = hf(['render', '-o', raw, '--fps', '30', '--quality', 'high', '--workers', String(WORKERS), ...(variables ? ['--variables', JSON.stringify(variables)] : [])]);
  if (r.status !== 0 || !fs.existsSync(raw)) throw new Error(`hyperframes render failed (${name})`);
  const final = path.join(outDir, `${name}.mp4`);
  const subs = variables?.captions === 'off';
  await ffmpeg([
    '-i', raw, ...(subs ? ['-i', srt] : []),
    '-map', '0:v', '-map', '0:a?', ...(subs ? ['-map', '1:s', '-c:s', 'mov_text', '-metadata:s:s:0', 'language=vie'] : []),
    '-c:v', 'copy', '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart',
    '-metadata', 'title=MODA: bàn làm việc chung giữa AI và con người chống lừa đảo mạo danh shop',
    '-metadata', `comment=Quay sản phẩm đang chạy thật. ${config.v2.credit} Kẻ gian do đội đóng vai; cô Tư là AI đóng vai. Hình minh họa và hiệu ứng âm thanh tự tạo. Dựng bằng HyperFrames.`,
    final,
  ]);
  fs.rmSync(raw, { force: true });
  const p = await ffprobe(final);
  const v = p.streams.find((x) => x.codec_type === 'video');
  console.log(`✔ ${path.relative(HERE, final)}: ${Number(p.format.duration).toFixed(2)} s, ${v?.codec_name} ${v?.width}×${v?.height} ${v?.r_frame_rate}`);
  return final;
}

// --only=main | --only=clean renders just that one (e.g. after a render worker timed out).
const ONLY = arg('only');
const main = ONLY === 'clean' ? path.join(outDir, `${base}.mp4`) : await render(base);
if (!PREVIEW && ONLY !== 'main') await render(`${base}-clean`, { captions: 'off' });
const chk = spawnSync(process.execPath, [path.join(HERE, 'check.mjs'), main], { stdio: 'inherit', cwd: HERE });
console.log(`  captions: ${path.relative(HERE, srt)}`);
console.log(`\n── Tóm tắt: ${path.relative(HERE, main)} · ${DUR.toFixed(1)} s · ${config.v2.credit} · check.mjs ${chk.status === 0 ? 'đạt' : 'KHÔNG đạt'}`);
if (LINK_WARNING) console.log(`${FINAL ? '⚠⚠⚠ ' : '  ⚠ '}${LINK_WARNING}`);
process.exit(chk.status ?? 0);
