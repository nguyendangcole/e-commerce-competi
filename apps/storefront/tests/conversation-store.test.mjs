// Run: npm test   (node --test, Node >= 22.18 strips the TypeScript types)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ConversationStore, OwnershipError } from '../lib/conversations/store.ts';

let tick = 0;
const clock = () => new Date(Date.UTC(2026, 10, 29, 12, 0, tick++));
const open = () => new ConversationStore(':memory:', { now: clock });

const code = (fn) => {
  try {
    fn();
  } catch (err) {
    assert.ok(err instanceof OwnershipError, `expected OwnershipError, got ${err}`);
    return err.code;
  }
  assert.fail('expected an OwnershipError');
};

test('a new shop conversation belongs to the assistant', () => {
  const s = open();
  const c = s.create();
  assert.equal(c.channel, 'shop');
  assert.equal(c.owner, 'assistant');
  assert.equal(c.version, 0);
  assert.equal(c.waitingHuman, false);
});

test('the assistant replies while it owns the conversation', () => {
  const s = open();
  const c = s.create();
  s.addInbound(c.id, 'Đơn #1003 của tôi đâu rồi?');
  const ticket = s.beginReply(c.id);
  assert.ok(ticket);
  const reply = s.commitReply(ticket, 'Đơn #1003 đã giao ngày 27/11.');
  assert.equal(reply.role, 'assistant');
  assert.deepEqual(s.messages(c.id).map((m) => m.role), ['customer', 'assistant']);
});

test('a reply still being written when staff take over is dropped', () => {
  const s = open();
  const c = s.create();
  s.addInbound(c.id, 'Cho tôi gặp nhân viên');
  const ticket = s.beginReply(c.id); // the AI starts generating…
  s.takeOver(c.id, 'lan', 0); // …a person takes over meanwhile
  const late = s.commitReply(ticket, 'Câu trả lời của AI đến muộn');
  assert.equal(late, null);
  assert.deepEqual(s.messages(c.id).map((m) => m.role), ['customer']);
  assert.equal(s.droppedReplies(c.id), 1);
});

test('the AI stays silent for every message after a takeover', () => {
  const s = open();
  const c = s.create();
  s.takeOver(c.id, 'lan');
  for (const text of ['alo', 'còn đó không?', 'trả lời đi']) {
    s.addInbound(c.id, text);
    assert.equal(s.beginReply(c.id), null);
  }
  s.addStaffMessage(c.id, 'lan', 'Dạ em đây, anh chờ em kiểm tra đơn nhé.');
  const roles = s.messages(c.id).map((m) => m.role);
  assert.equal(roles.filter((r) => r === 'assistant').length, 0);
  assert.equal(roles.at(-1), 'staff');
});

test('a ticket from before a take-over and hand-back is still stale', () => {
  const s = open();
  const c = s.create();
  const old = s.beginReply(c.id);
  s.takeOver(c.id, 'lan');
  s.handBack(c.id, 'lan');
  // The owner is the assistant again, but the version moved on: the old reply must not land.
  assert.equal(s.commitReply(old, 'trả lời cũ'), null);
  const fresh = s.beginReply(c.id);
  assert.equal(fresh.version, 2);
  assert.ok(s.commitReply(fresh, 'trả lời mới'));
});

test('two staff members cannot both take the same conversation', () => {
  const s = open();
  const c = s.create();
  const seen = s.get(c.id).version;
  s.takeOver(c.id, 'lan', seen);
  assert.equal(code(() => s.takeOver(c.id, 'minh', seen)), 'conflict');
  assert.equal(s.get(c.id).assignee, 'lan');
  // Taking it again yourself is harmless.
  assert.equal(s.takeOver(c.id, 'lan').assignee, 'lan');
});

test('a stale view of the conversation cannot take it', () => {
  const s = open();
  const c = s.create();
  s.takeOver(c.id, 'lan');
  s.handBack(c.id, 'lan');
  assert.equal(code(() => s.takeOver(c.id, 'minh', 0)), 'conflict');
});

test('only the owning staff member can reply or hand back', () => {
  const s = open();
  const c = s.create();
  assert.equal(code(() => s.addStaffMessage(c.id, 'lan', 'xin chào')), 'conflict');
  s.takeOver(c.id, 'lan');
  assert.equal(code(() => s.addStaffMessage(c.id, 'minh', 'xin chào')), 'forbidden');
  assert.equal(code(() => s.handBack(c.id, 'minh')), 'forbidden');
  const back = s.handBack(c.id, 'lan', 'Đã xử lý xong đơn #1003');
  assert.equal(back.owner, 'assistant');
  assert.equal(back.assignee, null);
});

test('asking for a person flags the conversation until someone takes it', () => {
  const s = open();
  const quiet = s.create();
  const waiting = s.create();
  s.addInbound(waiting.id, 'Tôi bị lừa rồi, cho gặp nhân viên');
  s.requestHuman(waiting.id, 'scam_suspected');
  const list = s.list({ channel: 'shop' });
  assert.equal(list[0].id, waiting.id);
  assert.equal(list[0].waitingHuman, true);
  assert.equal(list[0].lastMessage.body, 'Tôi bị lừa rồi, cho gặp nhân viên');
  assert.equal(list[1].id, quiet.id);
  const taken = s.takeOver(waiting.id, 'lan');
  assert.equal(taken.waitingHuman, false);
  assert.equal(taken.waitingSince, null);
});

test('staff-only notes never reach the shopper', () => {
  const s = open();
  const c = s.create();
  s.addInbound(c.id, 'Có người nhắn tôi bấm link hoàn tiền');
  s.takeOver(c.id, 'lan');
  s.addStaffNote(c.id, 'assistant', 'Tóm tắt: khách nhận tin mạo danh, đơn #1003 đã giao, link không chính chủ.');
  assert.deepEqual(s.messages(c.id, { audience: 'customer' }).map((m) => m.role), ['customer']);
  assert.deepEqual(s.messages(c.id, { audience: 'staff' }).map((m) => m.role), ['customer', 'assistant']);
});

test('meta changes in one step, without counting as an owner change or activity', () => {
  const s = open();
  const c = s.create({ meta: { channelNote: 'web' } });
  const after = s.updateMeta(c.id, (m) => ({ ...m, check: { verdict: 'scam', count: 1 } }));
  assert.deepEqual(after.meta, { channelNote: 'web', check: { verdict: 'scam', count: 1 } });
  assert.equal(after.version, c.version);
  assert.equal(after.updatedAt, c.updatedAt);
  assert.deepEqual(s.get(c.id).meta.check, { verdict: 'scam', count: 1 });
  assert.throws(() => s.updateMeta(c.id, () => { throw new Error('boom'); }), /boom/);
  assert.deepEqual(s.get(c.id).meta.check, { verdict: 'scam', count: 1 }, 'a failed change leaves it as it was');
  assert.equal(code(() => s.updateMeta('nope', (m) => m)), 'not_found');
});

test('evidence starts pending; a repeat fills in what it lacked and keeps its status', () => {
  const s = open();
  const d = s.create({ channel: 'decoy' });
  const m = s.addInbound(d.id, 'Cô chuyển vào STK 0123456789 nha').message;
  const [acc] = s.addEvidence(d.id, [{ kind: 'bank_account', value: '0123456789', detail: { text: '0123456789', bank: null }, messageId: m.id, quote: 'STK 0123456789' }]);
  assert.deepEqual([acc.status, acc.messageId, acc.quote, acc.reviewedBy], ['pending', m.id, 'STK 0123456789', null]);
  s.reviewEvidence(acc.id, 'lan', 'approved');
  const again = s.addEvidence(d.id, [{ kind: 'bank_account', value: '0123456789', detail: { bank: 'Vietcombank', holder: 'NGUYEN VAN A' } }]);
  assert.deepEqual(again, [], 'nothing new');
  const [kept] = s.evidence(d.id);
  assert.equal(kept.status, 'approved');
  assert.deepEqual(kept.detail, { text: '0123456789', bank: 'Vietcombank', holder: 'NGUYEN VAN A' });
  assert.equal(s.addEvidence(d.id, [{ kind: 'nope', value: 'x' }, { kind: 'link', value: '  ' }]).length, 0, 'unknown kinds and empty values are skipped');
});

test('only approved evidence is reported, counted across conversations', () => {
  const s = open();
  const a = s.create({ channel: 'decoy' });
  const b = s.create({ channel: 'decoy' });
  const [ea] = s.addEvidence(a.id, [{ kind: 'bank_account', value: '0987654321', detail: { bank: 'MB Bank' } }]);
  const [eb] = s.addEvidence(b.id, [{ kind: 'bank_account', value: '0987654321', detail: { bank: 'MB Bank' } }]);
  assert.equal(s.reported('bank_account', '0987654321'), null, 'mentioned is not proof');
  s.reviewEvidence(ea.id, 'lan', 'approved');
  s.reviewEvidence(eb.id, 'minh', 'rejected');
  let r = s.reported('bank_account', '0987654321');
  assert.deepEqual([r.reports, r.banks], [1, ['MB Bank']]);
  s.reviewEvidence(eb.id, 'minh', 'approved');
  r = s.reported('bank_account', '0987654321');
  assert.equal(r.reports, 2);
  assert.ok(r.firstAt <= r.lastAt);
  s.reviewEvidence(ea.id, 'lan', 'pending');
  assert.equal(s.reported('bank_account', '0987654321').reports, 1, 'an approval can be taken back');
  assert.equal(s.reported('phone', '0987654321'), null, 'per kind');
  assert.deepEqual(s.events(a.id).filter((e) => e.type === 'evidence_reviewed').map((e) => [e.actor, e.detail.from, e.detail.to]), [['lan', 'pending', 'approved'], ['lan', 'approved', 'pending']]);
  assert.equal(code(() => s.reviewEvidence(999, 'lan', 'approved')), 'not_found');
  assert.equal(code(() => s.reviewEvidence(ea.id, 'lan', 'maybe')), 'invalid');
});

test('a database from before evidence existed gains the table on open', async () => {
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { DatabaseSync } = await import('node:sqlite');
  const file = join(mkdtempSync(join(tmpdir(), 'conv-')), 'old.db');
  const old = new DatabaseSync(file);
  old.exec("CREATE TABLE conversations (id TEXT PRIMARY KEY, channel TEXT NOT NULL, owner TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 0, assignee TEXT, waiting_human INTEGER NOT NULL DEFAULT 0, waiting_since TEXT, source_id TEXT, meta TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL, updated_at TEXT NOT NULL); PRAGMA user_version = 1;");
  old.close();
  const s = new ConversationStore(file);
  const c = s.create({ channel: 'decoy' });
  assert.equal(s.addEvidence(c.id, [{ kind: 'link', value: 'bit.ly/x' }]).length, 1);
  s.close();
});

test('polling returns only messages after the last id seen', () => {
  const s = open();
  const c = s.create();
  const first = s.addInbound(c.id, 'một').message;
  s.addInbound(c.id, 'hai');
  s.addInbound(c.id, 'ba');
  assert.deepEqual(s.messages(c.id, { after: first.id }).map((m) => m.body), ['hai', 'ba']);
});

test('a decoy conversation talks to the scammer and links to its source', () => {
  const s = open();
  const shop = s.create();
  const decoy = s.create({ channel: 'decoy', sourceId: shop.id });
  assert.equal(decoy.owner, 'decoy');
  assert.equal(decoy.sourceId, shop.id);
  const { message } = s.addInbound(decoy.id, 'Chị chuyển 500k phí xác minh vào STK 0123456789 nhé');
  assert.equal(message.role, 'scammer');
  const ticket = s.beginReply(decoy.id);
  assert.equal(ticket.owner, 'decoy');
  assert.equal(s.commitReply(ticket, 'Ôi cô không rành, con đọc lại số tài khoản cô ghi nhé?').role, 'decoy');
  // Staff can step in on the decoy too, and the decoy AI then stays quiet.
  s.takeOver(decoy.id, 'lan');
  assert.equal(s.beginReply(decoy.id), null);
  assert.equal(s.handBack(decoy.id, 'lan').owner, 'decoy');
});

test('a decoy cannot point at a conversation that does not exist', () => {
  const s = open();
  assert.equal(code(() => s.create({ channel: 'decoy', sourceId: 'nope' })), 'not_found');
});

test('empty and oversized messages are rejected', () => {
  const s = open();
  const c = s.create();
  assert.equal(code(() => s.addInbound(c.id, '   ')), 'invalid');
  assert.equal(code(() => s.addInbound(c.id, 'x'.repeat(4001))), 'invalid');
  assert.equal(code(() => s.addInbound('missing', 'hi')), 'not_found');
});

test('every owner change is recorded in order', () => {
  const s = open();
  const c = s.create();
  const t = s.beginReply(c.id);
  s.takeOver(c.id, 'lan');
  s.commitReply(t, 'muộn');
  s.handBack(c.id, 'lan');
  assert.deepEqual(
    s.events(c.id).map((e) => [e.type, e.version]),
    [['created', 0], ['take_over', 1], ['reply_dropped', 1], ['hand_back', 2]]
  );
});

test('data survives reopening the database file', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'conv-'));
  try {
    const file = join(dir, 'conversations.db');
    const a = new ConversationStore(file);
    const c = a.create();
    a.addInbound(c.id, 'xin chào');
    a.takeOver(c.id, 'lan');
    a.close();
    const b = new ConversationStore(file);
    assert.equal(b.get(c.id).owner, 'staff');
    assert.equal(b.messages(c.id).length, 1);
    b.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('ownership errors are recognised without instanceof', async () => {
  const { isOwnershipError } = await import('../lib/conversations/store.ts');
  const s = open();
  const c = s.create();
  s.takeOver(c.id, 'lan');
  let caught;
  try {
    s.takeOver(c.id, 'minh');
  } catch (err) {
    caught = err;
  }
  assert.equal(isOwnershipError(caught), true);
  // A copy of the class from another module instance looks the same.
  assert.equal(isOwnershipError(Object.assign(new Error('x'), { name: 'OwnershipError', code: 'conflict' })), true);
  assert.equal(isOwnershipError(new Error('other')), false);
  assert.equal(isOwnershipError(null), false);
});

test('a reply of several messages is written all together, or not at all once a person took over', () => {
  const s = open();
  const c = s.create({ channel: 'decoy' });
  s.addInbound(c.id, 'Cô chuyển 35k phí ship giúp con');
  const saved = s.commitReplies(s.beginReply(c.id), [
    { body: 'ủa', meta: { part: 1, parts: 2, written: 'ủa' } },
    { body: 'phi ship gi con', meta: { part: 2, parts: 2, written: 'phí ship gì con' } },
  ]);
  assert.deepEqual(saved.map((m) => [m.role, m.body, m.meta.part]), [['decoy', 'ủa', 1], ['decoy', 'phi ship gi con', 2]]);
  assert.ok(saved[0].id < saved[1].id, 'in order');
  assert.equal(s.messages(c.id, { audience: 'staff' }).at(-1).meta.written, 'phí ship gì con');

  const late = s.beginReply(c.id);
  s.takeOver(c.id, 'lan');
  assert.equal(s.commitReplies(late, [{ body: 'chờ cô xíu' }, { body: 'cô kiếm cái kính' }]), null);
  assert.equal(s.messages(c.id, { audience: 'staff' }).filter((m) => m.role === 'decoy').length, 2, 'none of the late ones');
  assert.deepEqual(s.events(c.id).find((e) => e.type === 'reply_dropped').detail, { ticket_owner: 'decoy', ticket_version: 0, chars: 26, messages: 2 });

  assert.equal(code(() => s.commitReplies(s.beginReply(c.id) ?? late, [])), 'invalid', 'nothing to send');
  assert.equal(code(() => s.commitReplies(late, [{ body: 'ok' }, { body: '  ' }])), 'invalid', 'no empty message');
});
