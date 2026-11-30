/**
 * The styled demo video (v3 look) as one HyperFrames composition, written by compose-style.mjs
 * over the windows of a recorded take. All times in `d` are on the composition's clock; all
 * positions inside the footage are in footage px (1920×936) and mapped to the stage here.
 *
 * Look, on top of v2:
 *   - cold open: a phone receives the scam SMS, a sourced figure counts up, then the title
 *   - a dark stage behind the product: the page lives in a browser window that flies in,
 *     shrinks beside illustrations and fills the stage again
 *   - "AI tách lời khẳng định": the message breaks into the claims the rules fired on, then the
 *     three sources the fixed rules checked
 *   - the montage as a 2×2 grid of the real verdict cards (crops of recorded frames)
 *   - match cuts: SMS → assistant; the conversation → the staff desk's "Khách cần người" row;
 *     an iris from cô Tư into the scammer's channel; the account → the warning list → the loop
 *   - a 4-step tracker and a "who is acting" portrait in the caption band; keywords coloured
 *   - generated sound effects (compose-style.mjs); no third-party images or audio
 *
 * Disclosures kept from v1/v2: the role banner, "tua nhanh lúc chờ AI" badges, the voice credit.
 * Scope (config.v2.scope, 30/11): the 3 modules are the entry, the MODA shop and its chat box a
 * declared pre-existing asset. Shown on the title card, as a label the first time the shop is on
 * screen (d.scopeShop, from take events), as a caption on the tracker, and on the end card.
 * No fetches at render time, no clocks, no randomness.
 */
import { aiBadge, avatar, esc, icon, PEOPLE } from './style-art.mjs';

const r3 = (n) => Math.round(n * 1000) / 1000;
const W = 1920;
const H = 936;
const CHROME = 48; // browser bar above the footage inside a window

export const LAYOUT = {
  phone: { left: 200, top: 58, w: 420, h: 820, centerDx: 550 },
  col: 760,
  winA: { x: 770, y: 171, s: 0.56 }, // the assistant beside the phone
  winClaims: { x: 690, y: 163, s: 0.62 }, // the assistant beside the claims panel
  inputA: { cx: 1160, cy: 865, box: [488, 795, 1352, 141] }, // the assistant's input (footage px)
  winL: { x: 52, y: 311, s: 0.46 }, // hand-over: shopper page and staff desk
  winR: { x: 985, y: 311, s: 0.46 },
  whoTop: 171,
  apex: 392,
  grid: { crop: [455, 316, 1200, 560], s: 0.66, xs: [148, 980], ys: [150, 545] },
  owner: { x: 30, y: 586, w: 440 },
  cast: { x: 1296, y: 318, w: 590 },
  ring: { cx: 960, cy: 452, r: 250 },
  endRing: { cx: 420, cy: 430, r: 190 },
};

/** Footage px of a window → stage px. */
const inWin = (win, x, y) => ({ x: r3(win.x + x * win.s), y: r3(win.y + (CHROME + y) * win.s) });
/** #win transform that shows a window of scale s with its footage centred on the stage. */
const centred = (s) => ({ x: r3((W - W * s) / 2), y: r3((H - H * s) / 2 - CHROME * s), scale: s });

export function camFor(cx, cy, s) {
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  return { scale: s, x: r3(clamp(W / 2 - s * cx, W - s * W, 0)), y: r3(clamp(H / 2 - s * cy, H - s * H, 0)) };
}

function smsHtml(text, marks) {
  let html = esc(text);
  for (const m of marks) {
    const s = esc(m.match);
    if (html.includes(s)) html = html.replace(s, `<span class="hl" id="hl-${m.id}">${s}</span>`);
  }
  return html;
}

function captionHtml(text) {
  const danger = /(mã OTP|OTP|bấm link|lừa đảo|tự xưng là MODA|mạo danh shop|tài khoản nhận tiền|kẻ gian)/g;
  const product = /(Gặp nhân viên|Khách cần người|Nhận chat|Giao cho mồi nhử|Duyệt|danh sách cảnh báo|trợ lý chính thức|bàn làm việc chung|(?<![\p{L}])(?:AI|API)(?![\p{L}]))/gu;
  return esc(text).replace(danger, '<em class="k-danger">$1</em>').replace(product, '<em class="k-product">$1</em>');
}

/** The four steps on a ring, with the closing arc from ④ back to ①. */
function ring(id, { cx, cy, r }, labels, icons) {
  const pos = [-90, 0, 90, 180].map((a) => ({ x: r3(cx + r * Math.cos((a * Math.PI) / 180)), y: r3(cy + r * Math.sin((a * Math.PI) / 180)) }));
  const arcLen = r3((Math.PI * r) / 2);
  const lab = (i) => {
    const p = pos[i];
    const side = [
      `left:${p.x - 160}px;top:${p.y - 104}px;width:320px;text-align:center`,
      `left:${p.x + 62}px;top:${p.y - 18}px;width:300px;text-align:left`,
      `left:${p.x - 160}px;top:${p.y + 62}px;width:320px;text-align:center`,
      `left:${p.x - 362}px;top:${p.y - 18}px;width:300px;text-align:right`,
    ][i];
    return `<p class="ring__label" id="${id}-label-${i}" style="${side}">${esc(labels[i])}</p>`;
  };
  return `
        <svg class="ring__svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(255,255,255,.14)" stroke-width="4"/>
          <path id="${id}-arc" d="M ${pos[3].x} ${pos[3].y} A ${r} ${r} 0 0 1 ${pos[0].x} ${pos[0].y}" fill="none" stroke="#3b82f6" stroke-width="7" stroke-linecap="round" stroke-dasharray="${arcLen}" stroke-dashoffset="${arcLen}"/>
        </svg>
${pos.map((p, i) => `        <div class="ring__node" id="${id}-node-${i}" style="left:${p.x - 42}px;top:${p.y - 42}px">${icon(icons[i])}<b>${i + 1}</b></div>`).join('\n')}
${labels.map((_, i) => `        ${lab(i)}`).join('\n')}`;
}

export function styleHtml({ config, d, assets }) {
  const L = LAYOUT;
  const P = L.phone;
  const t = d.t;
  const inputC = inWin(L.winA, L.inputA.cx, L.inputA.cy);
  const inputBox = { ...inWin(L.winA, L.inputA.box[0], L.inputA.box[1]), w: r3(L.inputA.box[2] * L.winA.s), h: r3(L.inputA.box[3] * L.winA.s) };
  const duo = d.duo;
  const btn = duo ? inWin(L.winL, duo.btn.cx, duo.btn.cy) : null;
  const row = duo ? inWin(L.winR, duo.row.cx, duo.row.cy) : null;
  const rowBox = duo ? { ...inWin(L.winR, duo.row.box[0], duo.row.box[1]), w: r3(duo.row.box[2] * L.winR.s), h: r3(duo.row.box[3] * L.winR.s) } : null;
  const castTu = { x: L.cast.x + 28 + 55, y: L.cast.y + 28 + 55 }; // centre of cô Tư's portrait in the cast panel
  const ringLabels = ['Xác minh với chính chủ', 'Bàn giao cho nhân viên', 'Mồi nhử thu bằng chứng', 'Danh sách cảnh báo'];
  const ringIcons = ['shieldCheck', 'swap', 'hook', 'shield'];

  const fontFaces = [400, 500, 600, 700, 800]
    .map((w) => `@font-face { font-family: 'Be Vietnam Pro'; font-weight: ${w}; font-style: normal; font-display: block; src: url('${assets.fonts}/BeVietnamPro-${{ 400: 'Regular', 500: 'Medium', 600: 'SemiBold', 700: 'Bold', 800: 'ExtraBold' }[w]}.ttf') format('truetype'); }`)
    .join('\n      ');
  const sms = smsHtml(d.story, d.tags.map((g) => ({ id: g.id, match: g.match })));
  const title = config.v2.title;
  const scope = config.v2.scope ?? null;
  const who =(k, uid) => `<div class="who">${avatar(k, uid)}<div><p class="who__name">${esc(PEOPLE[k].name)}</p><p class="who__role">${esc(PEOPLE[k].role)}</p></div></div>`;
  const chrome = (text) => `<div class="chrome"><i></i><i></i><i></i><span>${esc(text)}</span></div>`;
  const clip = (id, cls, start, end, inner, track, extra = '') => `<div id="${id}" class="clip ${cls}" data-start="${r3(start)}" data-duration="${r3(end - start)}" data-track-index="${track}"${extra}>${inner}</div>`;

  const roleNote = (text) => {
    const parts = String(text).split(' · ');
    if (parts.length !== 2) return esc(text);
    return `${avatar('scam', 'n1')}<span>${esc(parts[0])}</span><i class="sep"></i>${avatar('tu', 'n2')}<span>${esc(parts[1])}</span>`;
  };
  const speaker = (s, i) => {
    if (s.who === 'duo') return `${avatar('scam', `sd${i}`)}${avatar('tu', `st${i}`)}<div><p class="spk__name">Kẻ gian · cô Tư</p><p class="spk__role">đội · AI đóng vai</p></div>`;
    return `${avatar(s.who, `s${i}`)}<div><p class="spk__name">${esc(PEOPLE[s.who].name)}</p><p class="spk__role">${esc(PEOPLE[s.who].short)}</p></div>`;
  };

  const data = {
    dur: d.dur, cold: d.cold, t, act0: d.act0, acts: d.acts, trackerIn: d.trackerIn,
    tags: d.tags.map((g) => ({ id: g.id, t: g.t })),
    cues: d.cues.map((c) => c.start),
    speakers: d.speakers.map((s) => s.start),
    notes: d.notes.map((n) => n.start), fast: d.fast.map((f) => f.start), zlabels: d.zlabels.map((z) => z.start),
    skip: d.skip ? { start: d.skip.start } : null,
    scopeShop: scope && d.scopeShop ? d.scopeShop : null,
    L: { phone: P, winA: L.winA, winClaims: L.winClaims, winL: L.winL, winR: L.winR, chrome: CHROME },
    full: { x: 0, y: -CHROME, scale: 1, borderRadius: 0 },
    gridWin: centred(0.9),
    inputC, btn, row, apex: L.apex,
    sms: { x: P.left + 14 + 24, y: P.top + 14 + 62 + 150 + 52, w: 330, h: 290 },
    claims: d.claims ? { in: d.claims.in, chipsT: d.claims.chipsT, h2: d.claims.h2, srcs: d.claims.sources.map((s) => s.t), out: d.claims.out } : null,
    grid: d.grid ? { in: d.grid.in, out: d.grid.out, cells: d.grid.cells.map((c) => ({ t: c.t, stamp: c.stampT })) } : null,
    bIn: d.bIn ?? null,
    zooms: d.zooms.map((z) => ({ start: z.start, end: z.end ?? null, ease: 0.7, ...camFor(z.cx, z.cy, z.scale) })),
    owner: d.owner, pushes: d.pushes.map((p) => p.t),
    cast: d.cast, iris: d.iris ? { t: d.iris.t, x: castTu.x, y: castTu.y + CHROME } : null,
    loopFx: d.loopFx ? { in: d.loopFx.in, chip: d.loopFx.chip, close: d.loopFx.close, out: d.loopFx.out } : null,
    end: d.end ? { start: d.end.start } : null,
    counts: config.numbers.map((_, i) => `count-${i}`),
  };

  return `<!doctype html>
<html lang="vi" data-composition-variables='[{"id":"captions","type":"enum","label":"Phụ đề in trên hình","default":"on","options":[{"value":"on","label":"Có"},{"value":"off","label":"Không"}]}]'>
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1920, height=1080" />
    <title>MODA · video demo</title>
    <script src="${assets.gsap}"></script>
    <style>
      ${fontFaces}
      :root { --navy:#0f172a; --text:#111827; --muted:#94a3b8; --line:rgba(255,255,255,.12);
              --blue:#3b82f6; --sky:#93c5fd; --rose:#e11d48; --rose2:#fda4af; --amber:#fbbf24; --green:#22c55e; }
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: 1920px; height: 1080px; overflow: hidden; background: var(--navy); }
      body { font-family: 'Be Vietnam Pro', sans-serif; color: #fff; -webkit-font-smoothing: antialiased; }
      #root { position: relative; width: 1920px; height: 1080px; overflow: hidden; }
      #stage { position: absolute; left: 0; top: 0; width: ${W}px; height: ${H}px; overflow: hidden; background: var(--navy); }
      .ico { display: block; }

      .backdrop { position: absolute; inset: 0;
        background:
          linear-gradient(to bottom, rgba(15,23,42,0) 70%, var(--navy) 100%),
          radial-gradient(900px 620px at 80% 22%, rgba(37,99,235,.38), rgba(37,99,235,0) 70%),
          radial-gradient(760px 560px at 8% 30%, rgba(225,29,72,.22), rgba(225,29,72,0) 70%),
          var(--navy); }
      .dots { position: absolute; inset: -40px; background-image: radial-gradient(rgba(255,255,255,.08) 1.6px, transparent 1.8px); background-size: 38px 38px; }
      #backdrop { z-index: 1; }

      #win { position: absolute; left: 0; top: 0; width: ${W}px; height: ${H + CHROME}px; transform-origin: 0 0; z-index: 5; overflow: hidden;
             border-radius: 32px; background: #fff; box-shadow: 0 50px 140px rgba(0,0,0,.55); }
      .chrome { position: absolute; left: 0; top: 0; width: 100%; height: ${CHROME}px; background: #e2e8f0; display: flex; align-items: center; gap: 12px; padding: 0 24px; }
      .chrome i { width: 16px; height: 16px; border-radius: 50%; background: #f87171; display: block; }
      .chrome i:nth-child(2) { background: #fbbf24; } .chrome i:nth-child(3) { background: #34d399; }
      .chrome span { margin-left: 18px; padding: 6px 22px; border-radius: 10px; background: #fff; color: #334155; font-size: 22px; font-weight: 600; }
      #cam { position: absolute; left: 0; top: ${CHROME}px; width: ${W}px; height: ${H}px; transform-origin: 0 0; overflow: hidden; }
      #cam video { position: absolute; left: 0; top: 0; width: ${W}px; height: ${H}px; object-fit: cover; }
      .still { position: absolute; left: 0; top: 0; width: ${W}px; height: ${H}px; display: block; }
      .push { z-index: 6; transform-origin: 50% 50%; box-shadow: 0 40px 120px rgba(0,0,0,.5); }
      .under { z-index: 4; }

      /* Phone with the SMS. */
      #phone { position: absolute; left: ${P.left}px; top: ${P.top}px; width: ${P.w}px; height: ${P.h}px; z-index: 10; border-radius: 66px; background: #0b0d12; padding: 14px;
               box-shadow: 0 60px 140px rgba(0,0,0,.6), inset 0 0 0 2px #2a303c; }
      .screen { position: relative; width: 100%; height: 100%; border-radius: 54px; background: #f8fafc; overflow: hidden; color: var(--text); }
      .island { position: absolute; top: 14px; left: 50%; width: 120px; height: 34px; margin-left: -60px; border-radius: 20px; background: #0b0d12; }
      .status { height: 62px; display: flex; justify-content: space-between; align-items: center; padding: 8px 40px 0; font-weight: 700; font-size: 21px; }
      .status b { display: flex; gap: 4px; align-items: flex-end; } .status b i { display: block; width: 5px; background: #111827; border-radius: 2px; }
      .sms-head { height: 150px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; background: #eef2f7; border-bottom: 1px solid #e2e8f0; }
      .sms-ava { width: 66px; height: 66px; border-radius: 50%; background: #cbd5e1; color: #fff; display: grid; place-items: center; }
      .sms-ava .ico { width: 40px; height: 40px; }
      .sms-name { font-weight: 700; font-size: 23px; } .sms-sub { font-size: 17px; color: #475569; }
      .sms-day { height: 52px; display: flex; align-items: center; justify-content: center; font-size: 17px; color: #556070; }
      .bubble { position: relative; margin: 0 24px; width: 330px; background: #e5e7eb; border-radius: 26px 26px 26px 8px; padding: 16px 20px; font-size: 22px; line-height: 1.45; color: #111827; }
      .hl { background-image: linear-gradient(#fecaca, #fecaca); background-repeat: no-repeat; background-size: 0% 100%; border-radius: 5px; -webkit-box-decoration-break: clone; box-decoration-break: clone; padding: 0 2px; }
      .sms-bar { position: absolute; left: 22px; right: 22px; bottom: 26px; height: 54px; border-radius: 27px; border: 1.5px solid #cbd5e1; color: #556070; font-size: 19px; display: flex; align-items: center; padding: 0 22px; }
      #rings { position: absolute; left: ${P.left + P.w / 2 - 300}px; top: ${P.top + P.h / 2 - 300}px; width: 600px; height: 600px; z-index: 9; }
      #rings i { position: absolute; inset: 0; border-radius: 50%; border: 3px solid rgba(251,113,133,.7); opacity: 0; display: block; }
      #fly { position: absolute; left: 0; top: 0; z-index: 16; opacity: 0; margin: 0; width: 330px; box-shadow: 0 30px 80px rgba(0,0,0,.45); }

      .col { position: absolute; left: ${L.col}px; width: 1080px; z-index: 10; }
      #stat { top: 230px; }
      .stat__kicker { font-size: 38px; font-weight: 600; color: #cbd5e1; }
      .stat__num { margin-top: 6px; font-size: 168px; line-height: 1; font-weight: 800; letter-spacing: -.035em; font-variant-numeric: tabular-nums; }
      .stat__num small { font-size: 70px; font-weight: 800; letter-spacing: -.02em; color: var(--rose2); }
      .stat__label { margin-top: 14px; font-size: 44px; font-weight: 700; }
      .stat__src { margin-top: 34px; font-size: 22px; color: #94a3b8; }
      #title { top: 118px; }
      .brand { display: flex; align-items: center; gap: 18px; }
      .mark { width: 66px; height: 66px; border-radius: 18px; display: grid; place-items: center; color: var(--navy); background: #fff; font-weight: 800; font-size: 36px; box-shadow: inset 0 -6px 0 var(--rose); }
      .brand__name { font-weight: 800; letter-spacing: .16em; font-size: 30px; }
      .kicker { margin-top: 30px; color: var(--sky); font-weight: 700; font-size: 27px; }
      .headline { margin-top: 10px; font-size: 70px; line-height: 1.1; letter-spacing: -.025em; font-weight: 800; }
      .headline span { display: block; } .headline .a { color: var(--sky); } .headline .h { color: var(--rose2); }
      .lead { margin-top: 22px; font-size: 32px; color: #cbd5e1; }
      .chips { margin-top: 30px; display: flex; gap: 14px; flex-wrap: wrap; }
      .chip { display: flex; align-items: center; gap: 10px; padding: 13px 22px 13px 16px; border-radius: 999px; background: rgba(255,255,255,.08); border: 1.5px solid var(--line); font-weight: 600; font-size: 25px; }
      .chip .ico { width: 30px; height: 30px; color: var(--sky); }
      .foot { margin-top: 30px; font-size: 22px; color: #94a3b8; }
      .foot .scope { display: block; margin-bottom: 8px; color: #e2e8f0; font-weight: 600; }

      /* Scope label over the shop (above the window, clear of the phone, claims panel and composer). */
      /* Centred over the window beside the claims panel: left/right bound that window, auto margins centre the card. */
      #scope { position: absolute; left: ${L.winClaims.x}px; right: ${r3(W - L.winClaims.x - W * L.winClaims.s)}px; margin-inline: auto; width: max-content; top: 50px; z-index: 25;
               display: flex; flex-direction: column; gap: 8px; padding: 12px 22px 12px 14px; border-radius: 18px; background: rgba(15,23,42,.95); border: 1.5px solid rgba(255,255,255,.22); box-shadow: 0 14px 36px rgba(0,0,0,.35); }
      .scope__row { display: flex; align-items: center; gap: 14px; font-size: 23px; font-weight: 600; white-space: nowrap; color: #f1f5f9; }
      .scope__tag { flex: none; width: 158px; text-align: center; padding: 3px 10px; border-radius: 8px; font-size: 17px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; }
      .scope__tag--base { background: rgba(148,163,184,.28); color: #f1f5f9; }
      .scope__tag--entry { background: #2563eb; color: #fff; }
      #end-scope { position: absolute; left: ${L.endRing.cx - 330}px; width: 660px; text-align: center; font-size: 22px; line-height: 1.4; color: #cbd5e1; }
      #end-scope b { display: block; color: #f1f5f9; font-weight: 700; }
      .who { display: flex; align-items: center; gap: 24px; }
      .who .ava { width: 132px; height: 132px; border-radius: 50%; box-shadow: 0 0 0 5px rgba(255,255,255,.14); flex: none; }
      .who__name { font-size: 46px; font-weight: 800; } .who__role { font-size: 27px; color: var(--muted); margin-top: 2px; }
      #mai { top: 120px; }
      #says { top: 318px; font-size: 24px; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: var(--muted); }
      #tags { top: 368px; list-style: none; display: flex; flex-direction: column; gap: 18px; }
      .tag { display: flex; align-items: center; gap: 22px; width: max-content; padding: 16px 30px 16px 18px; border-radius: 22px; background: rgba(255,255,255,.06); border: 1.5px solid var(--line); font-size: 36px; font-weight: 600; }
      .tag .ico { width: 34px; height: 34px; } .tag__i { width: 58px; height: 58px; border-radius: 50%; display: grid; place-items: center; background: rgba(244,63,94,.18); color: #fb7185; flex: none; }
      .glow { position: absolute; z-index: 15; border-radius: 14px; border: 3px solid #fb7185; box-shadow: 0 0 0 6px rgba(251,113,133,.25), 0 0 40px rgba(251,113,133,.55); opacity: 0; }

      /* Claims: the message breaks into the claims, then the three sources the rules checked. */
      #claims { position: absolute; left: 56px; top: 150px; width: 590px; z-index: 10; }
      .pk { display: flex; align-items: center; gap: 12px; font-size: 24px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: var(--muted); }
      .pk .ico { width: 30px; height: 30px; color: var(--sky); }
      #pmsg { position: absolute; left: 0; top: 54px; width: 590px; margin: 0; font-size: 23px; }
      #claim-list { position: absolute; left: 0; top: 58px; width: 590px; display: flex; flex-wrap: wrap; gap: 12px; }
      .claim { padding: 10px 18px; border-radius: 14px; background: rgba(251,113,133,.14); border: 1.5px solid rgba(251,113,133,.5); color: #ffe4e6; font-size: 27px; font-weight: 600; }
      #claims-h2 { position: absolute; left: 0; top: 300px; }
      #sources { position: absolute; left: 0; top: 352px; width: 590px; list-style: none; display: flex; flex-direction: column; gap: 14px; }
      .src { display: flex; align-items: center; gap: 18px; padding: 16px 18px; border-radius: 20px; background: rgba(255,255,255,.06); border: 1.5px solid var(--line); }
      .src__i { width: 56px; height: 56px; border-radius: 16px; display: grid; place-items: center; background: rgba(147,197,253,.16); color: var(--sky); flex: none; }
      .src__i .ico { width: 32px; height: 32px; }
      .src__name { font-size: 29px; font-weight: 700; } .src__res { font-size: 22px; color: #fecdd3; margin-top: 2px; line-height: 1.3; }
      .src--ok .src__res { color: #bbf7d0; }
      .src__mark { margin-left: auto; width: 48px; height: 48px; border-radius: 50%; display: grid; place-items: center; background: #dc2626; color: #fff; flex: none; }
      .src--ok .src__mark { background: #16a34a; } .src__mark .ico { width: 28px; height: 28px; }

      /* Montage grid: crops of the recorded verdict cards. */
      #grid { position: absolute; inset: 0; z-index: 12; }
      #grid-title { position: absolute; left: 0; right: 0; top: 44px; text-align: center; font-size: 40px; font-weight: 800; }
      #grid-title small { display: block; margin-top: 6px; font-size: 22px; font-weight: 600; color: var(--muted); }
      .cell { position: absolute; width: ${r3(L.grid.crop[2] * L.grid.s)}px; height: ${r3(L.grid.crop[3] * L.grid.s)}px; border-radius: 22px; overflow: visible; }
      .cell img { width: 100%; height: 100%; border-radius: 22px; display: block; object-fit: cover; box-shadow: 0 30px 80px rgba(0,0,0,.5); }
      .cell__tag { position: absolute; left: 18px; bottom: -20px; display: flex; align-items: center; gap: 12px; padding: 8px 18px 8px 8px; border-radius: 999px; background: var(--navy); border: 1.5px solid var(--line); font-size: 24px; font-weight: 700; white-space: nowrap; }
      .cell__tag b { width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; background: #fff; color: var(--navy); font-size: 19px; }
      .stamp { opacity: 0; position: absolute; right: 22px; top: 26px; padding: 8px 20px; border: 5px solid currentColor; border-radius: 14px; font-size: 38px; font-weight: 800; letter-spacing: .06em;
               background: rgba(255,255,255,.92); transform: rotate(-9deg); box-shadow: 0 10px 30px rgba(0,0,0,.25); }
      .stamp--scam { color: #dc2626; } .stamp--consistent { color: #16a34a; }

      /* Hand-over. */
      .dwin { position: absolute; left: 0; top: 0; width: ${W}px; height: ${H + CHROME}px; transform-origin: 0 0; overflow: hidden; border-radius: 40px; background: #fff; box-shadow: 0 50px 140px rgba(0,0,0,.55); }
      .dwin img { position: absolute; left: 0; top: ${CHROME}px; width: ${W}px; height: ${H}px; display: block; }
      #duo { position: absolute; inset: 0; z-index: 12; }
      #whoL, #whoR { position: absolute; top: ${L.whoTop}px; }
      #duo .who .ava { width: 96px; height: 96px; } #duo .who__name { font-size: 36px; } #duo .who__role { font-size: 23px; }
      #whoL { left: ${L.winL.x}px; } #whoR { left: ${L.winR.x}px; }
      #ticket { position: absolute; left: 0; top: 0; width: 420px; z-index: 16; display: flex; align-items: center; gap: 16px; padding: 16px 20px; border-radius: 22px; background: #fff; color: var(--text);
                box-shadow: 0 30px 80px rgba(0,0,0,.5); opacity: 0; transform-origin: 50% 50%; }
      #ticket .ava { width: 60px; height: 60px; border-radius: 50%; flex: none; }
      .ticket__name { font-weight: 800; font-size: 26px; } .ticket__tags { display: flex; gap: 8px; margin-top: 6px; }
      .ticket__tags span { padding: 3px 10px; border-radius: 8px; background: #fee2e2; color: #b91c1c; font-size: 18px; font-weight: 700; }

      /* Cards over the product (glass on dark). */
      .card { position: absolute; z-index: 14; padding: 24px 26px; border-radius: 26px; background: rgba(15,23,42,.92); border: 1.5px solid var(--line); box-shadow: 0 30px 90px rgba(0,0,0,.45); }
      .card__title { font-size: 25px; font-weight: 800; margin-bottom: 16px; }
      .orow { display: flex; align-items: center; gap: 16px; padding: 10px 0; }
      .orow .ava { width: 64px; height: 64px; border-radius: 50%; flex: none; }
      .ava--ai { display: grid; place-items: center; background: #111827; color: #fff; border: 2px solid rgba(255,255,255,.2); }
      .ava--ai .ico { width: 34px; height: 34px; }
      .orow__name { font-size: 25px; font-weight: 700; } .orow__note { font-size: 20px; color: var(--muted); }
      .badge { margin-left: auto; padding: 6px 14px; border-radius: 999px; font-size: 20px; font-weight: 800; white-space: nowrap; }
      .badge--off { background: rgba(148,163,184,.18); color: #cbd5e1; } .badge--on { background: #2563eb; color: #fff; }
      .card__foot { margin-top: 12px; padding-top: 14px; border-top: 1.5px solid var(--line); display: flex; gap: 12px; align-items: center; font-size: 21px; color: #cbd5e1; line-height: 1.35; }
      .card__foot .ico { width: 28px; height: 28px; color: var(--sky); flex: none; }
      .crow { display: flex; align-items: center; gap: 22px; padding: 12px 0; }
      .crow .ava { width: 110px; height: 110px; border-radius: 50%; flex: none; box-shadow: 0 0 0 4px rgba(255,255,255,.14); }
      .crow__name { font-size: 38px; font-weight: 800; } .crow__role { font-size: 25px; color: var(--muted); margin-top: 2px; }

      /* ③ → ④: the account goes into the warning list, the loop closes. */
      #loopfx { position: absolute; inset: 0; z-index: 18; }
      .ring__svg { position: absolute; left: 0; top: 0; }
      .ring__node { position: absolute; width: 84px; height: 84px; border-radius: 50%; display: grid; place-items: center; background: #1e293b; border: 3px solid rgba(255,255,255,.22); color: #fff; }
      .ring__node .ico { width: 38px; height: 38px; }
      .ring__node b { position: absolute; right: -6px; top: -6px; width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; background: #fff; color: var(--navy); font-size: 17px; font-weight: 800; }
      .ring__label { position: absolute; font-size: 27px; font-weight: 700; color: #e2e8f0; }
      #shield { position: absolute; left: ${L.ring.cx - 85}px; top: ${L.ring.cy - 85}px; width: 170px; height: 170px; border-radius: 50%; display: grid; place-items: center; background: #7f1d1d; border: 4px solid #f87171; color: #fff; box-shadow: 0 0 60px rgba(248,113,113,.45); }
      #shield .ico { width: 84px; height: 84px; }
      #acct { position: absolute; left: 0; top: 0; display: flex; align-items: center; gap: 14px; padding: 14px 22px; border-radius: 18px; background: #fff; color: var(--text); font-size: 28px; font-weight: 700; white-space: nowrap; box-shadow: 0 30px 80px rgba(0,0,0,.5); }
      #acct .ico { width: 34px; height: 34px; color: #b91c1c; }
      #acct small { font-size: 22px; color: #475569; font-weight: 600; }
      #loop-msg { position: absolute; left: 0; right: 0; top: ${L.ring.cy + 104}px; text-align: center; font-size: 30px; font-weight: 800; color: #fecaca; }

      /* End card. */
      #end { position: absolute; inset: 0; z-index: 20; }
      #end .ring__label { display: none; }
      #end-steps { position: absolute; left: ${L.endRing.cx - 330}px; width: 660px; top: ${L.endRing.cy + L.endRing.r + 74}px; text-align: center; font-size: 26px; font-weight: 700; color: #cbd5e1; }
      #end-col { position: absolute; left: 860px; top: 92px; width: 1000px; }
      .quote { margin-top: 26px; font-size: 52px; line-height: 1.16; font-weight: 800; letter-spacing: -.02em; }
      .quote span { display: block; } .quote span:first-child { color: var(--sky); }
      .nums { margin-top: 30px; display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
      .num { padding: 18px 22px; border-radius: 22px; background: rgba(255,255,255,.06); border: 1.5px solid var(--line); }
      .num strong { display: block; font-size: 56px; font-weight: 800; letter-spacing: -.02em; font-variant-numeric: tabular-nums; line-height: 1.05; }
      .num .of { color: var(--muted); font-weight: 700; }
      .num__label { display: block; margin-top: 4px; font-size: 23px; font-weight: 600; color: #e2e8f0; line-height: 1.3; }
      .num small { display: block; margin-top: 6px; font-size: 19px; color: var(--muted); line-height: 1.3; }
      .link { margin-top: 22px; font-size: 28px; font-weight: 700; color: var(--sky); }
      .link--todo { color: var(--muted); font-style: italic; }
      .endnote { margin-top: 14px; font-size: 21px; color: #94a3b8; line-height: 1.4; }

      /* Labels over the product. */
      .pill { position: absolute; left: 0; right: 0; margin-inline: auto; width: max-content; z-index: 25; display: flex; align-items: center; gap: 12px; padding: 10px 24px 10px 12px;
              border-radius: 999px; background: rgba(15,23,42,.92); color: #fff; font-weight: 700; font-size: 26px; white-space: nowrap; box-shadow: 0 12px 30px rgba(0,0,0,.3); }
      .pill .ava { width: 44px; height: 44px; border-radius: 50%; } .pill .sep { width: 2px; height: 28px; background: var(--line); display: block; margin: 0 6px; }
      .pill .ico { width: 30px; height: 30px; color: var(--sky); }
      .note { top: 16px; background: #fef3c7; color: #111827; } .note .sep { background: rgba(17,24,39,.2); }
      .zlabel { top: 34px; padding-left: 20px; }
      .skip { top: 26px; padding-left: 24px; }
      .fast { position: absolute; right: 30px; bottom: 24px; /* bottom: the role banner owns the top */ z-index: 25; padding: 10px 20px; border-radius: 12px; background: rgba(15,23,42,.9); border: 1.5px solid var(--line); color: #fff; font-weight: 700; font-size: 27px; white-space: nowrap; }
      #fade { position: absolute; inset: 0; z-index: 60; background: var(--navy); opacity: 0; pointer-events: none; }

      /* Band. */
      #band { position: absolute; left: 0; top: ${H}px; width: 1920px; height: ${1080 - H}px; background: var(--navy); z-index: 40; }
      #tracker { position: absolute; left: 40px; top: 28px; width: 300px; height: 96px; opacity: 0; }
      .trk__rail { position: absolute; left: 17px; top: 16px; width: 240px; height: 3px; background: rgba(148,163,184,.35); }
      .trk__fill { position: absolute; left: 0; top: 0; height: 3px; width: 0; background: var(--blue); }
      .trk__node { position: absolute; top: 0; width: 34px; height: 34px; border-radius: 50%; border: 2.5px solid rgba(148,163,184,.55); background: var(--navy);
                   color: #94a3b8; font-size: 17px; font-weight: 800; display: grid; place-items: center; }
      .trk__label { position: absolute; left: 0; top: 50px; white-space: nowrap; font-size: 24px; font-weight: 700; color: #fff; opacity: 0; }
      .trk__scope { position: absolute; left: 0; top: -25px; white-space: nowrap; font-size: 17px; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; color: #cbd5e1; }
      .cue { position: absolute; left: 360px; right: 330px; top: 0; height: 144px; display: flex; align-items: center; justify-content: center; text-align: center;
             font-weight: 500; font-size: 37px; line-height: 1.32; }
      .cue span { display: block; max-width: 1230px; text-wrap: balance; }
      .cue em { font-style: normal; font-weight: 700; } .k-danger { color: var(--amber); } .k-product { color: var(--sky); }
      .captions-off .cue { display: none; }
      .spk { position: absolute; right: 36px; top: 0; height: 144px; width: 290px; display: flex; align-items: center; gap: 14px; }
      .spk .ava { width: 74px; height: 74px; border-radius: 50%; flex: none; box-shadow: 0 0 0 3px rgba(255,255,255,.16); }
      .spk--duo .ava { width: 58px; height: 58px; } .spk .ava + .ava { margin-left: -26px; }
      .spk--duo .spk__name { font-size: 23px; } .spk--duo .spk__role { font-size: 18px; }
      .spk__name { font-size: 25px; font-weight: 800; white-space: nowrap; } .spk__role { font-size: 19px; color: var(--muted); line-height: 1.25; white-space: nowrap; }
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="${r3(d.dur)}" data-width="1920" data-height="1080">
      <div id="stage">
        <div id="backdrop" class="backdrop"><div class="dots" id="dots"></div></div>
${d.iris ? `        <img id="iris-still" class="clip still under" src="${d.iris.img}" alt="" data-start="${r3(d.iris.t - 0.05)}" data-duration="1" data-track-index="1" />` : ''}
        <div id="win">
          ${chrome('Trợ lý AI của shop MODA')}
          <div id="cam">
${d.segs.map((s) => `            <video id="foot-${s.id}" class="clip" src="${s.footage}" muted data-start="${r3(s.at)}" data-duration="${r3(s.dur)}" data-media-start="0" data-track-index="0"></video>`).join('\n')}
          </div>
        </div>
${d.pushes.map((p, i) => `        <img id="push-${i}" class="clip still push" src="${p.img}" alt="" data-start="${r3(p.t - 0.04)}" data-duration="0.72" data-track-index="1" />`).join('\n')}

        <div id="rings"><i></i><i></i><i></i></div>
        <div id="phone">
          <div class="screen">
            <div class="island"></div>
            <div class="status"><span>20:41</span><b><i style="height:8px"></i><i style="height:12px"></i><i style="height:16px"></i><i style="height:20px"></i></b></div>
            <div class="sms-head"><div class="sms-ava">${icon('user')}</div><p class="sms-name">0129 345 678</p><p class="sms-sub">Tin nhắn SMS</p></div>
            <p class="sms-day">Hôm nay 20:41</p>
            <p class="bubble" id="sms">${sms}</p>
            <div class="sms-bar">Tin nhắn</div>
          </div>
        </div>
        <p class="bubble" id="fly">${esc(d.story)}</p>

        <div id="stat" class="col">
          <p class="stat__kicker">Năm 2024, người Việt mất khoảng</p>
          <p class="stat__num"><span id="stat-n">0</span><small> tỷ đồng</small></p>
          <p class="stat__label">vì lừa đảo trực tuyến.</p>
          <p class="stat__src">Khảo sát của Hiệp hội An ninh mạng quốc gia · báo Tuổi Trẻ, 16/12/2024</p>
        </div>
        <div id="title" class="col">
          <div class="brand"><span class="mark">M</span><span class="brand__name">MODA</span></div>
          <p class="kicker">${esc(title.kicker)}</p>
          <h1 class="headline"><span>Bàn làm việc chung</span><span>giữa <b class="a">AI</b> và <b class="h">con người</b></span><span>chống lừa đảo mạo danh shop</span></h1>
          <p class="lead">${esc(title.lead)}</p>
          <div class="chips">${title.chips.map((x, i) => `<span class="chip">${icon(['shieldCheck', 'swap', 'hook'][i % 3])}${esc(x)}</span>`).join('')}</div>
          <p class="foot">${scope ? `<span class="scope">${esc(scope.title)}</span>` : ''}Quay sản phẩm đang chạy thật. Dữ liệu demo tự tạo.</p>
        </div>
        <div id="mai" class="col">${who('mai', 'a')}</div>
        <p id="says" class="col">Tin nhắn nói gì</p>
        <ul id="tags" class="col">
${d.tags.map((g, i) => `          <li class="tag" id="tag-${i}"><span class="tag__i">${icon(g.icon)}</span>${esc(g.text)}</li>`).join('\n')}
        </ul>
        <div id="inglow" class="glow" style="left:${inputBox.x}px;top:${inputBox.y}px;width:${inputBox.w}px;height:${inputBox.h}px"></div>
${d.claims ? `
        <div id="claims">
          <p class="pk" id="claims-h1">${icon('sparkle')}AI tách lời khẳng định</p>
          <p class="bubble" id="pmsg">${esc(d.story)}</p>
          <div id="claim-list">${d.claims.chips.map((c, i) => `<span class="claim" id="claim-${i}">${esc(c)}</span>`).join('')}</div>
          <p class="pk" id="claims-h2">${icon('shieldCheck')}Quy tắc cố định đối chiếu với</p>
          <ul id="sources">
${d.claims.sources.map((s, i) => `            <li class="src${s.ok ? ' src--ok' : ''}" id="src-${i}"><span class="src__i">${icon(s.icon)}</span><div><p class="src__name">${esc(s.name)}</p><p class="src__res">${esc(s.result)}</p></div><span class="src__mark" id="src-mark-${i}">${icon(s.ok ? 'check' : 'x')}</span></li>`).join('\n')}
          </ul>
        </div>` : ''}
${d.grid ? `
        ${clip('grid', '', d.grid.in, d.grid.out + 0.5, `
          <div class="backdrop" id="grid-bg"><div class="dots"></div></div>
          <p id="grid-title">${esc(d.grid.title)}<small>${esc(d.grid.sub)}</small></p>
${d.grid.cells.map((c, i) => `          <div class="cell" id="cell-${i}" style="left:${L.grid.xs[i % 2]}px;top:${L.grid.ys[Math.floor(i / 2)]}px"><img src="${c.img}" alt="" /><span class="cell__tag"><b>${i + 1}</b>${esc(c.label)}</span><span class="stamp stamp--${c.verdict}" id="stamp-${i}">${c.verdict === 'scam' ? 'LỪA ĐẢO' : 'KHỚP'}</span></div>`).join('\n')}
        `, 2)}` : ''}
${duo ? `
        ${clip('duo', '', duo.in, duo.end, `
          <div class="backdrop" id="duo-bg"><div class="dots"></div></div>
          <div class="dwin" id="winL">${chrome('Trang của khách · Trợ lý AI')}<img src="${duo.stills.left}" alt="" /></div>
          <div class="dwin" id="winR">${chrome('Bàn làm việc của nhân viên')}<img src="${duo.stills.right}" alt="" /></div>
          <div id="whoL">${who('mai', 'l')}</div>
          <div id="whoR">${who('lan', 'r')}</div>
          <div id="rowglow" class="glow" style="left:${rowBox.x}px;top:${rowBox.y}px;width:${rowBox.w}px;height:${rowBox.h}px"></div>
          <div id="ticket">${avatar('mai', 't')}<div><p class="ticket__name">Chị Mai · cần người</p><p class="ticket__tags"><span>Tin đáng ngờ</span><span>Lừa đảo</span></p></div></div>
        `, 2)}` : ''}
${d.owner ? `
        ${clip('owner', 'card', d.owner.in, d.owner.out, `
          <p class="card__title">Ai đang giữ cuộc trò chuyện?</p>
          <div class="orow" id="own-ai">${aiBadge()}<div><p class="orow__name">Trợ lý AI</p><p class="orow__note">không gửi thêm tin nào</p></div><span class="badge badge--off" id="own-ai-badge">im lặng</span></div>
          <div class="orow" id="own-lan">${avatar('lan', 'o')}<div><p class="orow__name">Lan</p><p class="orow__note">nhân viên CSKH</p></div><span class="badge badge--on" id="own-lan-badge">đang giữ</span></div>
          <p class="card__foot">${icon('lock')}Máy chủ kiểm tra người giữ trước mỗi tin gửi đi</p>
        `, 3, ` style="left:${L.owner.x}px;top:${L.owner.y}px;width:${L.owner.w}px"`)}` : ''}
${d.cast ? `
        ${clip('cast', 'card', d.cast.in, d.cast.out, `
          <div class="crow" id="cast-tu">${avatar('tu', 'c1')}<div><p class="crow__name">${esc(PEOPLE.tu.name)}</p><p class="crow__role">${esc(PEOPLE.tu.role)}</p></div></div>
          <div class="crow" id="cast-scam">${avatar('scam', 'c2')}<div><p class="crow__name">${esc(PEOPLE.scam.name)}</p><p class="crow__role">${esc(PEOPLE.scam.role)}</p></div></div>
        `, 3, ` style="left:${L.cast.x}px;top:${L.cast.y}px;width:${L.cast.w}px"`)}` : ''}
${d.loopFx ? `
        ${clip('loopfx', '', d.loopFx.in, d.loopFx.out, `
          <div class="backdrop" id="loop-bg"><div class="dots"></div></div>
          <div id="loop-ring">${ring('lr', L.ring, ringLabels, ringIcons)}
          </div>
          <div id="shield">${icon('shield')}</div>
          <div id="acct">${icon('bank')}<span>${esc(d.loopFx.account)}<br /><small>${esc(d.loopFx.accountSub)}</small></span></div>
          <p id="loop-msg">Đã vào danh sách cảnh báo · nhân viên đã duyệt</p>
        `, 4)}` : ''}
${d.end ? `
        ${clip('end', '', d.end.start, d.dur, `
          <div class="backdrop"><div class="dots"></div></div>
          <div id="end-ring">${ring('er', L.endRing, ringLabels, ringIcons)}
          </div>
          <p id="end-steps">Xác minh → Bàn giao → Mồi nhử → Cảnh báo</p>
          ${scope ? `<p id="end-scope" style="top:${L.endRing.cy + L.endRing.r + 128}px"><b>${esc(scope.end[0])}</b>${esc(scope.end[1])}</p>` : ''}
          <div id="end-col">
            <div class="brand"><span class="mark">M</span><span class="brand__name">MODA</span></div>
            <p class="quote"><span>AI làm phần lớn việc.</span><span>Con người quyết định ở những điểm quan trọng.</span></p>
            <div class="nums">${config.numbers.map((n, i) => {
              const m = /^(\d+)(\/\d+)?$/.exec(n.value);
              return `<div class="num"><strong><span class="count" id="count-${i}" data-to="${m ? m[1] : ''}">${m ? '0' : esc(n.value)}</span>${m && m[2] ? `<span class="of">${esc(m[2])}</span>` : ''}</strong><span class="num__label">${esc(n.label)}</span><small>${esc(n.detail)}</small></div>`;
            }).join('')}</div>
            ${config.liveUrl ? `<p class="link">Dùng thử: ${esc(config.liveUrl)}</p>` : `<p class="link link--todo">${esc(config.liveUrlPlaceholder)}</p>`}
            <p class="endnote">${esc(config.v2.endNote)}</p>
          </div>
        `, 5)}` : ''}
${d.notes.map((n, i) => `        <p id="note-${i}" class="clip pill note" data-start="${r3(n.start)}" data-duration="${r3(n.end - n.start)}" data-track-index="6">${roleNote(n.text)}</p>`).join('\n')}
${d.fast.map((f, i) => `        <p id="fast-${i}" class="clip fast" data-start="${r3(f.start)}" data-duration="${r3(f.end - f.start)}" data-track-index="7">${esc(f.text)}</p>`).join('\n')}
${d.zlabels.map((z, i) => `        <p id="zlabel-${i}" class="clip pill zlabel" data-start="${r3(z.start)}" data-duration="${r3(z.end - z.start)}" data-track-index="8">${icon('code')}${esc(z.text)}</p>`).join('\n')}
${d.skip ? `        <p id="skip" class="clip pill skip" data-start="${r3(d.skip.start)}" data-duration="${r3(d.skip.end - d.skip.start)}" data-track-index="9">${esc(d.skip.text)}</p>` : ''}
${scope && d.scopeShop ? `        <p id="scope" class="clip" data-start="${r3(d.scopeShop.start)}" data-duration="${r3(d.scopeShop.end - d.scopeShop.start)}" data-track-index="12"><span class="scope__row"><span class="scope__tag scope__tag--base">${esc(scope.shop.base[0])}</span>${esc(scope.shop.base[1])}</span><span class="scope__row"><span class="scope__tag scope__tag--entry">${esc(scope.shop.entry[0])}</span>${esc(scope.shop.entry[1])}</span></p>` : ''}
        <div id="fade"></div>
      </div>

      <div id="band">
        <div id="tracker">
${scope ? `          <p class="trk__scope">${esc(scope.tracker)}</p>` : ''}
          <div class="trk__rail"><div class="trk__fill" id="trk-fill"></div></div>
${d.labels.map((_, i) => `          <div class="trk__node" id="trk-${i}" style="left:${i * 80}px">${i + 1}</div>`).join('\n')}
${d.labels.map((l, i) => `          <p class="trk__label" id="trk-label-${i}">${esc(l)}</p>`).join('\n')}
        </div>
${d.cues.map((c, i) => `        <p id="cue-${i}" class="clip cue" data-start="${r3(c.start)}" data-duration="${r3(c.end - c.start)}" data-track-index="10"><span>${captionHtml(c.text)}</span></p>`).join('\n')}
${d.speakers.map((s, i) => `        <div id="spk-${i}" class="clip spk${s.who === 'duo' ? ' spk--duo' : ''}" data-start="${r3(s.start)}" data-duration="${r3(s.end - s.start)}" data-track-index="11">${speaker(s, i)}</div>`).join('\n')}
      </div>
${d.segs.filter((s) => s.voice).map((s) => `      <audio id="voice-${s.id}" src="${s.voice}" data-start="${r3(s.at)}" data-duration="${r3(s.voiceDur)}" data-media-start="0" data-volume="1" data-fade-out="${s.fadeOut ?? 0.06}"></audio>`).join('\n')}
${d.sfx.map((x, i) => `      <audio id="sfx-${i}" src="${x.src}" data-start="${r3(x.start)}" data-duration="${r3(x.dur)}" data-media-start="0" data-volume="${x.vol}"></audio>`).join('\n')}
    </div>
    <script>
      (function () {
        var D = ${JSON.stringify(data)};
        var T = D.t, P = D.L.phone, C = D.L.chrome, FULL = D.full;
        var vars = window.__hyperframes && window.__hyperframes.getVariables ? window.__hyperframes.getVariables() : {};
        if (vars.captions === 'off') document.getElementById('root').classList.add('captions-off');
        var tl = gsap.timeline({ paused: true });
        var fmt = function (n) { return String(n).replace(/\\B(?=(\\d{3})+(?!\\d))/g, '.'); };
        var on = function (sel) { return document.querySelector(sel) !== null; };

        // Initial state, outside the timeline (a set at 0 inside it would not render at frame 0).
        gsap.set('#win', { x: 1980, y: D.L.winA.y, scale: D.L.winA.s, opacity: 0, borderRadius: 32 });
        gsap.set('#phone', { x: P.centerDx, y: 260, opacity: 0, rotation: -6 });
        gsap.set('#rings', { x: P.centerDx });
        gsap.set(['#stat > *', '#title .brand > *', '#title .kicker', '#title .headline span', '#title .lead', '#title .chip', '#title .foot', '#mai', '#says', '.tag'], { opacity: 0 });
        if (on('#claims')) gsap.set(['#claims-h1', '#pmsg', '.claim', '#claims-h2', '.src'], { opacity: 0 });
        tl.fromTo('#dots', { x: 0, y: 0 }, { x: -38, y: -38, duration: D.dur, ease: 'none' }, 0);

        // ---- Cold open.
        tl.to('#phone', { y: 0, opacity: 1, rotation: 0, duration: 0.7, ease: 'power3.out' }, 0.1);
        tl.to('#phone', { keyframes: [{ rotation: 3, duration: 0.05 }, { rotation: -3, duration: 0.05 }, { rotation: 3, duration: 0.05 }, { rotation: -3, duration: 0.05 }, { rotation: 2, duration: 0.05 }, { rotation: 0, duration: 0.05 }] }, 0.85);
        tl.fromTo('#rings i', { scale: 0.75, opacity: 0.7 }, { scale: 1.45, opacity: 0, duration: 0.8, ease: 'power2.out', stagger: 0.14 }, 0.85);
        tl.fromTo('#sms', { scale: 0.6, opacity: 0, transformOrigin: '0% 100%' }, { scale: 1, opacity: 1, duration: 0.45, ease: 'back.out(1.7)' }, 1.15);
        tl.to('#phone', { x: 0, duration: 0.7, ease: 'power3.inOut' }, 1.75);
        tl.fromTo('#stat > *', { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.5, ease: 'power3.out', stagger: 0.12 }, 1.95);
        var box = { v: 0 }, num = document.getElementById('stat-n');
        tl.fromTo(box, { v: 0 }, { v: 18900, duration: 1.1, ease: 'power2.out', onUpdate: function () { num.textContent = fmt(Math.round(box.v / 100) * 100); } }, 2.05);
        tl.to('#stat', { opacity: 0, y: -36, duration: 0.35, ease: 'power2.in' }, T.titleIn - 0.3);

        // ---- Title.
        var ti = T.titleIn;
        tl.fromTo('#title .mark', { opacity: 0, scale: 0.4, rotation: -12 }, { opacity: 1, scale: 1, rotation: 0, duration: 0.6, ease: 'back.out(2)' }, ti);
        tl.fromTo('#title .brand__name', { opacity: 0, x: -16 }, { opacity: 1, x: 0, duration: 0.45, ease: 'power2.out' }, ti + 0.15);
        tl.fromTo('#title .kicker', { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.45, ease: 'power2.out' }, ti + 0.25);
        tl.fromTo('#title .headline span', { opacity: 0, y: 34 }, { opacity: 1, y: 0, duration: 0.6, ease: 'power3.out', stagger: 0.14 }, ti + 0.35);
        tl.fromTo('#title .lead', { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.5, ease: 'power2.out' }, ti + 0.9);
        tl.fromTo('#title .chip', { opacity: 0, y: 22, scale: 0.9 }, { opacity: 1, y: 0, scale: 1, duration: 0.45, ease: 'back.out(1.6)', stagger: 0.12 }, ti + 1.15);
        tl.fromTo('#title .foot', { opacity: 0 }, { opacity: 1, duration: 0.5 }, ti + 1.5);
        tl.to('#title', { opacity: 0, x: -30, duration: 0.4, ease: 'power2.in' }, T.titleOut);

        // ---- The shopper and what the message claims.
        tl.fromTo('#mai', { opacity: 0, y: 26 }, { opacity: 1, y: 0, duration: 0.5, ease: 'power3.out' }, T.titleOut + 0.3);
        tl.fromTo('#says', { opacity: 0 }, { opacity: 1, duration: 0.4 }, T.titleOut + 0.5);
        D.tags.forEach(function (g, i) {
          tl.fromTo('#tag-' + i, { opacity: 0, x: 46 }, { opacity: 1, x: 0, duration: 0.45, ease: 'back.out(1.4)' }, g.t);
          tl.fromTo('#hl-' + g.id, { backgroundSize: '0% 100%', color: '#111827' }, { backgroundSize: '100% 100%', color: '#9f1239', duration: 0.45, ease: 'power2.out' }, g.t);
        });
        tl.to(['#mai', '#says', '#tags'], { opacity: 0, x: 40, duration: 0.35, ease: 'power2.in' }, T.winIn - 0.1);

        // ---- The assistant flies in; the SMS flies from the phone into it.
        tl.fromTo('#win', { x: 1980, opacity: 1 }, { x: D.L.winA.x, opacity: 1, duration: 0.6, ease: 'power3.out', immediateRender: false }, T.winIn);
        tl.fromTo('#fly', { x: D.sms.x, y: D.sms.y, opacity: 1, scale: 1 }, { x: D.inputC.x - D.sms.w / 2, y: D.inputC.y - D.sms.h / 2, scale: 0.42, duration: 0.6, ease: 'power2.inOut', immediateRender: false }, T.fly);
        tl.set('#fly', { opacity: 0 }, T.fly - 0.01);
        tl.to('#fly', { opacity: 0, duration: 0.15, ease: 'none' }, T.fly + 0.47);
        tl.fromTo('#inglow', { opacity: 0, scale: 1.06 }, { opacity: 1, scale: 1, duration: 0.18 }, T.fly + 0.5);
        tl.to('#inglow', { opacity: 0, duration: 0.45 }, T.fly + 0.8);
        tl.to('#phone', { x: -760, opacity: 0, duration: 0.55, ease: 'power2.in' }, T.expand);

        if (D.claims) {
          // Sent: the window moves beside the claims panel.
          var wc = D.L.winClaims, K = D.claims;
          tl.to('#win', { x: wc.x, y: wc.y, scale: wc.s, duration: 0.7, ease: 'power3.inOut' }, T.expand);
          tl.fromTo('#claims-h1', { opacity: 0, x: -20 }, { opacity: 1, x: 0, duration: 0.4 }, K.in);
          tl.fromTo('#pmsg', { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.45, ease: 'power3.out' }, K.in + 0.15);
          tl.to('#pmsg', { opacity: 0, scale: 0.92, duration: 0.3, ease: 'power2.in' }, K.chipsT - 0.1);
          tl.fromTo('.claim', { opacity: 0, y: 26, scale: 0.6 }, { opacity: 1, y: 0, scale: 1, duration: 0.4, ease: 'back.out(1.8)', stagger: 0.16 }, K.chipsT);
          tl.fromTo('#claims-h2', { opacity: 0, x: -20 }, { opacity: 1, x: 0, duration: 0.4 }, K.h2);
          K.srcs.forEach(function (s, i) {
            tl.fromTo('#src-' + i, { opacity: 0, x: -30 }, { opacity: 1, x: 0, duration: 0.4, ease: 'power3.out' }, s);
            tl.fromTo('#src-mark-' + i, { scale: 0 }, { scale: 1, duration: 0.35, ease: 'back.out(2.4)' }, s + 0.4);
          });
          tl.to('#claims', { opacity: 0, x: -40, duration: 0.4, ease: 'power2.in' }, K.out);
          tl.to('#win', Object.assign({ duration: 0.7, ease: 'power3.inOut' }, FULL), K.out);
        } else {
          tl.to('#win', Object.assign({ duration: 0.65, ease: 'power3.inOut' }, FULL), T.expand);
        }

        // ---- Montage: the four real verdict cards.
        if (D.grid) {
          var G = D.grid;
          tl.to('#win', Object.assign({ opacity: 0, duration: 0.45, ease: 'power2.in' }, D.gridWin), G.in);
          tl.fromTo('#grid-bg', { opacity: 0 }, { opacity: 1, duration: 0.4 }, G.in);
          tl.fromTo('#grid-title', { opacity: 0, y: -20 }, { opacity: 1, y: 0, duration: 0.45, ease: 'power3.out' }, G.in + 0.2);
          tl.fromTo('.cell', { opacity: 0, y: 40, scale: 0.92 }, { opacity: 0.45, y: 0, scale: 0.97, duration: 0.5, ease: 'power3.out', stagger: 0.1 }, G.in + 0.35);
          tl.fromTo('.cell img', { filter: 'grayscale(1) brightness(0.55)' }, { filter: 'grayscale(1) brightness(0.55)', duration: 0.01 }, G.in + 0.3);
          G.cells.forEach(function (c, i) {
            tl.to('#cell-' + i, { opacity: 1, scale: 1, duration: 0.4, ease: 'back.out(1.6)' }, c.t);
            tl.to('#cell-' + i + ' img', { filter: 'grayscale(0) brightness(1)', duration: 0.4, ease: 'power2.out' }, c.t);
            tl.fromTo('#stamp-' + i, { opacity: 0, scale: 2.2 }, { opacity: 1, scale: 1, duration: 0.28, ease: 'power3.in' }, c.stamp);
          });
          tl.to(['#grid-title', '.cell'], { opacity: 0, scale: 0.94, duration: 0.35, ease: 'power2.in', stagger: 0.04 }, G.out);
        }
        if (D.bIn !== null) tl.fromTo('#win', Object.assign({ opacity: 0 }, D.gridWin), Object.assign({ opacity: 1, duration: 0.55, ease: 'power3.out', immediateRender: false }, FULL), D.bIn);

        // ---- Hand-over: the page shrinks beside the staff desk, the conversation flies across.
        if (on('#duo')) {
          var wl = D.L.winL, wr = D.L.winR, tw = 420, th = 92;
          tl.fromTo('#duo-bg', { opacity: 0 }, { opacity: 1, duration: 0.4 }, T.duoIn);
          tl.fromTo('#winL', { x: 0, y: -C, scale: 1, borderRadius: 0 }, { x: wl.x, y: wl.y, scale: wl.s, borderRadius: 40, duration: 0.6, ease: 'power3.inOut' }, T.duoIn);
          tl.fromTo('#winR', { x: 1980, y: wr.y, scale: wr.s }, { x: wr.x, duration: 0.55, ease: 'power3.out' }, T.duoIn + 0.2);
          tl.fromTo('#whoL', { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.4, ease: 'power3.out' }, T.duoIn + 0.35);
          tl.fromTo('#whoR', { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.4, ease: 'power3.out' }, T.duoIn + 0.55);
          tl.fromTo('#ticket', { x: D.btn.x - tw / 2, y: D.btn.y - th / 2, scale: 0.2, opacity: 0 }, { scale: 0.8, opacity: 1, duration: 0.2, ease: 'back.out(2)' }, T.ticket);
          tl.to('#ticket', { x: D.row.x - tw / 2, duration: 0.6, ease: 'power1.inOut' }, T.ticket + 0.12);
          tl.to('#ticket', { y: D.apex - th / 2, rotation: -5, duration: 0.3, ease: 'power2.out' }, T.ticket + 0.12);
          tl.to('#ticket', { y: D.row.y - th / 2, rotation: 0, scale: 0.55, duration: 0.3, ease: 'power2.in' }, T.ticket + 0.42);
          tl.to('#ticket', { opacity: 0, duration: 0.18 }, T.land);
          tl.fromTo('#rowglow', { opacity: 0, scale: 1.25 }, { opacity: 1, scale: 1, duration: 0.25, ease: 'back.out(2)' }, T.land);
          tl.to('#rowglow', { opacity: 0, duration: 0.3 }, T.expandB - 0.05);
          tl.to('#whoR .ava', { keyframes: [{ y: -14, duration: 0.14, ease: 'power2.out' }, { y: 0, duration: 0.22, ease: 'bounce.out' }] }, T.land);
          tl.to('#winR', { x: 0, y: -C, scale: 1, borderRadius: 0, duration: 0.55, ease: 'power3.inOut' }, T.expandB);
          tl.to('#winL', { x: -900, opacity: 0, duration: 0.45, ease: 'power2.in' }, T.expandB);
          tl.to(['#whoL', '#whoR'], { opacity: 0, duration: 0.25 }, T.expandB);
        }

        // ---- Page switches: the old page is pushed out, the new one comes in.
        D.pushes.forEach(function (p, i) {
          tl.fromTo('#push-' + i, { x: 0, scale: 1, opacity: 1 }, { x: -2000, scale: 0.9, duration: 0.62, ease: 'power3.inOut' }, p);
          tl.fromTo('#win', { x: 2000, y: -C, scale: 0.9, borderRadius: 32 }, Object.assign({ duration: 0.62, ease: 'power3.inOut', immediateRender: false }, FULL), p);
        });

        // ---- Who holds the conversation (after "Nhận chat").
        if (D.owner) {
          var O = D.owner;
          tl.fromTo('#owner', { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.45, ease: 'power3.out' }, O.in);
          tl.fromTo('#own-lan-badge', { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.35, ease: 'back.out(2.2)' }, O.in + 0.35);
          tl.fromTo('#own-ai', { opacity: 1 }, { opacity: 0.55, duration: 0.4 }, O.in + 0.7);
          tl.fromTo('#own-ai-badge', { scale: 1.3 }, { scale: 1, duration: 0.3, ease: 'back.out(2)' }, O.in + 0.7);
          tl.to('#owner', { opacity: 0, y: 20, duration: 0.35, ease: 'power2.in' }, O.out - 0.35);
        }

        // ---- ②→③: the cast, then an iris from cô Tư into the scammer's channel.
        if (D.cast) {
          var K2 = D.cast;
          tl.fromTo('#cast', { opacity: 0, x: 40 }, { opacity: 1, x: 0, duration: 0.45, ease: 'power3.out' }, K2.in);
          tl.fromTo('#cast-scam', { opacity: 0, x: 30 }, { opacity: 1, x: 0, duration: 0.4, ease: 'power3.out' }, K2.scamT);
          tl.to('#cast', { opacity: 0, x: 40, duration: 0.4, ease: 'power2.in' }, K2.out - 0.4);
        }
        if (D.iris) {
          var I = D.iris, at = ' at ' + I.x + 'px ' + I.y + 'px)';
          tl.fromTo('#win', { clipPath: 'circle(0px' + at }, { clipPath: 'circle(2300px' + at, duration: 0.85, ease: 'power2.in', immediateRender: false }, I.t);
          tl.set('#win', { clipPath: 'none' }, I.t + 0.86);
        }

        // ---- ③→④: the account into the warning list; the loop closes.
        if (D.loopFx) {
          var X = D.loopFx;
          tl.fromTo('#loop-bg', { opacity: 0 }, { opacity: 1, duration: 0.35 }, X.in);
          tl.fromTo('#lr-node-0, #lr-node-1, #lr-node-2, #lr-node-3, #loop-ring .ring__label', { opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1, duration: 0.4, ease: 'back.out(1.8)', stagger: 0.06 }, X.in + 0.1);
          tl.fromTo('#shield', { opacity: 0, scale: 0.5 }, { opacity: 1, scale: 1, duration: 0.4, ease: 'back.out(2)' }, X.in + 0.2);
          tl.fromTo('#acct', { x: 1980, y: 300, opacity: 1, scale: 1 }, { x: 760, y: 300, duration: 0.45, ease: 'power3.out' }, X.chip);
          tl.to('#acct', { x: 800, y: 400, scale: 0.2, opacity: 0, duration: 0.35, ease: 'power2.in' }, X.chip + 0.6);
          tl.to('#shield', { keyframes: [{ scale: 1.18, duration: 0.14 }, { scale: 1, duration: 0.3, ease: 'back.out(2)' }] }, X.chip + 0.9);
          tl.fromTo('#loop-msg', { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.35 }, X.chip + 0.95);
          tl.to('#lr-arc', { strokeDashoffset: 0, duration: 0.6, ease: 'power2.inOut' }, X.close);
          tl.to('#lr-node-0', { keyframes: [{ scale: 1.25, borderColor: '#3b82f6', duration: 0.15 }, { scale: 1, duration: 0.3, ease: 'back.out(2)' }] }, X.close + 0.55);
          tl.to('#loopfx', { opacity: 0, duration: 0.4, ease: 'power2.in' }, X.out - 0.4);
        }

        // ---- End card.
        if (D.end) {
          var e0 = D.end.start;
          tl.fromTo('#end', { opacity: 0 }, { opacity: 1, duration: 0.45 }, e0);
          tl.fromTo('#er-node-0, #er-node-1, #er-node-2, #er-node-3, #end-steps', { opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1, duration: 0.4, ease: 'back.out(1.8)', stagger: 0.07 }, e0 + 0.2);
          tl.to('#er-arc', { strokeDashoffset: 0, duration: 0.8, ease: 'power2.inOut' }, e0 + 0.8);
          tl.fromTo('#end-col .brand, #end-col .quote span', { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.55, ease: 'power3.out', stagger: 0.15 }, e0 + 0.3);
          tl.fromTo('#end-col .num', { opacity: 0, y: 26 }, { opacity: 1, y: 0, duration: 0.5, ease: 'power3.out', stagger: 0.1 }, e0 + 0.9);
          D.counts.forEach(function (id, i) {
            var el = document.getElementById(id), target = parseInt(el.getAttribute('data-to'), 10);
            if (!isFinite(target)) return;
            var b = { v: 0 };
            tl.fromTo(b, { v: 0 }, { v: target, duration: 1.2, ease: 'power2.out', immediateRender: false, onUpdate: function () { el.textContent = String(Math.round(b.v)); } }, e0 + 1.0 + i * 0.1);
          });
          tl.fromTo('#end-col .link, #end-col .endnote', { opacity: 0 }, { opacity: 1, duration: 0.5, stagger: 0.1 }, e0 + 1.1);
          if (on('#end-scope')) tl.fromTo('#end-scope', { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.5, ease: 'power2.out' }, e0 + 1.1);
        }

        // ---- Camera moves on key moments (the wrapper inside the window moves, never the video).
        D.zooms.forEach(function (m) {
          tl.to('#cam', { scale: m.scale, x: m.x, y: m.y, duration: m.ease, ease: 'power2.inOut' }, m.start);
          if (m.end !== null) tl.to('#cam', { scale: 1, x: 0, y: 0, duration: m.ease, ease: 'power2.inOut' }, Math.max(m.start + m.ease, m.end - m.ease));
        });

        // ---- Band: tracker, captions, who is acting; labels over the product.
        tl.fromTo('#tracker', { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.4, ease: 'power2.out' }, D.trackerIn);
        function nodeState(i, s, at, dur) {
          var css = s === 'active' ? { backgroundColor: '#ffffff', borderColor: '#ffffff', color: '#0f172a', scale: 1.12 }
                  : s === 'done' ? { backgroundColor: '#2563eb', borderColor: '#2563eb', color: '#ffffff', scale: 1 }
                  : { backgroundColor: '#0f172a', borderColor: 'rgba(148,163,184,.55)', color: '#94a3b8', scale: 1 };
          tl.to('#trk-' + i, Object.assign({ duration: dur, ease: 'back.out(2)' }, css), at);
        }
        for (var i = 0; i < D.act0; i++) nodeState(i, 'done', 0, 0);
        nodeState(D.act0, 'active', D.trackerIn, 0.3);
        tl.set('#trk-fill', { width: D.act0 * 80 }, 0);
        tl.fromTo('#trk-label-' + D.act0, { opacity: 0, x: -10 }, { opacity: 1, x: 0, duration: 0.35 }, D.trackerIn);
        D.acts.forEach(function (a) {
          tl.to('#trk-fill', { width: a.idx * 80, duration: 0.5, ease: 'power2.inOut' }, a.t);
          nodeState(a.idx - 1, 'done', a.t, 0.25);
          nodeState(a.idx, 'active', a.t + 0.35, 0.35);
          tl.to('#trk-label-' + (a.idx - 1), { opacity: 0, x: -10, duration: 0.25 }, a.t);
          tl.fromTo('#trk-label-' + a.idx, { opacity: 0, x: 14 }, { opacity: 1, x: 0, duration: 0.35, ease: 'power2.out' }, a.t + 0.3);
        });
        D.cues.forEach(function (s, i) { tl.fromTo('#cue-' + i + ' span', { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.2, ease: 'power1.out' }, s); });
        D.speakers.forEach(function (s, i) { tl.fromTo('#spk-' + i, { opacity: 0, x: 24 }, { opacity: 1, x: 0, duration: 0.35, ease: 'power3.out' }, s); });
        D.notes.forEach(function (s, i) { tl.fromTo('#note-' + i, { opacity: 0, y: -14 }, { opacity: 1, y: 0, duration: 0.3, ease: 'power2.out' }, s); });
        D.fast.forEach(function (s, i) { tl.fromTo('#fast-' + i, { opacity: 0, scale: 0.9 }, { opacity: 1, scale: 1, duration: 0.18, ease: 'power2.out' }, s); });
        D.zlabels.forEach(function (s, i) { tl.fromTo('#zlabel-' + i, { opacity: 0, y: -10 }, { opacity: 1, y: 0, duration: 0.3, ease: 'power2.out' }, s); });
        if (D.skip) tl.fromTo('#skip', { opacity: 0, y: -14 }, { opacity: 1, y: 0, duration: 0.3, ease: 'power2.out' }, D.skip.start);
        if (D.scopeShop) {
          tl.fromTo('#scope', { opacity: 0, y: -14 }, { opacity: 1, y: 0, duration: 0.35, ease: 'power2.out' }, D.scopeShop.start);
          tl.to('#scope', { opacity: 0, y: -10, duration: 0.3, ease: 'power2.in' }, D.scopeShop.end - 0.3);
        }
        tl.fromTo('#fade', { opacity: 0 }, { opacity: 1, duration: 0.45, ease: 'power1.in' }, D.dur - 0.45);

        window.__timelines = window.__timelines || {};
        window.__timelines['main'] = tl;
        tl.seek(0);
      })();
    </script>
  </body>
</html>
`;
}
