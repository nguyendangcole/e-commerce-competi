/**
 * Title and end cards: small local pages in the staff console's palette
 * (app/staff/staff.css) and the storefront's font (Inter), recorded by the
 * same Chrome as the product. Plain HTML, set with page.setContent.
 */
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const BASE = `
<!doctype html><html lang="vi"><head><meta charset="utf-8">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=block" rel="stylesheet">
<style>
  :root { --bg:#f4f5f7; --panel:#fff; --text:#111827; --text2:#374151; --muted:#6b7280; --line:#e5e7eb;
          --accent:#2563eb; --accent-soft:#eff4ff; --brand:#e11d48; --danger:#b91c1c; --ok:#15803d; }
  * { box-sizing: border-box; margin: 0; }
  html, body { width: 1280px; height: 624px; overflow: hidden; }
  body { font-family: Inter, 'Helvetica Neue', Arial, sans-serif; color: var(--text); background: var(--bg);
         display: flex; align-items: center; justify-content: center; -webkit-font-smoothing: antialiased; }
  .card { width: 1120px; padding: 40px 56px; border-radius: 28px; background: var(--panel); border: 1px solid var(--line);
          box-shadow: 0 30px 80px rgba(17,24,39,.08); }
  /* Nothing shows until the fonts are in and body gets .play (lib/render-card.mjs, record.mjs). */
  body:not(.play) .card { opacity: 0; }
  body.play .card { animation: rise .9s cubic-bezier(.2,.7,.2,1) both; }
  @keyframes rise { from { opacity: 0; transform: translateY(18px); } to { opacity: 1; transform: none; } }
  body.play .fade { animation: fade 1s ease .35s both; } body.play .fade2 { animation: fade 1s ease .75s both; } body.play .fade3 { animation: fade 1s ease 1.15s both; }
  @keyframes fade { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
  .brand { display: flex; align-items: center; gap: 14px; font-weight: 800; letter-spacing: .14em; font-size: 20px; }
  .mark { width: 44px; height: 44px; border-radius: 12px; display: grid; place-items: center; color: #fff; background: var(--text);
          font-weight: 800; letter-spacing: 0; box-shadow: inset 0 -4px 0 var(--brand); }
  .kicker { margin-top: 24px; color: var(--accent); font-weight: 700; font-size: 18px; letter-spacing: .02em; }
  h1 { margin-top: 8px; font-size: 44px; line-height: 1.12; letter-spacing: -.02em; font-weight: 800; }
  .lead { margin-top: 14px; font-size: 20px; line-height: 1.5; color: var(--text2); max-width: 900px; }
  .pillars { margin-top: 24px; display: flex; gap: 14px; flex-wrap: wrap; }
  .pill { padding: 12px 18px; border-radius: 999px; background: var(--accent-soft); color: #1e3a8a; font-weight: 600; font-size: 18px; }
  .foot { margin-top: 24px; padding-top: 16px; border-top: 1px solid var(--line); color: var(--muted); font-size: 15px; line-height: 1.55;
          display: flex; justify-content: space-between; gap: 24px; }
  .quote { margin-top: 20px; font-size: 36px; line-height: 1.22; font-weight: 800; letter-spacing: -.015em; }
  .quote em { font-style: normal; color: var(--accent); }
  .nums { margin-top: 22px; display: grid; grid-template-columns: repeat(var(--n, 3), 1fr); gap: 14px; }
  .num { padding: 16px 18px; border-radius: 16px; background: var(--bg); border: 1px solid var(--line); }
  .num strong { display: block; font-size: 36px; font-weight: 800; letter-spacing: -.02em; color: var(--text); }
  .num span { display: block; margin-top: 4px; font-size: 15.5px; font-weight: 600; color: var(--text2); line-height: 1.35; }
  .num small { display: block; margin-top: 7px; font-size: 12.5px; color: var(--muted); line-height: 1.4; }
  .link { margin-top: 20px; font-size: 22px; font-weight: 700; color: var(--accent); }
  .link.placeholder { color: var(--muted); font-weight: 600; font-style: italic; }
</style></head><body>`;

export function titleCard() {
  return `${BASE}
  <main class="card">
    <div class="brand"><span class="mark">M</span>MODA</div>
    <p class="kicker fade">MoMo Tech Contest 2026 · Trợ lý AI · Chống lừa đảo</p>
    <h1 class="fade">Bàn làm việc chung giữa AI và con người<br>chống lừa đảo mạo danh shop</h1>
    <p class="lead fade2">Khách dán tin nhắn lạ vào trợ lý chính thức của shop. AI đối chiếu với dữ liệu thật, nhân viên nhận chat khi cần, và mồi nhử AI thu bằng chứng từ kẻ gian.</p>
    <div class="pillars fade3"><span class="pill">Xác minh với chính chủ</span><span class="pill">Bàn giao đáng tin cậy</span><span class="pill">Mồi nhử thu bằng chứng</span></div>
    <div class="foot fade3"><span>Quay sản phẩm đang chạy thật. Dữ liệu demo tự tạo: khách, đơn hàng, số điện thoại, số tài khoản đều giả lập.</span></div>
  </main></body></html>`;
}

export function endCard(config) {
  const nums = config.numbers
    .map((n) => `<div class="num"><strong>${esc(n.value)}</strong><span>${esc(n.label)}</span><small>${esc(n.detail)}</small></div>`)
    .join('');
  const link = config.liveUrl ? `<p class="link fade3">Dùng thử: ${esc(config.liveUrl)}</p>` : `<p class="link placeholder fade3">${esc(config.liveUrlPlaceholder)}</p>`;
  return `${BASE}
  <main class="card">
    <div class="brand"><span class="mark">M</span>MODA</div>
    <p class="quote fade"><em>AI làm phần lớn việc.</em><br>Con người quyết định ở những điểm quan trọng.</p>
    <div class="nums fade2" style="--n:${config.numbers.length}">${nums}</div>
    ${link}
    <div class="foot fade3"><span>${esc(config.numbersNote)} Giọng đọc tạo bằng Gemini TTS. Kẻ gian trong video do thành viên đội đóng vai; cô Tư là AI đóng vai nhân vật hư cấu.</span></div>
  </main></body></html>`;
}
