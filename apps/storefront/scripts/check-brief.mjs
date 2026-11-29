#!/usr/bin/env node
/**
 * End-to-end check of the staff briefing card (lib/brief) against a running storefront, with the real LLM.
 *
 *   node scripts/check-brief.mjs [base-url]      (default http://localhost:3000)
 *
 *   1. A shopper pastes a scam message, then writes that they are scared and want a person:
 *      the card is written in the background and appears for staff, not for the shopper.
 *   2. The "Gặp nhân viên" button (from the verdict card) also gets a card.
 *   3. After new messages, "Tóm tắt lại" rewrites it to cover them.
 * Staff account: STAFF_NAME / STAFF_PASSWORD (default lan / demo). Exit code 1 if any check fails.
 */
const args = process.argv.slice(2);
const BASE = (args.find((a) => !a.startsWith('--')) || 'http://localhost:3000').replace(/\/$/, '');
const STAFF = { name: process.env.STAFF_NAME || 'lan', password: process.env.STAFF_PASSWORD || 'demo' };
const IP = `10.99.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const SCAM = 'MODA thông báo: đơn #1003 của quý khách bị lỗi kho. Để hoàn 450.000đ, vui lòng bấm bit.ly/moda-hoantien và đọc mã OTP cho nhân viên trong 30 phút.';
const MOODS = ['calm', 'worried', 'upset', 'urgent'];

let failures = 0;
function check(ok, label, detail) {
  console.log(`${ok ? '✔' : '✖'} ${label}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 500)}` : ''}`);
  if (!ok) failures++;
}
let cookie = '';
async function call(method, path, body, { staff = false } = {}) {
  const headers = { Accept: 'application/json', 'X-Forwarded-For': IP };
  if (body) headers['Content-Type'] = 'application/json';
  if (staff && cookie) headers.Cookie = cookie;
  const t0 = Date.now();
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const setCookie = res.headers.getSetCookie?.() || [];
  if (setCookie.length) cookie = setCookie.map((c) => c.split(';')[0]).join('; ');
  return { status: res.status, data: await res.json().catch(() => ({})), ms: Date.now() - t0 };
}
const staffView = async (id) => (await call('GET', `/api/staff/conversations/${id}`, null, { staff: true })).data;
async function waitForBrief(id, newerThan = '') {
  for (let i = 0; i < 40; i++) {
    const b = (await staffView(id)).conversation?.meta?.brief;
    if (b && b.at > newerThan) return b;
    await new Promise((r) => setTimeout(r, 500));
  }
  return null;
}
const show = (b) => b && console.log(`    [${b.source}, ${b.mood}] ${b.need}\n${b.facts.map((f) => `      - ${f}`).join('\n')}\n    Nên làm: ${b.next}`);
const good = (b) => !!b && b.need.trim() && b.next.trim() && MOODS.includes(b.mood) && Array.isArray(b.facts) && b.facts.length <= 4;

const login = await call('POST', '/api/staff/login', STAFF, { staff: true });
check(login.status === 200, `staff signed in as ${STAFF.name}`, login);

// 1. Asked in the chat.
const r1 = await call('POST', '/api/assistant', { message: SCAM });
const id = r1.data.conversation?.id;
check(r1.data.blocks?.[0]?.data?.verdict === 'scam', 'the shopper pasted a scam message (verdict: scam)');
const t0 = Date.now();
const r2 = await call('POST', '/api/assistant', { message: 'Trời ơi tôi lỡ bấm vào link đó rồi, cho tôi gặp nhân viên gấp!', conversation_id: id });
check(r2.data.conversation?.waitingHuman === true, `asked for a person in the chat (answered in ${r2.ms} ms, the card is not waited for)`, r2.data);
const b1 = await waitForBrief(id);
check(good(b1), `the card appears for staff (${Date.now() - t0} ms after asking)`, b1);
check(b1?.source === 'llm', 'written by the LLM (it passed the checks)', b1);
check(['worried', 'urgent', 'upset'].includes(b1?.mood), `mood reads the panic: ${b1?.mood}`, b1);
show(b1);
const mine = await call('GET', `/api/conversations/${id}`);
check(!JSON.stringify(mine.data).includes('brief') && !('meta' in (mine.data.conversation || {})), "the shopper's view has no card");
const list = (await call('GET', '/api/staff/conversations', null, { staff: true })).data.conversations || [];
check(list.find((c) => c.id === id)?.meta?.brief?.need === b1?.need, 'the list has it too ("Khách cần người" shows the one-line need)');

// 2. The button on the verdict card.
const r3 = await call('POST', '/api/assistant', { message: 'Chị ơi em bên giao hàng, đơn còn thiếu 35k phí ship, chị chuyển khoản vào STK 0123456789 Vietcombank giúp em nha.' });
const id2 = r3.data.conversation?.id;
await call('POST', `/api/conversations/${id2}/human`, { reason: 'verify:scam' });
const b2 = await waitForBrief(id2);
check(good(b2), 'the "Gặp nhân viên" button also gets a card', b2);
show(b2);

// 3. New messages, then "Tóm tắt lại".
await call('POST', '/api/assistant', { message: 'Tôi còn nhập cả số thẻ ngân hàng vào trang đó nữa.', conversation_id: id });
const before = (await staffView(id)).conversation?.meta?.brief;
const again = await call('POST', `/api/staff/conversations/${id}/brief`, {}, { staff: true });
const b3 = again.data.conversation?.meta?.brief;
check(again.status === 200 && good(b3) && b3.upTo > before.upTo && b3.at > before.at, `"Tóm tắt lại" covers the new messages (${again.ms} ms)`, again.data);
check(/thẻ/i.test([b3?.need, ...(b3?.facts || []), b3?.next].join(' ')), 'and mentions the card number the shopper typed in', b3);
show(b3);

console.log(failures ? `\n${failures} check(s) failed.` : '\nAll checks passed.');
process.exit(failures ? 1 : 0);
