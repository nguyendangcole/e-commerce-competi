// Run: npm test   (node --test, Node >= 22.18 strips the TypeScript types)
// What the browser, the chat and the staff console get from a message check (lib/verify/view.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ruleClaims } from '../lib/verify/claims.ts';
import { templateExplanation } from '../lib/verify/explain.ts';
import { checkClaims, officialChannels } from '../lib/verify/rules.ts';
import { checkHandled, mergeCheck, recordCheck, VERIFY_OFFER_REPLY, verifyChatReply, verifyNote, verifyView } from '../lib/verify/view.ts';
import { ConversationStore } from '../lib/conversations/store.ts';

const { samples } = JSON.parse(readFileSync(new URL('./fixtures/claim-samples.json', import.meta.url), 'utf8'));
const channels = officialChannels({ shop: { name: 'MODA', phone: '1900 1234', email: 'hello@moda.store' }, extra: { domains: ['modastore.vn'] } });
function outcome(id, explanation) {
  const text = samples.find((s) => s.id === id).text;
  const claims = { ...ruleClaims(text, { shopName: 'MODA' }), source: 'llm', model: 'gemini-test' };
  const result = checkClaims(claims, { channels });
  return { text, claims, result, explanation: explanation ?? { text: templateExplanation(result), source: 'template', model: null } };
}

test('the view has the verdict, its label, the evidence and what was read, nothing internal', () => {
  const o = outcome('scam-refund-otp');
  const v = verifyView(o);
  assert.equal(v.verdict, 'scam');
  assert.equal(v.label, 'Lừa đảo');
  assert.equal(v.headline, o.result.headline);
  assert.deepEqual(v.findings, o.result.findings);
  assert.deepEqual(v.explanation, { text: o.explanation.text, source: 'template' });
  assert.equal(v.source, 'llm');
  assert.deepEqual(Object.keys(v.claims).sort(), ['amounts', 'bankAccounts', 'claimedSender', 'links', 'orderNumbers', 'phones', 'requests', 'topic', 'urgency']);
  assert.equal('model' in v.claims || 'dropped' in v.claims, false);
  assert.equal('message' in v, false, 'no echo unless asked');
  assert.equal(verifyView(o, { message: o.text }).message, o.text);
});

test('in the chat, the reply is the explanation drawn inside the verdict card', () => {
  const o = outcome('scam-shipper-fee', { text: 'Đây là tin nhắn lừa đảo. Bạn đừng chuyển tiền.', source: 'llm', model: 'gemini-test' });
  const r = verifyChatReply(o);
  assert.equal(r.reply, 'Đây là tin nhắn lừa đảo. Bạn đừng chuyển tiền.');
  assert.equal(r.bubble, false);
  assert.equal(r.blocks.length, 1);
  assert.equal(r.blocks[0].type, 'verdict');
  assert.equal(r.blocks[0].data.verdict, 'scam');
  assert.equal(r.source, 'ai');
  assert.deepEqual([r.products, r.links, r.followups, r.tools], [[], [], [], []]);
  assert.equal(verifyChatReply({ ...o, claims: { ...o.claims, source: 'rules' } }).source, 'store');
  assert.deepEqual(VERIFY_OFFER_REPLY.tools, ['verify']);
});

test('the staff note has the verdict, each finding with its words, and who read the message', () => {
  const o = outcome('scam-refund-otp');
  const note = verifyNote(o);
  const lines = note.split('\n');
  assert.equal(lines[0], `Kiểm tra tin nhắn: LỪA ĐẢO. ${o.result.headline}`);
  assert.equal(lines[1], 'Dấu hiệu:');
  assert.ok(lines.some((l) => l.startsWith('[Nguy hiểm] MODA không bao giờ hỏi mã OTP') && l.includes('(trong tin: “')), note);
  assert.ok(lines.some((l) => l.startsWith('[Lưu ý] Tin nhắn hối thúc') && !l.includes('(trong tin:')), 'no quote the sentence already has');
  assert.ok(lines.some((l) => l.startsWith('[Lưu ý] Đăng nhập') && l.endsWith('#1003.')), note);
  assert.equal(lines.at(-1), 'Đọc tin: AI (gemini-test). Kết luận: quy tắc cố định. Lời giải thích: mẫu có sẵn.');
  assert.equal(note.includes('Tin khách dán'), false, 'a chat message is already in the conversation');
});

test('a message checked in the tool card is quoted in the note, cut when very long', () => {
  const o = outcome('legit-promo');
  assert.match(verifyNote(o, { message: o.text }), /^Kiểm tra tin nhắn: KHỚP THÔNG TIN CHÍNH THỨC\. .*\nTin khách dán vào công cụ kiểm tra:\n«MODA Black Friday/);
  const long = verifyNote(o, { message: 'a'.repeat(2000) });
  assert.ok(long.includes(`«${'a'.repeat(1500)}…»`));
  const rulesOnly = verifyNote({ ...o, claims: { ...o.claims, source: 'rules', model: null }, explanation: { text: 'x', source: 'llm', model: 'm' } });
  assert.match(rulesOnly, /Đọc tin: quy tắc \(AI không trả lời\)\. Kết luận: quy tắc cố định\. Lời giải thích: AI viết, đã qua kiểm tra\.$/);
});

test('the summary keeps the most serious verdict and counts the checks', () => {
  const scam = outcome('scam-shipper-fee');
  const fine = outcome('legit-promo');
  const one = mergeCheck(undefined, fine, '2026-11-29T10:00:00Z');
  assert.deepEqual(one, { verdict: 'consistent', label: 'Khớp thông tin chính thức', headline: fine.result.headline, at: '2026-11-29T10:00:00Z', message: null, count: 1, flagged: 0, handledBy: null, handledAt: null });
  const two = mergeCheck(one, scam, '2026-11-29T10:01:00Z', scam.text);
  assert.equal(two.message, scam.text, 'the text of the most serious check, for the decoy');
  assert.equal(two.verdict, 'scam');
  assert.equal(two.headline, scam.result.headline);
  assert.deepEqual([two.count, two.flagged, two.at], [2, 1, '2026-11-29T10:01:00Z']);
  const three = mergeCheck(two, fine, '2026-11-29T10:02:00Z');
  assert.equal(three.verdict, 'scam', 'a genuine message later does not clear the scam');
  assert.deepEqual([three.count, three.flagged, three.at, three.message], [3, 1, '2026-11-29T10:01:00Z', scam.text]);
  assert.equal(mergeCheck({ junk: true }, fine, 't').count, 1, 'anything else in meta.check is replaced');
});

test('taking the conversation handles the alarm; a new alarm reopens it', () => {
  const scam = outcome('scam-refund-otp');
  const fine = outcome('legit-promo');
  const flagged = mergeCheck(undefined, scam, 't1');
  const seen = checkHandled(flagged, 'lan', 't2');
  assert.deepEqual([seen.handledBy, seen.handledAt], ['lan', 't2']);
  assert.equal(checkHandled(seen, 'minh', 't3').handledBy, 'lan', 'the first person to take it');
  assert.equal(mergeCheck(seen, fine, 't4').handledBy, 'lan', 'a genuine message keeps it handled');
  assert.deepEqual([mergeCheck(seen, scam, 't5').handledBy, mergeCheck(seen, scam, 't5').handledAt], [null, null]);
  const calm = mergeCheck(undefined, fine, 't1');
  assert.equal(checkHandled(calm, 'lan', 't2').handledBy, null, 'nothing to handle');
  assert.equal(checkHandled(undefined, 'lan', 't2'), null);
});

test('a check is left in the conversation for staff only', () => {
  const s = new ConversationStore(':memory:');
  const c = s.create();
  s.addInbound(c.id, 'MODA thông báo: …');
  const o = outcome('scam-refund-otp');
  recordCheck(s, c.id, o, { via: 'chat', message: 'not quoted: already in the chat', at: '2026-11-29T10:00:00Z' });
  assert.equal(s.get(c.id).meta.check.message, 'not quoted: already in the chat', 'kept for the decoy');
  const tool = outcome('scam-shipper-fee');
  recordCheck(s, c.id, tool, { via: 'tool', message: tool.text, at: '2026-11-29T10:05:00Z' });
  assert.deepEqual(s.messages(c.id, { audience: 'customer' }).map((m) => m.role), ['customer']);
  const notes = s.messages(c.id, { audience: 'staff' }).filter((m) => m.visibility === 'staff');
  assert.deepEqual(notes.map((m) => [m.role, m.meta.kind, m.meta.verdict, m.meta.via]), [['system', 'verify', 'scam', 'chat'], ['system', 'verify', 'scam', 'tool']]);
  assert.equal(notes[0].body.includes('not quoted'), false);
  assert.ok(notes[1].body.includes(`«${tool.text}»`));
  const k = s.get(c.id).meta.check;
  assert.deepEqual([k.verdict, k.count, k.flagged, k.at, k.handledAt], ['scam', 2, 2, '2026-11-29T10:05:00Z', null]);
  assert.equal(s.get(c.id).version, 0, 'no owner change');
});
