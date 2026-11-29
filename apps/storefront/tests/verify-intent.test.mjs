// Run: npm test   (node --test, Node >= 22.18 strips the TypeScript types)
// In the chat, which shopper messages go to "Xác minh với chính chủ" (lib/verify/claims.ts chatCheckIntent).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chatCheckIntent } from '../lib/verify/claims.ts';

const { samples } = JSON.parse(readFileSync(new URL('./fixtures/claim-samples.json', import.meta.url), 'utf8'));
const intent = (text) => chatCheckIntent(text, { shopName: 'MODA' });

test('every sample message, scam or genuine, pasted into the chat is verified', () => {
  for (const s of samples) assert.equal(intent(s.text), 'verify', s.id);
});

test('the shopper quoting or retelling a message is verified', () => {
  for (const text of [
    'Mình nhận được tin này: Đơn #1003 lỗi, bấm bit.ly/abc để hoàn tiền',
    'Shop ơi, có ai gọi bảo mình đọc mã OTP để hoàn tiền đơn 1003, có phải shop không?',
    'Có người nhắn mình chuyển 50k vào STK 0123456789 MB Bank để nhận quà, có phải lừa đảo không',
    'is this a scam? "Your MODA order is on hold, pay the fee at moda-pay.top"',
    '[MODA] Đơn #1003 đang chờ xác nhận hoàn tiền, quý khách liên hệ 0912 345 678',
    'Bên em là bộ phận hoàn tiền của MODA, chị đọc giúp em mã xác nhận vừa gửi về máy nhé',
  ]) {
    assert.equal(intent(text), 'verify', text);
  }
});

test('asking about a suspicious message without pasting it offers the check', () => {
  for (const text of ['Tin nhắn này có phải lừa đảo không?', 'Có trang giả mạo MODA trên Facebook', 'Mình nhận được một cuộc gọi lạ tự xưng nhân viên shop']) {
    assert.equal(intent(text), 'offer', text);
  }
});

test("the shopper's own questions stay with the shopping assistant", () => {
  for (const text of [
    'Outfit for the office',
    'Đơn #1003 của mình giao chưa vậy?',
    'MODA ơi, đơn #1003 của mình giao chưa?',
    'MODA cho mình hỏi: đơn #1003 khi nào tới?',
    'Mình muốn hoàn tiền đơn #1003',
    'Mình quên mật khẩu tài khoản MODA thì làm sao?',
    'Tải app MODA ở đâu vậy shop?',
    'Shop có nhận chuyển khoản không?',
    'Gửi lại mã OTP giúp mình',
    'Số điện thoại của mình là 0912345678, đơn #1003 giao giúp mình trước 5h nhé',
    'Sđt mình 0912 345 678, mình muốn hoàn tiền đơn 1003',
    'Áo ở moda.store/products/ao-khoac-gio còn size M không?',
    'Váy dự tiệc dưới 1 triệu',
    'MODA có ship COD không?',
  ]) {
    assert.equal(intent(text), null, text);
  }
});

test('too short to be anything', () => {
  assert.equal(intent('lừa đảo?'), null);
  assert.equal(intent(''), null);
});
