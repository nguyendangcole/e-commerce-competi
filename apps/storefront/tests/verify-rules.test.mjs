// Run: npm test   (node --test, Node >= 22.18 strips the TypeScript types)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ruleClaims } from '../lib/verify/claims.ts';
import { checkClaims, officialChannels, phoneText } from '../lib/verify/rules.ts';

const { samples } = JSON.parse(readFileSync(new URL('./fixtures/claim-samples.json', import.meta.url), 'utf8'));
const sample = (id) => samples.find((s) => s.id === id);

const channels = officialChannels({
  shop: { name: 'MODA', phone: '1900 1234', email: 'hello@moda.store', domain: '', url: '' },
  siteUrl: 'https://moda-contest.duckdns.org',
  extra: { domains: ['modastore.vn'], phones: ['1900 0000'], emails: ['cskh@modastore.vn'], pages: ['zalo.me/modastore'] },
});

/** Claims with nothing in them, to build cases from. */
const claims = (over = {}) => ({
  source: 'rules',
  model: null,
  claimedSender: null,
  topic: 'other',
  orderNumbers: [],
  amounts: [],
  links: [],
  phones: [],
  bankAccounts: [],
  requests: {},
  urgency: null,
  dropped: 0,
  ...over,
});
const link = (text) => ({ text, host: new URL(`http://${text.replace(/^https?:\/\//, '')}`).hostname.replace(/^www\./, '') });
const rules = (v) => v.findings.map((f) => `${f.level}:${f.rule}`);

const delivered = {
  number: 1003,
  placedAt: '2026-11-25T03:00:00Z',
  cancelled: false,
  financialStatus: 'paid',
  fulfillment: 'fulfilled',
  paymentMethod: 'bank_transfer',
  totalVnd: 450000,
  shippingVnd: 20000,
};
const verified = (facts) => new Map([[facts.number, { status: 'verified', facts }]]);

test('official channels come from the settings, the deployed site and the extra list', () => {
  assert.equal(channels.shopName, 'MODA');
  assert.deepEqual(channels.domains, ['moda-contest.duckdns.org', 'moda.store', 'modastore.vn']);
  assert.deepEqual(channels.phones, ['19001234', '19000000']);
  assert.deepEqual(channels.pages, ['zalo.me/modastore']);
  const dev = officialChannels({ shop: { name: 'MODA' }, siteUrl: 'http://localhost:3000' });
  assert.deepEqual(dev.domains, [], 'localhost is not a domain anyone can send');
});

test('every scam sample is a scam, and no genuine one raises an alarm', () => {
  for (const s of samples) {
    const v = checkClaims(ruleClaims(s.text, { shopName: 'MODA' }), { channels });
    if (s.scam) assert.equal(v.verdict, 'scam', `${s.id}: ${rules(v)}`);
    else assert.ok(v.verdict === 'consistent' || v.verdict === 'unknown', `${s.id} → ${v.verdict}: ${rules(v)}`);
  }
});

test('the refund scam: every reason is listed, with the words it rests on', () => {
  const v = checkClaims(ruleClaims(sample('scam-refund-otp').text, { shopName: 'MODA' }), { channels });
  assert.equal(v.verdict, 'scam');
  assert.equal(v.headline, 'Đây là tin nhắn lừa đảo mạo danh MODA.');
  assert.deepEqual(rules(v), ['danger:asks_otp', 'danger:short_link', 'warning:unofficial_phone', 'info:order_unverified', 'info:urgency']);
  const otp = v.findings[0];
  assert.match(otp.text, /MODA không bao giờ hỏi mã OTP/);
  assert.match(otp.quote, /đọc mã OTP cho nhân viên/);
  assert.match(v.findings[2].text, /0912 345 678 không phải số của MODA\. Hotline của MODA: 1900 1234, 1900 0000\./);
  assert.equal(v.advice[0], 'Không bấm link, không đọc mã OTP.', 'no "don\'t transfer": this message asks for no money');
});

test('the advice names only what the message asks for', () => {
  const first = (id) => checkClaims(ruleClaims(sample(id).text, { shopName: 'MODA' }), { channels }).advice[0];
  assert.equal(first('scam-shipper-fee'), 'Không chuyển tiền.');
  assert.equal(first('scam-otp-call'), 'Không đọc mã OTP.');
  assert.equal(first('scam-account-apk'), 'Không bấm link, không nhập mật khẩu hay thông tin thẻ, không cài ứng dụng.');
  assert.equal(first('scam-prize'), 'Không bấm link, không chuyển tiền.');
});

test('a fee before a reward is described for what the message promises', () => {
  const fee = (topic) => checkClaims(claims({ topic, requests: { transfer: 'chuyển 299k' } }), { channels }).findings[0].text;
  assert.match(fee('refund'), /^Nhận hoàn tiền từ MODA không bao giờ cần/);
  assert.match(fee('prize'), /^Nhận quà từ MODA không bao giờ cần/);
  assert.match(fee('account'), /^Mở khóa hay xác minh tài khoản MODA không bao giờ cần/);
});

test('genuine messages: official hotline and website count in their favour', () => {
  const promo = checkClaims(ruleClaims(sample('legit-promo').text, { shopName: 'MODA' }), { channels });
  assert.equal(promo.verdict, 'consistent');
  assert.deepEqual(rules(promo), ['ok:official_link']);
  const delivered = checkClaims(ruleClaims(sample('legit-delivered').text, { shopName: 'MODA' }), { channels });
  assert.equal(delivered.verdict, 'consistent');
  assert.deepEqual(rules(delivered), ['ok:official_phone', 'info:order_unverified']);
});

test('look-alike domains are named as such; similar words are not', () => {
  const v = (text) => checkClaims(claims({ links: [link(text)] }), { channels }).findings[0];
  assert.equal(v('moda-tri-an.top').rule, 'lookalike_link');
  assert.equal(v('modacare-app.com/MODA.apk').rule, 'lookalike_link');
  assert.equal(v('moda.store.verify-account.com').rule, 'lookalike_link');
  assert.equal(v('shopmoda.vn').rule, 'lookalike_link');
  assert.equal(v('accommodation.com').rule, 'unofficial_link');
  assert.equal(v('sale.moda.store/ao-khoac').rule, 'official_link');
  assert.equal(v('moda-contest.duckdns.org/account').rule, 'official_link');
  assert.equal(v('zalo.me/modastore').rule, 'official_link');
  assert.equal(v('zalo.me/moda-hoantien').rule, 'unofficial_link');
  assert.match(v('moda-tri-an.top').text, /Tên miền giả mạo: moda-tri-an\.top có chữ "moda" nhưng không phải website của MODA\. MODA chỉ gửi link trên moda-contest\.duckdns\.org, moda\.store, modastore\.vn\./);
});

test('a strange link is a danger when the message poses as the shop, a warning otherwise', () => {
  const asShop = checkClaims(claims({ claimedSender: 'CSKH MODA', links: [link('example.com')] }), { channels });
  assert.equal(asShop.findings[0].level, 'danger');
  // Not a bank: a bank-signed message with a link is the bank_link rule (test at the end of this file).
  const other = checkClaims(claims({ claimedSender: 'Ban tổ chức chương trình X', links: [link('example.com')] }), { channels });
  assert.equal(other.findings[0].level, 'warning');
  assert.equal(other.verdict, 'suspicious');
  assert.equal(other.headline, 'Tin nhắn có điểm không khớp với thông tin của MODA. Đừng làm theo khi chưa kiểm tra.');
});

test('money: a fee before a refund, a personal account, an unasked transfer', () => {
  const fee = checkClaims(claims({ topic: 'refund', requests: { transfer: 'chuyển trước 50k phí xác minh' } }), { channels });
  assert.deepEqual(rules(fee), ['danger:fee_first']);
  const account = { number: '0123456789', bank: 'Vietcombank', holder: 'NGUYEN VAN A' };
  const toStranger = checkClaims(claims({ topic: 'delivery', bankAccounts: [account], requests: { transfer: 'chuyển khoản giúp em' } }), { channels });
  assert.deepEqual(rules(toStranger), ['danger:unofficial_account']);
  assert.match(toStranger.findings[0].text, /0123456789 · Vietcombank · NGUYEN VAN A không phải tài khoản của MODA\. MODA không nhận tiền vào tài khoản cá nhân\./);
  const mentioned = checkClaims(claims({ bankAccounts: [account] }), { channels });
  assert.deepEqual(rules(mentioned), ['warning:unofficial_account'], 'only mentioned, not asked to pay: a warning');
  const shipping = checkClaims(claims({ topic: 'delivery', requests: { transfer: 'chuyển thêm phí ship' } }), { channels });
  assert.deepEqual(rules(shipping), ['warning:transfer_request']);
});

test("payment into the shop's published account is fine", () => {
  const withAccount = { ...channels, bankAccounts: [{ number: '1903000111222', bank: 'Techcombank', holder: 'CONG TY MODA' }] };
  const v = checkClaims(claims({ topic: 'payment', bankAccounts: [{ number: '1903000111222', bank: 'Techcombank', holder: null }], requests: { transfer: 'chuyển khoản' } }), { channels: withAccount });
  assert.deepEqual(rules(v), ['ok:official_account']);
  assert.equal(v.verdict, 'consistent');
});

test('the demo story: a delivered order, a "stock error" and a refund link', () => {
  const c = claims({ claimedSender: 'MODA', topic: 'refund', orderNumbers: [1003], amounts: [{ text: '450.000đ', vnd: 450000 }], links: [link('bit.ly/moda-hoantien')] });
  const v = checkClaims(c, { channels, orders: verified(delivered) });
  assert.equal(v.verdict, 'scam');
  assert.deepEqual(rules(v), ['danger:short_link', 'warning:order_contradiction']);
  assert.equal(v.findings[1].text, 'Đơn #1003 (đặt ngày 25/11/2026, 450.000đ): đã giao, đã thanh toán. Hồ sơ không có khoản hoàn tiền nào.');
});

test('order records: what matches and what contradicts the message', () => {
  const refund = (facts, amounts = []) => rules(checkClaims(claims({ topic: 'refund', orderNumbers: [1003], amounts }), { channels, orders: verified(facts) }));
  assert.deepEqual(refund({ ...delivered, financialStatus: 'refunded' }), ['ok:order_matches']);
  assert.deepEqual(refund({ ...delivered, cancelled: true, fulfillment: 'unfulfilled' }), ['ok:order_matches'], 'a cancelled paid order is owed a refund');
  assert.deepEqual(refund({ ...delivered, financialStatus: 'refunded' }, [{ text: '4.500.000đ', vnd: 4500000 }]), ['warning:amount_exceeds_order']);

  const problem = rules(checkClaims(claims({ topic: 'order_problem', orderNumbers: [1003] }), { channels, orders: verified(delivered) }));
  assert.deepEqual(problem, ['warning:order_contradiction']);

  const shipFee = (facts) => checkClaims(claims({ topic: 'delivery', orderNumbers: [1003], requests: { transfer: 'chuyển 35k phí ship' } }), { channels, orders: verified(facts) });
  assert.match(shipFee(delivered).findings.find((f) => f.rule === 'order_contradiction').text, /đã thanh toán đủ, gồm cả phí giao hàng 20\.000đ/);
  const cod = shipFee({ ...delivered, fulfillment: 'unfulfilled', financialStatus: 'pending', paymentMethod: 'cod' });
  assert.match(cod.findings.find((f) => f.rule === 'order_contradiction').text, /thanh toán khi nhận hàng\. Bạn trả 450\.000đ cho người giao khi nhận hàng/);

  const fine = checkClaims(claims({ topic: 'delivery', orderNumbers: [1003] }), { channels, orders: verified(delivered) });
  assert.deepEqual(rules(fine), ['ok:order_matches']);
});

test("an order that is not the shopper's, or that nobody may look up yet", () => {
  const missing = checkClaims(claims({ orderNumbers: [1003] }), { channels, orders: new Map([[1003, { status: 'not_found' }]]) });
  assert.deepEqual(rules(missing), ['warning:order_not_found']);
  const anonymous = checkClaims(claims({ orderNumbers: [1003] }), { channels });
  assert.deepEqual(rules(anonymous), ['info:order_unverified']);
  assert.equal(anonymous.verdict, 'unknown');
});

test('haste is only pointed out next to something alarming', () => {
  assert.deepEqual(rules(checkClaims(claims({ urgency: 'trong 30 phút' }), { channels })), []);
  const v = checkClaims(claims({ urgency: 'trong 30 phút', phones: ['0912345678'] }), { channels });
  assert.deepEqual(rules(v), ['warning:unofficial_phone', 'info:urgency']);
});

test('nothing to go on: unknown, with the hotline to call', () => {
  const v = checkClaims(claims(), { channels });
  assert.equal(v.verdict, 'unknown');
  assert.match(v.advice[0], /gọi hotline 1900 1234, 1900 0000/);
});

test('phone numbers are written the way people read them', () => {
  assert.equal(phoneText('19001234'), '1900 1234');
  assert.equal(phoneText('1800686899'), '1800 686 899');
  assert.equal(phoneText('0912345678'), '0912 345 678');
});

test('an account on the warning list (approved decoy evidence) is called out, with its reports', () => {
  const acc = { number: '0123456789', bank: 'Vietcombank', holder: 'NGUYEN VAN A' };
  const reported = new Map([['0123456789', { reports: 2, since: '2026-11-30T03:00:00.000Z' }]]);
  // Even without a transfer request, a known mule account is a scam sign.
  const v = checkClaims(claims({ bankAccounts: [acc] }), { channels, reported });
  assert.equal(v.verdict, 'scam');
  const f = v.findings.find((x) => x.rule === 'reported_account');
  assert.equal(f.level, 'danger');
  assert.equal(f.text, 'Tài khoản 0123456789 · Vietcombank · NGUYEN VAN A đã bị nhân viên MODA xác nhận là tài khoản nhận tiền lừa đảo (2 lần báo cáo, từ 30/11/2026).');
  assert.match(f.basis, /đã có nhân viên duyệt/);
  assert.equal(v.findings.some((x) => x.rule === 'unofficial_account'), false, 'not said twice');
  assert.equal(v.advice[0], 'Không chuyển tiền.');
  // Another account in the same message is still just "not the shop's".
  const two = checkClaims(claims({ bankAccounts: [acc, { number: '0999888777', bank: null, holder: null }] }), { channels, reported });
  assert.deepEqual(two.findings.filter((x) => /account/.test(x.rule)).map((x) => x.rule), ['reported_account', 'unofficial_account']);
  // Off the list: as before.
  assert.equal(checkClaims(claims({ bankAccounts: [acc] }), { channels }).findings[0].rule, 'unofficial_account');
});

// From the research for docs/contest/KICH-BAN-DEMO.md (29/11/2026): carriers send tracking links on their
// own domains and shippers call from personal mobiles; banks may not send links at all since 01/01/2025.
const partnered = officialChannels({
  shop: { name: 'MODA', phone: '1900 1234', email: 'hello@moda.store' },
  extra: {
    partners: [
      { name: 'GHN (Giao Hàng Nhanh)', role: 'đơn vị giao hàng của MODA', domains: ['ghn.vn'], phones: ['1900 636677'], brands: ['ghn'] },
      { name: 'GHTK (Giao Hàng Tiết Kiệm)', role: 'đơn vị giao hàng của MODA', domains: ['ghtk.vn'], phones: ['1900 6092'], brands: ['ghtk'] },
      { name: 'MoMo', role: 'ví điện tử MODA nhận thanh toán', domains: ['momo.vn'], phones: ['1900 5454 41'], brands: ['momo'] },
    ],
  },
});
const cod1015 = new Map([[1015, { status: 'verified', facts: { number: 1015, placedAt: '2026-11-27T12:58:00Z', cancelled: false, financialStatus: 'pending', fulfillment: 'unfulfilled', paymentMethod: 'cod', totalVnd: 888000, shippingVnd: 0 } }]]);

test("a partner's own site and hotline are not strangers; a look-alike of theirs is", () => {
  assert.equal(partnered.partners.length, 3);
  const tracking = checkClaims(claims({ topic: 'delivery', orderNumbers: [1015], links: [link('i.ghtk.vn/S1234')], phones: ['19006092'] }), { channels: partnered, orders: cod1015 });
  assert.deepEqual(rules(tracking), ['ok:partner_link', 'ok:partner_phone', 'ok:order_matches']);
  assert.equal(tracking.verdict, 'consistent');
  assert.match(tracking.findings[0].text, /website chính thức của GHTK/);
  const fake = checkClaims(claims({ topic: 'delivery', orderNumbers: [1015], links: [link('ghtk-giaolai.com')] }), { channels: partnered, orders: cod1015 });
  assert.deepEqual(rules(fake).slice(0, 1), ['danger:lookalike_link']);
  assert.match(fake.findings[0].text, /có chữ "ghtk" nhưng không phải website của GHTK \(Giao Hàng Tiết Kiệm\) \(ghtk\.vn\)/);
  assert.equal(rules(checkClaims(claims({ links: [link('momo-hoantien.top')] }), { channels: partnered }))[0], 'danger:lookalike_link');
  // Run together counts too (PhishVN: a whole part alone missed 30 of 35 verified phishing hosts with a
  // partner's name), at the price of a rare real name like "momocafe.vn". A 3-letter name counts only
  // whole or with digits: "ghnews.com" and "vienthonghn.vn" are someone else, "ghn888.com" is not.
  for (const host of ['momoshopvip.com', 'hoantienmomo247.weebly.com', 'ghtk247.com', 'ghn888.com', 'momocafe.vn']) {
    assert.equal(rules(checkClaims(claims({ links: [link(host)] }), { channels: partnered }))[0], 'danger:lookalike_link', host);
  }
  assert.deepEqual(rules(checkClaims(claims({ links: [link('ghnews.com'), link('vienthonghn.vn')] }), { channels: partnered })), ['warning:unofficial_link', 'warning:unofficial_link']);
});

test('a bank-signed message with a link is a fake bank (no bank sends links since 01/01/2025)', () => {
  const v = checkClaims(claims({ claimedSender: 'Vietcombank', topic: 'account', links: [link('vcb-baomat.top')] }), { channels: partnered });
  assert.deepEqual(rules(v), ['danger:bank_link']);
  assert.equal(v.verdict, 'scam');
  assert.match(v.findings[0].basis, /Thông tư 50\/2024\/TT-NHNN/);
  assert.match(v.advice[0], /Không bấm link/);
  // The same link signed by someone else is only "not the shop's".
  assert.deepEqual(rules(checkClaims(claims({ claimedSender: 'Hệ thống', links: [link('vcb-baomat.top')] }), { channels: partnered })), ['warning:unofficial_link']);
  // A wallet is not a bank: MoMo with a strange link is not judged by the banks' rule.
  assert.deepEqual(rules(checkClaims(claims({ claimedSender: 'Ví điện tử', links: [link('uu-dai.top')] }), { channels: partnered })), ['warning:unofficial_link']);
});

test("a shipper's own mobile on a delivery notice is a note; asking for money makes it a warning again", () => {
  const call = checkClaims(claims({ topic: 'delivery', orderNumbers: [1015], amounts: [{ text: '888.000đ', vnd: 888000 }], phones: ['0129876543'] }), { channels: partnered, orders: cod1015 });
  assert.deepEqual(rules(call), ['ok:order_matches', 'info:unofficial_phone']);
  assert.equal(call.verdict, 'consistent');
  assert.match(call.findings[1].text, /Shipper thường gọi từ số di động riêng/);
  const pay = checkClaims(claims({ topic: 'delivery', orderNumbers: [1015], phones: ['0129876543'], requests: { transfer: 'chuyển khoản trước giúp em' } }), { channels: partnered, orders: cod1015 });
  assert.ok(rules(pay).includes('warning:unofficial_phone'), JSON.stringify(rules(pay)));
  assert.notEqual(pay.verdict, 'consistent');
  // Not a delivery: an unknown number stays a warning.
  assert.deepEqual(rules(checkClaims(claims({ topic: 'refund', phones: ['0129876543'] }), { channels: partnered })), ['warning:unofficial_phone']);
});
