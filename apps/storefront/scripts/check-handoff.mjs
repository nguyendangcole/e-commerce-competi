#!/usr/bin/env node
/**
 * End-to-end check of the AI → staff hand-over against a running storefront.
 *
 *   node scripts/check-handoff.mjs [base-url] [--race]
 *
 *   base-url  default http://localhost:3000
 *   --race    also checks a reply that is still being written when staff take
 *             over. Start the server with ASSISTANT_REPLY_DELAY_MS=1500 for
 *             that (development only; ignored in production).
 *
 * Staff account: STAFF_NAME / STAFF_PASSWORD (default lan / demo, the
 * development account of lib/staff-auth.ts).
 *
 * It plays the shopper and a staff member and counts every AI message written
 * after the takeover: that count must be 0. Exit code 1 if any check fails.
 */
const args = process.argv.slice(2);
const BASE = (args.find((a) => !a.startsWith('--')) || 'http://localhost:3000').replace(/\/$/, '');
const RACE = args.includes('--race');
const STAFF = { name: process.env.STAFF_NAME || 'lan', password: process.env.STAFF_PASSWORD || 'demo' };

let failures = 0;
function check(ok, label, detail) {
  console.log(`${ok ? '✔' : '✖'} ${label}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
  if (!ok) failures++;
}

let cookie = '';
async function call(method, path, body, { staff = false } = {}) {
  const headers = { Accept: 'application/json' };
  if (body) headers['Content-Type'] = 'application/json';
  if (staff && cookie) headers.Cookie = cookie;
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const setCookie = res.headers.getSetCookie?.() || [];
  if (setCookie.length) cookie = setCookie.map((c) => c.split(';')[0]).join('; ');
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}
const say = (conversationId, message) => call('POST', '/api/assistant', { message, conversation_id: conversationId });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  console.log(`Storefront: ${BASE}\n`);

  // 1. The shopper chats with the AI.
  const first = await say(undefined, 'Xin chào, shop có áo sơ mi trắng không?');
  check(first.status === 200 && first.data.conversation?.id, 'the assistant answers and starts a conversation', first.data);
  const id = first.data.conversation?.id;
  if (!id) return;
  check(first.data.conversation.owner === 'assistant' && first.data.reply, 'the assistant owns it and replied');

  // 2. The shopper asks for a person.
  const ask = await say(id, 'Cho tôi gặp nhân viên');
  check(ask.data.conversation?.waitingHuman === true, 'asking for a person flags the conversation', ask.data.conversation);
  check(Boolean(ask.data.reply), 'the assistant says a person is coming');

  // 3. A staff member signs in and sees the shopper waiting.
  const login = await call('POST', '/api/staff/login', STAFF, { staff: true });
  check(login.status === 200, `staff "${STAFF.name}" signs in`, login.data);
  const list = await call('GET', '/api/staff/conversations', undefined, { staff: true });
  const listed = list.data.conversations?.find((c) => c.id === id);
  check(listed?.waitingHuman === true, 'the conversation is listed as waiting for a person', listed);

  // 4. They take over.
  const take = await call('POST', `/api/staff/conversations/${id}/take-over`, { version: listed?.version }, { staff: true });
  check(take.status === 200 && take.data.conversation?.owner === 'staff', 'take-over: the staff member owns it', take.data);
  const second = await call('POST', `/api/staff/conversations/${id}/take-over`, { version: listed?.version }, { staff: true });
  check(second.status === 200, 'taking it again yourself is harmless');

  // 5. The shopper keeps writing: the AI must stay silent.
  let silent = 0;
  for (const m of ['alo', 'Có người nhắn tôi bấm link để nhận hoàn tiền đơn #1003', 'còn đó không?']) {
    const r = await say(id, m);
    if (r.data.handed_over === true && r.data.reply === '') silent++;
  }
  check(silent === 3, 'the AI stays silent for 3 messages after the takeover', { silent });

  // 6. The staff member replies; the shopper's poll gets it.
  const reply = await call('POST', `/api/staff/conversations/${id}/reply`, { body: 'Dạ em là Lan, em kiểm tra đơn #1003 cho anh/chị ngay ạ.' }, { staff: true });
  check(reply.status === 200 && reply.data.message?.role === 'staff', 'the staff member replies', reply.data);
  const poll = await call('GET', `/api/conversations/${id}`);
  const staffMsgs = (poll.data.messages || []).filter((m) => m.role === 'staff');
  check(staffMsgs.length === 1 && staffMsgs[0].author === STAFF.name, 'the shopper sees the staff reply', poll.data.messages);
  check(poll.data.conversation?.owner === 'staff' && poll.data.conversation?.staff === STAFF.name, 'the shopper sees who is helping');

  // 7. Count AI messages written after the takeover.
  const detail = await call('GET', `/api/staff/conversations/${id}`, undefined, { staff: true });
  const all = detail.data.messages || [];
  const takeoverAt = all.findIndex((m) => m.role === 'customer' && m.body === 'alo');
  const leaks = all.slice(takeoverAt).filter((m) => m.role === 'assistant' && m.visibility === 'all').length;
  check(takeoverAt >= 0 && leaks === 0, 'AI messages to the shopper after the takeover: 0', { leaks });

  // 8. Hand back: the AI answers again.
  const back = await call('POST', `/api/staff/conversations/${id}/hand-back`, { note: 'Đã xử lý' }, { staff: true });
  check(back.data.conversation?.owner === 'assistant', 'hand-back: the assistant owns it again', back.data);
  const after = await say(id, 'Cảm ơn shop');
  check(after.data.handed_over !== true && Boolean(after.data.reply), 'the assistant answers again after the hand-back', after.data);

  // 9. Another staff member cannot take a conversation that is taken.
  const third = await say(undefined, 'Xin chào');
  const tid = third.data.conversation?.id;
  await call('POST', `/api/staff/conversations/${tid}/take-over`, { version: 0 }, { staff: true });
  const stale = await call('POST', `/api/staff/conversations/${tid}/hand-back`, {}, { staff: true });
  const retake = await call('POST', `/api/staff/conversations/${tid}/take-over`, { version: 0 }, { staff: true });
  check(stale.status === 200 && retake.status === 409, 'a take-over with an out-of-date version is refused (409)', retake.data);

  if (RACE) {
    // 10. A reply still being written when staff take over never reaches the shopper.
    const r0 = await say(undefined, 'Xin chào');
    const rid = r0.data.conversation?.id;
    const pending = say(rid, 'Áo khoác nào ấm nhất?');
    await sleep(300);
    const t = await call('POST', `/api/staff/conversations/${rid}/take-over`, {}, { staff: true });
    const late = await pending;
    check(t.status === 200, 'race: staff take over while the AI is still writing');
    check(late.data.handed_over === true && late.data.dropped === true && late.data.reply === '', 'race: the late AI reply is dropped, not sent', late.data);
    const d = await call('GET', `/api/staff/conversations/${rid}`, undefined, { staff: true });
    const assistantMsgs = (d.data.messages || []).filter((m) => m.role === 'assistant').length;
    check(d.data.droppedReplies >= 1 && assistantMsgs === 1, 'race: the drop is recorded and only the first reply is stored', { dropped: d.data.droppedReplies, assistantMsgs });
  }

  console.log(`\n${failures ? `${failures} check(s) failed` : 'All checks passed'}.`);
}

main()
  .catch((err) => {
    console.error(err);
    failures++;
  })
  .finally(() => process.exit(failures ? 1 : 0));
