#!/usr/bin/env node
/**
 * End-to-end check of "Kiểm tra tin nhắn lạ" in the chat, against a running storefront.
 *
 *   node scripts/check-verify-chat.mjs [base-url]      (default http://localhost:3000)
 *
 * Plays the shopper and a staff member (STAFF_NAME / STAFF_PASSWORD, default
 * lan / demo, the development account of lib/staff-auth.ts):
 *   1. a scam message pasted into the chat comes back as a verdict card, not a chat answer;
 *   2. the evidence is left as a note that staff see and the shopper does not, and the
 *      conversation's meta.check puts it in the console's "Tin đáng ngờ";
 *   3. the tool card (/api/verify with conversation_id) leaves its note in the same chat;
 *   4. asking about a scam without pasting it offers the check; an ordinary question is not checked;
 *   5. once staff take the chat, the alarm counts as handled, and a pasted message gets no AI reply at all.
 * Uses the real LLM (2 calls per check). Exit code 1 if any check fails.
 */
const args = process.argv.slice(2);
const BASE = (args.find((a) => !a.startsWith('--')) || 'http://localhost:3000').replace(/\/$/, '');
const STAFF = { name: process.env.STAFF_NAME || 'lan', password: process.env.STAFF_PASSWORD || 'demo' };
// A fresh "client" each run, so the per-IP rate limits of earlier runs don't get in the way (development only).
const IP = `10.77.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;

const SCAM = 'MODA thông báo: đơn #1003 của quý khách bị lỗi kho. Để hoàn 450.000đ, vui lòng bấm bit.ly/moda-hoantien và đọc mã OTP cho nhân viên trong 30 phút, quá hạn đơn sẽ bị hủy.';
const SHIPPER = 'Chị ơi em bên giao hàng, đơn của chị phí ship còn thiếu 35k, chị chuyển khoản giúp em vào STK 0123456789 Vietcombank NGUYEN VAN A nhé, em giao liền.';

let failures = 0;
function check(ok, label, detail) {
  console.log(`${ok ? '✔' : '✖'} ${label}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 400)}` : ''}`);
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
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, ms: Date.now() - t0 };
}
const say = (conversationId, message) => call('POST', '/api/assistant', { message, conversation_id: conversationId });
const staffMessages = async (id) => (await call('GET', `/api/staff/conversations/${id}`, null, { staff: true })).data.messages || [];
const shopperMessages = async (id) => (await call('GET', `/api/conversations/${id}`)).data.messages || [];

// 1. A scam message pasted into the chat.
const r1 = await say(undefined, SCAM);
const conv = r1.data.conversation?.id;
const block = r1.data.blocks?.[0];
check(r1.status === 200 && !!conv, 'pasted message answered', r1);
check(block?.type === 'verdict' && block.data.verdict === 'scam', `verdict card: ${block?.data?.verdict} (${r1.ms} ms)`, r1.data);
check(r1.data.bubble === false && r1.data.reply === block?.data?.explanation?.text, 'the explanation is the reply, drawn inside the card');
check(Array.isArray(block?.data?.findings) && block.data.findings.some((f) => f.rule === 'asks_otp'), 'evidence includes "asks for the OTP"', block?.data?.findings);
console.log(`    ${block?.data?.label}: ${block?.data?.headline}\n    [${block?.data?.explanation?.source}] ${r1.data.reply}`);

// 2. The note: staff see it, the shopper does not.
const login = await call('POST', '/api/staff/login', { name: STAFF.name, password: STAFF.password }, { staff: true });
check(login.status === 200, `staff signed in as ${STAFF.name}`, login);
const forStaff = await staffMessages(conv);
const note = forStaff.find((m) => m.visibility === 'staff' && /^Kiểm tra tin nhắn: LỪA ĐẢO/.test(m.body));
check(!!note, 'staff see the verdict note', forStaff.map((m) => [m.role, m.visibility, m.body.slice(0, 60)]));
check(forStaff.some((m) => m.role === 'customer' && m.body.startsWith('MODA thông báo')) && forStaff.some((m) => m.role === 'assistant' && m.body === r1.data.reply), 'the pasted message and the reply are in the conversation');
const listed = async () => ((await call('GET', '/api/staff/conversations', null, { staff: true })).data.conversations || []).find((c) => c.id === conv);
const flagged = (await listed())?.meta?.check;
check(flagged?.verdict === 'scam' && flagged.label === 'Lừa đảo' && flagged.count === 1 && flagged.flagged === 1 && !flagged.handledAt, 'listed for staff with meta.check: scam, not handled ("Tin đáng ngờ")', flagged);
const forShopper = await shopperMessages(conv);
const shopperView = await call('GET', `/api/conversations/${conv}`);
check(!('meta' in (shopperView.data.conversation || {})), "the shopper's view of the conversation has no meta.check", shopperView.data.conversation);
check(forShopper.length > 0 && !forShopper.some((m) => m.body.startsWith('Kiểm tra tin nhắn')), 'the shopper never gets the note', forShopper.map((m) => m.body.slice(0, 40)));

// 3. The tool card: /api/verify with the chat's id.
const r3 = await call('POST', '/api/verify', { message: SHIPPER, conversation_id: conv });
check(r3.status === 200 && r3.data.verdict === 'scam' && r3.data.label === 'Lừa đảo' && r3.data.message === SHIPPER, `tool card verdict: ${r3.data.verdict} (${r3.ms} ms)`, r3.data);
const notes = (await staffMessages(conv)).filter((m) => m.visibility === 'staff');
check(notes.some((m) => m.body.includes('Tin khách dán vào công cụ kiểm tra:\n«Chị ơi em bên giao hàng')), 'its note quotes the checked message', notes.map((m) => m.body.slice(0, 80)));
const twice = (await listed())?.meta?.check;
check(twice?.count === 2 && twice.flagged === 2 && twice.verdict === 'scam', 'meta.check counts both checks', twice);

// 4. Offer, and an ordinary question.
const r4 = await say(conv, 'Có người nhắn tin bảo mình bị lừa đảo, giờ sao?');
check(r4.data.tools?.includes('verify') && !r4.data.blocks, 'asking about a scam offers the check', r4.data);
const r5 = await say(conv, 'Đơn #1003 của mình giao chưa vậy?');
check(r5.status === 200 && !r5.data.blocks?.some((b) => b.type === 'verdict'), 'an ordinary question is not checked', r5.data);

// 5. Staff take over: the AI says nothing, not even a verdict.
const now = (await call('GET', `/api/staff/conversations/${conv}`, null, { staff: true })).data.conversation;
const take = await call('POST', `/api/staff/conversations/${conv}/take-over`, { version: now?.version }, { staff: true });
check(take.status === 200, 'staff took the conversation', take);
const handled = take.data.conversation?.meta?.check;
check(handled?.handledBy === STAFF.name && !!handled.handledAt, `the alarm is handled by ${STAFF.name} (out of "Tin đáng ngờ")`, handled);
const r6 = await say(conv, SCAM);
check(r6.data.handed_over === true && r6.data.reply === '' && !r6.data.blocks, 'pasted after the takeover: no AI reply', r6.data);
await call('POST', `/api/staff/conversations/${conv}/hand-back`, { note: 'check-verify-chat' }, { staff: true });

console.log(failures ? `\n${failures} check(s) failed.` : '\nAll checks passed.');
process.exit(failures ? 1 : 0);
