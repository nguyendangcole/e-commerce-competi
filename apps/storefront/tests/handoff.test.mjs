// Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guardStream, storedInboundText, storedReplyText, wantsHuman } from '../lib/conversations/handoff.ts';

test('asking for a person is recognised in Vietnamese and English', () => {
  for (const t of [
    'Cho tôi gặp nhân viên',
    'cho em nói chuyện với nhân viên tư vấn',
    'mình muốn chat với người thật',
    'Tôi cần gặp CSKH gấp',
    'kết nối tư vấn viên giúp mình',
    'cho toi gap nhan vien',
    'Can I talk to a human?',
    'connect me to an agent please',
    'I want a real person',
  ]) {
    assert.equal(wantsHuman(t), true, t);
  }
});

test('ordinary questions are not a request for a person', () => {
  for (const t of [
    'Đơn #1003 của tôi đâu rồi?',
    'Áo này có size L không?',
    'nhân viên giao hàng chưa gọi cho tôi',
    'Shipping to Hanoi takes how long?',
    'Do you have a person-shaped mannequin?',
  ]) {
    assert.equal(wantsHuman(t), false, t);
  }
});

test('stored text for a reply and for the shopper', () => {
  assert.equal(storedReplyText({ reply: '  Xin chào  ' }), 'Xin chào');
  assert.equal(storedReplyText({ reply: '', products: [1, 2] }), '[2 sản phẩm gợi ý]');
  assert.equal(storedReplyText({ reply: 'x'.repeat(5000) }).length, 4000);
  assert.equal(storedInboundText({ message: 'tìm áo giống thế này', hasImage: true }), '[Ảnh] tìm áo giống thế này');
  assert.equal(storedInboundText({ message: '', similar: '/products/ao' }), '[Tương tự: /products/ao]');
});

const enc = new TextEncoder();
function sse(events) {
  return new ReadableStream({
    start(c) {
      for (const [event, data] of events) c.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      c.close();
    },
  });
}
async function readAll(stream) {
  const reader = stream.getReader();
  const dec = new TextDecoder();
  let out = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    out += dec.decode(value);
  }
  return out
    .split('\n\n')
    .filter(Boolean)
    .map((b) => {
      const event = /event: (.*)/.exec(b)[1];
      const data = JSON.parse(/data: (.*)/.exec(b)[1]);
      return [event, data];
    });
}

test('a streamed reply passes through and is committed when the assistant still owns it', async () => {
  let committed = null;
  const out = await readAll(
    guardStream(sse([['delta', { text: 'Xin ' }], ['delta', { text: 'chào' }], ['done', { reply: 'Xin chào' }]]), {
      stillOwner: () => true,
      commit: (r) => ((committed = r), { message_ids: { reply: 7 } }),
      dropped: () => ({}),
    })
  );
  assert.deepEqual(out.map((e) => e[0]), ['delta', 'delta', 'done']);
  assert.equal(committed.reply, 'Xin chào');
  assert.equal(out[2][1].message_ids.reply, 7);
});

test('a streamed reply stops the moment staff take over', async () => {
  let checks = 0;
  const out = await readAll(
    guardStream(sse([['delta', { text: 'Một ' }], ['delta', { text: 'hai ' }], ['delta', { text: 'ba' }], ['done', { reply: 'Một hai ba' }]]), {
      stillOwner: () => ++checks < 2, // staff take over after the first piece
      commit: () => assert.fail('must not commit after a takeover'),
      dropped: () => ({ handed_over: true }),
    })
  );
  assert.deepEqual(out.map((e) => e[0]), ['delta', 'dropped']);
  assert.equal(out[1][1].handed_over, true);
});

test('a reply the store refuses at the end is dropped, not sent', async () => {
  const out = await readAll(
    guardStream(sse([['delta', { text: 'muộn' }], ['done', { reply: 'muộn' }]]), {
      stillOwner: () => true,
      commit: () => null,
      dropped: () => ({ dropped_reason: 'taken' }),
    })
  );
  assert.deepEqual(out.map((e) => e[0]), ['delta', 'dropped']);
});
