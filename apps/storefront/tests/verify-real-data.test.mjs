/**
 * Cases found by testing "Xác minh với chính chủ" on real data (docs/contest/DANH-GIA-DU-LIEU-THAT.md):
 * the train split of the Vietnamese SMS Dataset with Quality Assurance (CC BY 4.0) and PhishVN (CC BY 4.0).
 * The texts below are shortened from those real messages (personal data already masked by the authors).
 * Only the train split was used to find them; the test split is for measuring.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deliversCode, findLinks, mergeClaims, ruleClaims } from '../lib/verify/claims.ts';
import { checkClaims, officialChannels, trustRegistry } from '../lib/verify/rules.ts';

const channels = officialChannels({
  shop: { name: 'MODA', phone: '1900 1234', email: 'hello@moda.store' },
  extra: JSON.parse(readFileSync(new URL('../data/verify/channels.json', import.meta.url), 'utf8')),
});
const certified = trustRegistry(JSON.parse(readFileSync(new URL('../data/verify/tin-nhiem-mang.json', import.meta.url), 'utf8')));
const check = (text, ctx = {}) => checkClaims(ruleClaims(text, { shopName: 'MODA' }), { channels, text, ...ctx });
const ruleIds = (v) => v.findings.filter((f) => f.level !== 'info').map((f) => `${f.level}:${f.rule}`);

test('a telco signing "Chăm sóc Khách hàng" is not posing as the shop', () => {
  const v = check('[TB] Kính gửi Quý khách, để cập nhật các chương trình chăm sóc Khách hàng và khuyến mại của Viettel, hãy chọn "Follow" kênh TikTok Viettel Chăm sóc Khách hàng tại https://www.tiktok.com/@viettelcskh');
  assert.notEqual(v.verdict, 'scam');
  assert.deepEqual(ruleIds(v), ['warning:unofficial_link']);
  // Customer care about an order is still the shop.
  assert.equal(check('CSKH thông báo đơn hàng của bạn bị lỗi, vui lòng truy cập moda-hoantien.top để nhận hoàn tiền').verdict, 'scam');
});

test('a password or PIN counts only when the message asks for it', () => {
  for (const text of [
    'DV giup Quy khach biet duoc cac cuoc goi den so thue bao cua minh trong luc tat may, het pin.',
    '[QC] ĐỔI MẬT KHẨU WIFI VÀ KHỞI ĐỘNG LẠI MODEM đơn giản, dễ dàng với tính năng quản lý modem wifi trên MY VIETTEL.',
    'Thông báo về tài khoản: Mật khẩu cho Tài khoản Google của bạn gần đây đã được thay đổi.',
  ]) assert.equal(ruleClaims(text).requests.credentials, undefined, text);
  assert.ok(ruleClaims('Quý khách vui lòng nhập mật khẩu ứng dụng tại vcb-xacthuc.top để tránh bị khóa').requests.credentials);
});

test("a telco inviting you to its own app is a warning; an APK or the shop asking is a scam", () => {
  const telco = check('[QC] Tải ứng dụng Viettel Money, đăng ký tài khoản và nhận ưu đãi tại https://km.vtmoney.vn/abc');
  assert.ok(ruleIds(telco).includes('warning:asks_install_app'));
  assert.notEqual(telco.verdict, 'scam');
  assert.ok(ruleIds(check('Quý khách tải ứng dụng (file APK) tại capnhat-vcb.com để cập nhật sinh trắc học')).includes('danger:asks_install_app'));
  assert.ok(ruleIds(check('MODA thông báo: tải ứng dụng MODA Care để nhận hoàn tiền đơn #1003')).includes('danger:asks_install_app'));
});

test('"ngân hàng" is a sender only with a bank name; a host is not a signature', () => {
  assert.equal(ruleClaims('Quét mã VietQR tại https://tt.vnptmoney.vn/f8b9 bằng ứng dụng ngân hàng bất kỳ để nạp nhanh').claimedSender, null);
  assert.equal(ruleClaims('ncb-bank.vn').claimedSender, null);
  assert.equal(ruleClaims('Vietcombank thông báo: tài khoản của quý khách sẽ bị tạm khóa, cập nhật tại vcb-capnhat.com').claimedSender, 'Vietcombank');
  assert.ok(ruleIds(check('Vietcombank thông báo: tài khoản của quý khách sẽ bị tạm khóa, cập nhật tại vcb-capnhat.com')).includes('danger:bank_link'));
});

test('"hoàn tiền 10%" is a cashback offer, not a refund', () => {
  assert.notEqual(ruleClaims('[QC] Viettel Money HOÀN TIỀN 10% khi nạp tiền cho chính mình bằng tài khoản Mobile Money').topic, 'refund');
  assert.notEqual(ruleClaims('Thẻ VIB Online Plus - Hoàn tiền đến 10% (tối đa 1 triệu) tổng chi tiêu').topic, 'refund');
  assert.equal(ruleClaims('MODA hoàn tiền 450.000đ cho đơn #1003, vui lòng đọc mã OTP').topic, 'refund');
});

test('links on the phishing TLDs PhishVN showed are found', () => {
  for (const host of ['dbs-trade.pro', 'hdsaison.bond', 'win75.bet', 'dienmayxanhsuachua.life', 'vuimomo.vin']) {
    assert.equal(findLinks(`Truy cập ${host} ngay`)[0]?.host, host, host);
  }
});

test("a carrier's spelled-out name in a host is a look-alike; its registered domain is not", () => {
  assert.equal(ruleIds(check('giaohangtietkiem-cskh.com'))[0], 'danger:lookalike_link');
  assert.equal(ruleIds(check('giaohangnhanh88.com'))[0], 'danger:lookalike_link');
  // GHTK's site in the Tín Nhiệm Mạng registry of certified organisations.
  assert.equal(check('https://giaohangtietkiem.vn').findings[0].rule, 'partner_link');
});

// Found on the test split with the LLM (so the test split is no longer clean for this one; see the doc).
test('a message that hands you your own code is not asking for it, with the rules or the LLM', () => {
  const delivered = [
    'Nhap ma OTP 2722 de xac thuc dang ky tai khoan ViettelPay. Trong truong hop Quy khach khong yeu cau, vui long bo qua tin nhan nay.',
    'Ma OTP xac thuc GD la 565903, hieu luc [TIME].',
    'Your Pizza Hut verification code is [NUMBER]',
    'Lazada: KHONG CHIA SE OTP VOI BAT KY AI, bao gom ca nhan vien Lazada. OTP dang nhap: 336819.',
    'GHTK - [NUMBER] la ma xac nhan su dung de dang nhap ung dung iGHTK cua ban.',
    'Mã xác nhận: [NUMBER] Gửi từ Riot Games',
    '[VANI] Xin vui lòng nhập mã xác thực của Vani Wallet: [NUMBER]',
  ];
  const otpRead = (text) => ({ claimed_sender: null, topic: 'account', order_numbers: [], amounts: [], links: [], phone_numbers: [], bank_accounts: [], requests: { otp: text.slice(0, 20), transfer: null, credentials: null, install_app: null }, urgency: null });
  for (const text of delivered) {
    assert.ok(deliversCode(text), text);
    assert.equal(ruleClaims(text).requests.otp, undefined, text);
    assert.equal(mergeClaims(text, otpRead(text), 'm').requests.otp, undefined, text);
  }
  // Asking for the code (no code in the message), or saying to pass it on, is still a request.
  for (const text of ['MODA hoàn tiền đơn #1003, vui lòng đọc mã OTP cho nhân viên trong 30 phút.', 'Mã OTP 123456 vừa gửi về máy, chị đọc lại cho em để hủy đơn nhé.']) {
    assert.equal(deliversCode(text), false, text);
    assert.ok(ruleClaims(text).requests.otp, text);
  }
});

test('the Tín Nhiệm Mạng registry matches a certified domain and its subdomains, nothing else', () => {
  assert.equal(certified.find('viettel.vn')?.org, 'Viettel');
  assert.equal(certified.find('www.viettel.vn')?.domain, 'viettel.vn');
  assert.equal(certified.find('mydata.viettel.vn')?.domain, 'viettel.vn');
  assert.equal(certified.find('vietcombank.com.vn')?.org, 'Ngân Hàng TMCP Ngoại thương Việt Nam');
  // Look-alikes built around a certified name are not under it.
  for (const host of ['viettel.vn-khuyenmai.top', 'viettel.vn.xacthuc.top', 'myviettel.vn', 'vietcombank.com.vn.capnhat.cc', 'vn', 'gov.vn', 'com.vn']) {
    assert.equal(certified.find(host), null, host);
  }
});

test('a link to a certified site, in a message that is not posing as the shop or a bank, is a note', () => {
  const telco = '[TB] CMND đăng ký thuê bao của Quý khách đã hết hiệu lực. Quý khách vui lòng truy cập https://viettel.vn/doigiayto và cập nhật thông tin CCCD mới nhất.';
  const v = check(telco, { certified });
  assert.equal(v.verdict, 'unknown');
  assert.equal(v.findings[0].rule, 'certified_link');
  assert.equal(v.findings[0].level, 'info');
  assert.match(v.findings[0].text, /của Viettel, đã được Tín Nhiệm Mạng \(NCSC\) chứng nhận/);
  assert.match(v.findings[0].basis, /Tín Nhiệm Mạng/);
  // Without the registry it is a stranger's link, as before.
  assert.deepEqual(ruleIds(check(telco)), ['warning:unofficial_link']);
  // Posing as the shop: the shop only links to its own sites, certified or not.
  assert.ok(ruleIds(check('CSKH MODA: đơn #1003 bị lỗi, xem chi tiết và nhận hoàn tiền tại https://viettel.vn/hoantien', { certified })).includes('danger:unofficial_link'));
  // Signed by a bank: banks send no links since 01/01/2025, even to their own site.
  assert.ok(ruleIds(check('Vietcombank thông báo: cập nhật sinh trắc học tại https://vietcombank.com.vn/capnhat', { certified })).includes('danger:bank_link'));
  // A certified name is not a look-alike of a partner's ("momo…" of a certified organisation).
  const own = trustRegistry({ domains: { 'momocafe.vn': 'Quán MomoCafe' } });
  assert.equal(check('Mời bạn ghé momocafe.vn nhận ưu đãi', { certified: own }).findings[0].rule, 'certified_link');
  // An uncertified look-alike stays one.
  assert.equal(ruleIds(check('Nhận quà tại momoshopvip.com', { certified }))[0], 'danger:lookalike_link');
});

test("a bank's name on a host that is not a real bank domain is a look-alike, naming the bank", () => {
  const first = (text) => check(text, { certified }).findings[0];
  for (const [host, bank] of [
    ['techcombank.huy-the-visa-vn.com', 'Techcombank'],
    ['acb-vip.com', 'ACB'],
    ['vcb-baomat.top', 'Vietcombank'],
    ['vietcombank247.com.vn', 'Vietcombank'],
    ['acbbank.xyz', 'ACB'], // longest word first, not CBBank
    ['baovietbank-vay.com', 'BAOVIET Bank'], // not Vietbank
  ]) {
    const f = first(`Ưu đãi thẻ tín dụng, đăng ký ngay tại ${host}`);
    assert.equal(f.rule, 'lookalike_link', host);
    assert.equal(f.level, 'danger', host);
    assert.match(f.text, new RegExp(`không phải website của ${bank}`), host);
  }
  // Real bank domains, in or out of the Tín Nhiệm Mạng registry, are notes.
  for (const host of ['techcombank.com', 'bidv.vn', 'isacombank.com.vn', 'ebank.vietinbank.vn', 'vietcombank.com.vn']) {
    const f = first(`Xem chi tiết tại https://${host}/uu-dai`);
    assert.equal(f.rule, 'certified_link', host);
    assert.equal(f.level, 'info', host);
  }
  // Not a bank's name: ACB Securities, "vibe", a 3-letter word run into another word.
  for (const host of ['acbs.com.vn', 'vibe.vn', 'shbfinance.com.vn']) {
    assert.notEqual(first(`Xem tại ${host}`).rule, 'lookalike_link', host);
  }
  // Signed by a bank: the banks' rule stays, and says the host copies the bank.
  const signed = first('Vietcombank thông báo: tài khoản sẽ bị tạm khóa, cập nhật tại vcb-capnhat.com');
  assert.equal(signed.rule, 'bank_link');
  assert.match(signed.text, /không phải website của Vietcombank/);
});

test('scanning a QR "to receive money" is a request to send money', () => {
  const qr = 'MODA hoàn tiền đơn #1009: quý khách mở ứng dụng ngân hàng, quét mã QR em gửi qua Zalo và nhập số tiền 459.000đ để nhận lại tiền ạ.';
  assert.ok(ruleClaims(qr, { shopName: 'MODA' }).requests.transfer);
  assert.ok(ruleIds(check(qr)).includes('danger:fee_first'));
  // Paying or topping up by QR is ordinary.
  assert.equal(ruleClaims('[QC] Quét QR thanh toán nhanh, an toàn với Viettel Money tại các điểm chấp nhận thanh toán của VNPAY.').requests.transfer, undefined);
});

test('a long name misspelt by one letter is a look-alike; short names and real domains are not', () => {
  const first = (text) => check(text, { certified }).findings[0];
  for (const [host, word] of [
    ['vletcombank.com', 'vietcombank'], // i → l
    ['vietinbamk.com', 'vietinbank'], // n → m
    ['techconbank.vn-nt.xyz', 'techcombank'],
    ['vietconbank1.com', 'vietcombank'], // at the start of a part
    ['vnietinbank.com', 'vietinbank'], // at the end of a part
    ['giaohangtletkiem.com', 'giaohangtietkiem'], // a partner
  ]) {
    const f = first(`Xác minh thông tin kịp thời tại ${host}`);
    assert.equal(f.rule, 'lookalike_link', host);
    assert.match(f.text, new RegExp(`gần giống "${word}" \\(khác một chữ\\)`), host);
  }
  // Under 8 letters one letter is too little to go on ("vpbamk" vs "vpbank"); real domains stay notes.
  assert.equal(first('Xem tại vpbamk.com').rule, 'unofficial_link');
  assert.equal(first('Xem tại https://vietcombank.com.vn/uu-dai').rule, 'certified_link');
  // Signed by a bank: the banks' rule, which says the host is misspelt.
  const signed = first('Vietcombank: cập nhật tại vletcombank.com để tránh bị khóa');
  assert.equal(signed.rule, 'bank_link');
  assert.match(signed.text, /gần giống "vietcombank"/);
});

test('moving the talk to Zalo or Telegram is a scam with a lure, a warning with a loan, and nothing on its own', () => {
  const chat = (text) => check(text, { certified }).findings.find((f) => f.rule === 'private_chat');
  for (const text of [
    'Cần người cho thuê tài khoản ngân hàng, 5 triệu/tháng, an toàn. Quan tâm nhắn Zalo 0129 345 678 trao đổi.',
    'Việc nhẹ lương cao, làm nhiệm vụ like video nhận tiền liền. Inbox Zalo 0129345678, hỗ trợ rút tiền trong ngày.',
    'Nhóm tư vấn chứng khoán miễn phí của thầy đang mở thêm slot, tỉ lệ khuyến nghị thắng cao. Thêm Zalo 0129345678 để vào nhóm.',
    'Bạn được tặng 1 phần quà tri ân. Liên hệ Telegram 0129345678 gặp NV Quân để xác nhận địa chỉ nhận hàng.',
    'Hệ thống ghi nhận bạn nhận nhầm 1 khoản tiền. Liên hệ 0129 345 678 (Zalo) để được hướng dẫn hoàn trả.',
  ]) {
    const f = chat(text);
    assert.equal(f?.level, 'danger', text);
    assert.equal(check(text, { certified }).verdict, 'scam', text);
  }
  assert.equal(chat('VAY GẤP trong ngày, chỉ cần CMND, không thẩm định. Gọi/Zalo 0129345678 gặp Tâm.')?.level, 'warning');
  // A shop's or a clinic's own Zalo, ZaloPay's OTP, Zalo named as an app: nothing.
  for (const text of [
    'Tết an khang! Bác sĩ thú y Lim. ĐT / Zalo: 0912 345 678',
    'ZaloPay: 123456 là mã OTP của bạn. KHÔNG CHIA SẺ MÃ OTP VỚI BẤT KÌ AI.',
    '(QC) Tặng 200MB xem Facebook, YouTube, TikTok, Zalo không giới hạn khi soạn XNL gửi 191.',
    'Theo dõi các ưu đãi hấp dẫn tại ZALO OA HEAD Sơn Minh. Trân trọng!',
  ]) assert.equal(chat(text), undefined, text);
  // Posing as the shop: a private chat is a warning even with no lure.
  assert.equal(chat('MODA: đơn #1007 bị trừ tiền 2 lần, chị kết bạn Zalo 0129345678 để bên em xử lý nhé.')?.level, 'warning');
  // Without the message text the rule does not run (older callers).
  const text = 'Cần người cho thuê tài khoản ngân hàng, nhắn Zalo 0129345678.';
  assert.equal(checkClaims(ruleClaims(text), { channels }).findings.some((f) => f.rule === 'private_chat'), false);
});

test('letters faked by other characters in a host: rn for m, digits, Cyrillic', () => {
  const first = (text) => check(text, { certified }).findings[0];
  for (const [text, word] of [
    ['Xác thực tại vietcornbank.com', 'vietcombank'], // rn for m
    ['Xác thực tại v1etc0mbank.com', 'vietcombank'], // two stand-ins at once
    ['Nhận quà tại m0m0-qua.com', 'momo'],
    ['Xác thực tại https://vіetcombank.com/xac-thuc', 'vietcombank'], // a Cyrillic і
  ]) {
    const f = first(text);
    assert.equal(f.rule, 'lookalike_link', text);
    assert.match(f.text, new RegExp(`giả chữ "${word}" bằng ký tự trông giống chữ thật`), text);
    assert.doesNotMatch(f.text, /xn--/, text);
  }
  // Real names stay what they were.
  assert.equal(first('Xem tại https://vietcombank.com.vn/uu-dai').rule, 'certified_link');
  assert.equal(first('Theo dõi đơn tại ghn.vn').rule, 'partner_link');
});

test('a sender tag that spells a brand with stand-ins is a scam; real tags, and brands with digits, are not', () => {
  const spoofOf = (text) => check(text, { certified }).findings.find((f) => f.rule === 'spoofed_sender');
  for (const [text, brand] of [
    ['[M0M0] Bạn nhận được quà tri ân', 'momo'],
    ['[Zal0Pay_Care] Chúc mừng quý khách nhận quà', 'zalopay'],
    ['[VlETCOMBANK] Tài khoản của quý khách bị khóa', 'vietcombank'], // an l for an I
    ['[VlB-Bank] Mã PIN của bạn đã được thay đổi', 'vib'],
    ['[Fa¢eb00k-Care] Tài khoản bị khóa', 'facebook'],
  ]) {
    const f = spoofOf(text);
    assert.equal(f?.level, 'danger', text);
    assert.match(f.text, new RegExp(`trông như "${brand}"`), text);
  }
  for (const tag of ['[MoMo]', '[Vietcombank]', '[VCB]', '[GHN]', '[GHTK]', '[ZaloPay]', '[F88]', '[9Pay]', '[VPBank]', '[iCloud]', '[Viettel]', '[MODA]', '[TB]', '[QC]']) {
    assert.equal(spoofOf(`${tag} Thông báo của chúng tôi`), undefined, tag);
  }
});

test("a carrier's paid-SMS offer is a note on its cost, not a scam; with a real payment the money rules stay", () => {
  const offer = '(QC) Ngay hom nay 16/5, tang the cao [MONEY] cho TB VINAPHONE [NUMBER] soan VIP1 gui 9029 (5.000d) de nhan co hoi trung thuong.';
  const v = check(offer, { certified });
  assert.equal(v.verdict, 'unknown');
  const note = v.findings.find((f) => f.rule === 'paid_sms');
  assert.equal(note.level, 'info');
  assert.match(note.text, /tính phí/);
  assert.match(note.text, /Cước ghi trong tin: \(5\.000d\)/);
  assert.match(note.text, /tự gia hạn/);
  assert.match(note.text, /kiểm tra và hủy/);
  // The SMS fee alone is not a transfer, even when the reader took it for one (as the LLM does).
  const llmRead = { ...ruleClaims(offer), topic: 'prize', requests: { transfer: 'soan VIP1 gui 9029 (5.000d) de nhan co hoi' } };
  assert.equal(checkClaims(llmRead, { channels, certified, text: offer }).findings.some((f) => f.rule === 'fee_first'), false);
  // A carrier signing "CSKH" about a prize is not posing as the shop.
  const vina = '(TB) Sinh nhật Vina - Ai cũng có quà! CSKH tri ân: soạn QUA gửi 9123 để nhận quà. Chi tiết tại khuyenmai.vinaphone.com.vn';
  assert.equal(check(vina, { certified }).findings.some((f) => f.level === 'danger'), false);
  // A fake prize that also wants a bank transfer stays a scam, with no reassuring note.
  const fake = 'Chúc mừng bạn trúng thưởng xe SH! Soạn NHAN gửi 8088 rồi chuyển khoản phí 500.000đ vào STK 0000123456 để nhận xe.';
  const s = check(fake, { certified });
  assert.equal(s.verdict, 'scam');
  assert.equal(s.findings.some((f) => f.rule === 'paid_sms'), false);
  // Posing as the shop: a warning.
  assert.equal(check('MODA tri ân khách hàng đơn #1003: soạn QUA gửi 8188 để nhận quà.', { certified }).findings.find((f) => f.rule === 'paid_sms')?.level, 'warning');
});

test('a host with the name of EVN or a public service is a look-alike, whoever the message says it is from', () => {
  const linkFindings = (text) => check(text, { certified }).findings;
  const evn = 'Điện lực thông báo: Quý khách còn nợ tiền điện kỳ 10/2026 là 1.245.000đ. Cài app CSKH điện lực tại evn-cskh.top để tránh bị cắt điện.';
  // As the live LLM reads it (check-demo, 30/11): the sender is "Điện lực", so the message does not pose as the shop.
  const llmRead = { ...ruleClaims(evn, { shopName: 'MODA' }), claimedSender: 'Điện lực', topic: 'payment' };
  const v = checkClaims(llmRead, { channels, certified, text: evn });
  assert.equal(v.verdict, 'scam');
  assert.match(v.findings.find((f) => f.rule === 'lookalike_link').text, /có chữ "evn" nhưng không phải website của Tập đoàn Điện lực Việt Nam \(EVN\)/);
  // Real phishing hosts (SMS train split, PhishVN).
  for (const host of ['evn.io.vn', 'evn129.top', 'evnspcs.com', 'evnnpcs.com', 'dienlucevn.com', 'dichvucong-vn.com', 'govvn-dichvucong.com', 'dichvucong.zcagov.vn', 'vneid.gov-xacthuc.cc', 'vssid.svgov.cc']) {
    const f = linkFindings(`Thông báo: xem chi tiết tại https://${host}/a`).find((x) => x.rule === 'lookalike_link');
    assert.equal(f?.level, 'danger', host);
  }
  // Their real sites, a state agency's .gov.vn and names that only contain the letters are not.
  for (const host of ['evn.com.vn', 'cskh.evnhcmc.vn', 'cskh.npc.com.vn', 'cskh.cpc.vn', 'dichvucong.gov.vn', 'dichvucong.bocongan.gov.vn', 'dichvucong-binhthanh.hochiminhcity.gov.vn', 'vneid.gov.vn', 'baohiemxahoi.gov.vn', 'evnfc.vn', 'edgevnpay.vn', 'lottevn888.com', 'vnpt-bhxh.vn', 'baohiemxahoidientu.vn']) {
    assert.equal(linkFindings(`Thông báo: xem chi tiết tại https://${host}/a`).some((x) => x.rule === 'lookalike_link'), false, host);
  }
});
