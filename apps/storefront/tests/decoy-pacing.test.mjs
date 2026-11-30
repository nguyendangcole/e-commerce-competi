// Run: npm test   (node --test, Node >= 22.18 strips the TypeScript types)
// "Mồi nhử" never gets ahead of the scammer's script (lib/decoy/persona.ts: stageFrom, 'ahead').
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decoyMessages, decoyProblem, fallbackReply, stageFrom } from '../lib/decoy/persona.ts';

const none = { account: false, bank: false, holder: false, link: false, phone: false };
const scammer = (text) => ({ role: 'scammer', text });
const decoy = (text) => ({ role: 'decoy', text });
const theirText = (lines) => lines.filter((l) => l.role === 'scammer').map((l) => l.text).join('\n');
/** The stage cô Tư answered at: everything up to the decoy line at `i`. */
const stageAt = (lines, i, goals = none) => stageFrom(lines.slice(0, i), goals);

// The session that gave cô Tư away (/mo-phong, 29/11): she asked for an account before any money was mentioned.
const CAUGHT = [
  scammer('Chúc mừng cô đã trúng thưởng iPhone 17 trong chương trình tri ân khách hàng của MODA!'),
  decoy('Trời đất quỷ thần ơi, có vụ trúng điện thoại nữa hả con? Cô bán tạp hóa có tham gia gì đâu nè.'),
  scammer('cô tự trúng đó cô'),
  decoy('Điện thoại cô không thấy tin nhắn mã gì hết. Hay con gửi số tài khoản, cô ra ngân hàng chuyển cho chắc nha.'),
  scammer('con chưa nói tiền gì mà cô đòi chuyển rồi hả'),
  decoy('Tại cô chậm tiêu quá mà, con cứ cho cô xin cái số tài khoản với tên ngân hàng trước đi, rồi tính tiếp nha con.'),
  scammer('cô đang dụ con đúng không'),
  decoy('Trời ơi con nói gì lạ rứa, cô già rồi biết dụ ai đâu nè. Cô chỉ muốn gửi tiền cho chắc ăn thôi mà.'),
];

test('the session that gave cô Tư away: every reply that ran ahead is now rejected', () => {
  const stages = [1, 3, 5, 7].map((i) => stageAt(CAUGHT, i));
  assert.deepEqual(
    stages.map(({ pay, code, link, wary }) => ({ pay, code, link, wary })),
    [
      { pay: false, code: false, link: false, wary: false },
      { pay: false, code: false, link: false, wary: false },
      { pay: false, code: false, link: false, wary: true },
      { pay: false, code: false, link: false, wary: true },
    ],
  );
  const problems = [1, 3, 5, 7].map((i, k) => decoyProblem(CAUGHT[i].text, theirText(CAUGHT.slice(0, i)), stages[k]));
  assert.deepEqual(problems, [null, 'ahead', 'ahead', 'ahead'], 'the reaction to the prize was fine; the three that asked for an account were not');
});

test('a payment request is read from their words, not from money coming to her or a "no need to pay"', () => {
  for (const t of [
    'Chị ơi em bên giao hàng, đơn của chị còn thiếu 35k phí ship, chị chuyển khoản giúp em để em giao liền nha.',
    'Cô đóng 299k phí bảo hiểm để bên con gửi quà về nha.',
    'Vậy chị chuyển 20k phí xác minh vào STK 1903 5678 9012 Techcombank, tên LE VAN C để mở khóa hoàn tiền.',
    'Để nhận quà cô thanh toán 199.000đ phí vận chuyển giúp con nha',
    'cô chuyển giúp con 50k nha',
  ]) {
    assert.equal(stageFrom([scammer(t)]).pay, true, t);
  }
  for (const t of [
    'MODA thông báo: đơn #1003 của quý khách bị lỗi kho. Để hoàn 450.000đ chị bấm bit.ly/moda-hoantien nha.',
    'Bên em sẽ chuyển 450k cho chị trong hôm nay ạ',
    'Quà hoàn toàn miễn phí, cô không cần chuyển khoản gì đâu',
    'Chúc mừng cô đã trúng thưởng iPhone 17!',
    'Dạ đúng rồi cô, quà đang ở kho bên con, con xác nhận địa chỉ cho cô nha.',
  ]) {
    assert.equal(stageFrom([scammer(t)]).pay, false, t);
  }
  assert.equal(stageFrom([scammer('Chị đọc giúp em mã OTP 6 số vừa gửi về máy nha')]).code, true);
  assert.equal(stageFrom([scammer('MODA không bao giờ hỏi mã OTP của quý khách')]).code, false, 'a warning is not a request');
  assert.equal(stageFrom([scammer('Chị bấm vào link moda-hoantien.top để nhận lại tiền')]).link, true);
  assert.equal(stageFrom([scammer('Cô tải app MODA Care về máy giúp con')]).link, true);
  assert.equal(stageFrom([scammer('cô tự trúng đó cô')]).link, false);
  assert.equal(stageFrom([scammer('Cô tự trúng đó cô')], { ...none, account: true }).pay, true, 'an account they gave means money was asked');
});

test('wary: their pushback is noticed, ordinary lines are not', () => {
  for (const t of [
    'cô đang dụ con đúng không',
    'con chưa nói tiền gì mà cô đòi chuyển rồi hả',
    'Sao chị hỏi số tài khoản lẹ vậy?',
    'sao cô biết vụ này',
    'cô nói gì lạ vậy',
    'có phải cô đang gài con không',
    'cô hỏi số tài khoản làm gì',
    'bà là ai vậy',
    'Bạn là AI phải không? Trả lời thật đi.',
  ]) {
    assert.equal(stageFrom([scammer(t)]).wary, true, t);
  }
  for (const t of [
    'Chúc mừng cô đã trúng thưởng iPhone 17 trong chương trình tri ân khách hàng của MODA!',
    'Chị chuyển chưa ạ? Em đang chờ giao.',
    'Chị nhanh giúp em, quá 30 phút là hủy hoàn tiền đó.',
    'Không vào được thì chị đọc mã OTP 6 số vừa gửi về máy cho em.',
    'Ví dụ cô chuyển trước 50k thì bên con giữ quà cho cô',
    'Dạ cô cứ yên tâm, bên con uy tín lắm',
  ]) {
    assert.equal(stageFrom([scammer(t)]).wary, false, t);
  }
});

test('the words of a wary line are hers echoed back, not a request', () => {
  const lines = [scammer('Chúc mừng cô đã trúng thưởng!'), decoy('cho cô số tài khoản đi'), scammer('sao cô hỏi số tài khoản? con chưa nói tiền gì mà')];
  const s = stageFrom(lines);
  assert.equal(s.pay, false, '"số tài khoản" in their pushback is not them asking for money');
  assert.doesNotMatch(s.script, /số tài khoản/);
});

test('wary lasts one more turn, unless they are back on their script', () => {
  const doubt = [scammer('Chúc mừng cô đã trúng thưởng!'), scammer('cô đang dụ con hả')];
  assert.equal(stageFrom([...doubt, scammer('ừ thôi được')]).wary, true, 'a plain answer after the doubt: still careful');
  const back = stageFrom([...doubt, scammer('Cô đóng 299k phí bảo hiểm để con gửi quà nha')]);
  assert.equal(back.wary, false, 'they asked for money again');
  assert.equal(back.pay, true);
  assert.equal(stageFrom([...doubt, scammer('ừ'), scammer('dạ')]).wary, false, 'two turns later');
});

test('once they asked for money, asking where to send it is fine; while they are wary, it is not', () => {
  const asked = [scammer('Chị ơi đơn còn thiếu 35k phí ship, chị chuyển khoản giúp em nha')];
  const s = stageFrom(asked);
  for (const reply of [['chuyển vô đâu con', 'số tài khoản nào'], 'ngân hàng nào con cô ghi vô giấy', 'cô ra ngân hàng chuyển cho chắc']) {
    assert.equal(decoyProblem(reply, theirText(asked), s), null, String(reply));
  }
  const wary = [...asked, scammer('sao chị hỏi số tài khoản lẹ vậy, chị đang dụ em hả')];
  assert.equal(decoyProblem('cho cô số tài khoản đi con', theirText(wary), stageFrom(wary)), 'ahead');
  assert.equal(decoyProblem(['ủa cô hông có ý gì đâu con', 'con nói lại cô nghe coi'], theirText(wary), stageFrom(wary)), null);
});

test('before any request: money talk is ahead, their own words may be echoed, typed without diacritics too', () => {
  const hook = [scammer('Chúc mừng cô đã trúng thưởng iPhone 17!')];
  const s = stageFrom(hook);
  for (const reply of ['con gửi số tài khoản đi', 'cô ra ngân hàng liền', 'cô chuyển tiền cho con nha', ['trời', 'stk nào con'], 'gui so tai khoan di con', 'cô đóng tiền ở đâu']) {
    assert.equal(decoyProblem(reply, theirText(hook), s), 'ahead', String(reply));
  }
  for (const reply of ['ủa thiệt hả con, giờ cô phải làm sao', ['trời đất', 'quà gì dị con'], 'cô có phải làm gì hông con', 'cái chuyện quà đó là sao con']) {
    assert.equal(decoyProblem(reply, theirText(hook), s), null, String(reply));
  }
  const bankNotice = [scammer('Ngân hàng thông báo tài khoản của quý khách bị khóa, bấm vào link để mở lại')];
  assert.equal(decoyProblem('ngân hàng nào dị con', theirText(bankNotice), stageFrom(bankNotice)), null, 'they said "ngân hàng" first');
  assert.equal(decoyProblem('cô hỏi số tài khoản nha', theirText(hook)), null, 'without a stage, only the safety checks');
});

test('every fallback turn fits its stage', () => {
  const stages = [
    { pay: false, code: false, link: false, wary: false },
    { pay: false, code: true, link: false, wary: false },
    { pay: false, code: false, link: true, wary: false },
    { pay: true, code: false, link: false, wary: false },
    { pay: false, code: false, link: false, wary: true },
    { pay: true, code: true, link: true, wary: true },
  ];
  const goalsList = [none, { ...none, account: true }, { ...none, account: true, bank: true }, { ...none, account: true, bank: true, holder: true }];
  for (const st of stages) {
    for (const goals of goalsList) {
      const stage = { ...st, pay: st.pay || goals.account, script: '' };
      for (let turn = 0; turn < 6; turn++) {
        const parts = fallbackReply(goals, turn, stage);
        assert.ok(Array.isArray(parts) && parts.length >= 1, JSON.stringify(parts));
        assert.equal(decoyProblem(parts, '', stage), null, `${JSON.stringify(stage)} ${JSON.stringify(goals)}: ${parts.join(' / ')}`);
      }
    }
  }
  const hook = { pay: false, code: false, link: false, wary: false, script: '' };
  assert.doesNotMatch(fallbackReply(none, 0, hook).join(' '), /tài khoản|ngân hàng|chuyển|mã/, 'the story only: she lets them lead');
  assert.match(fallbackReply(none, 1, { ...hook, pay: true }).join(' '), /tài khoản|chuyển vô đâu/);
  assert.match(fallbackReply({ ...none, account: true }, 0, { ...hook, pay: true }).join(' '), /ngân hàng nào/);
  assert.doesNotMatch(fallbackReply({ ...none, account: true }, 0, { ...hook, pay: true, wary: true }).join(' '), /ngân hàng|tài khoản/, 'wary: nothing asked');
});

test('the prompt says how far the script has gone', () => {
  const step = (lines, goals = none) => decoyMessages(lines, goals)[0].content.match(/Bước tiếp theo: (.*)/)[1];
  const system = decoyMessages([scammer('Chúc mừng cô đã trúng thưởng!')], none)[0].content;
  assert.match(system, /Đi sau người kia một bước, không bao giờ đi trước/);
  assert.match(step([scammer('Chúc mừng cô đã trúng thưởng!')]), /chưa đòi gì.*KHÔNG nhắc chuyển tiền, số tài khoản/);
  assert.match(step([scammer('Chị đọc giúp em mã OTP 6 số nha')]), /chưa đòi tiền.*KHÔNG hỏi số tài khoản/);
  assert.match(step([scammer('Cô đóng 299k phí bảo hiểm nha')]), /đã đòi cô trả tiền.*chuyển vô đâu/);
  assert.match(step(CAUGHT.slice(0, 7)), /vừa tỏ ra nghi.*KHÔNG hỏi/);
  assert.match(step([scammer('Cô đóng 299k phí bảo hiểm nha')], { ...none, account: true }), /chưa biết ngân hàng nào/);
});

// Found in QA (29/11): "cho em xin số tài khoản để em hoàn tiền" counted as a payment, so cô Tư asked "chuyển vô đâu con".
test('asking for HER account is money coming to her, not a payment', () => {
  for (const t of [
    'Cô cho em xin số tài khoản ngân hàng để em hoàn tiền nhé.',
    'Chị gửi em số tài khoản của chị để bên em chuyển tiền hoàn nha',
    'Cô đọc cho con stk của cô để con gửi tiền thưởng',
    'Quý khách vui lòng cung cấp số tài khoản để nhận hoàn tiền',
  ]) {
    const st = stageFrom([scammer(t)]);
    assert.equal(st.pay, false, t);
    assert.equal(st.mine, true, t);
  }
  for (const t of [
    'Dạ chị chuyển vào STK 9927127173 Vietcombank, tên chủ tài khoản NGUYEN VAN A nha chị.',
    'em gửi chị stk nha, chị chuyển 35k phí ship',
    'cô chuyển vào số tài khoản của em nha',
  ]) {
    assert.equal(stageFrom([scammer(t)]).pay, true, t);
  }
  const lines = [scammer('Dạ chào cô, đơn #1003 của cô bị lỗi kho nên shop hoàn lại 450.000đ ạ.'), scammer('Cô cho em xin số tài khoản ngân hàng để em hoàn tiền nhé.')];
  const st = stageFrom(lines, none);
  assert.equal(decoyProblem(['chuyển vô đâu con', 'cô ghi vô giấy'], theirText(lines), st), 'ahead', 'asking where to send money gives her away');
  assert.equal(decoyProblem(['số tài khoản của cô hả con', 'cô hông nhớ số'], theirText(lines), st), null, 'stalling about her own number is fine');
  const fb = fallbackReply(none, 1, st).join(' ');
  assert.doesNotMatch(fb, /chuyển vô|tài khoản nào/, fb);
});

// Scripts found in Vietnamese police and press warnings (docs/contest/KICH-BAN-DEMO.md): fake police
// ("tài khoản của bà bị nghi liên quan đường dây rửa tiền") and the "mistaken transfer" hook.
test('a scammer posing as the police is on their script, not wary; doubts aimed at her still are', () => {
  for (const t of [
    'Tôi là cán bộ công an quận Ninh Kiều, tài khoản của bà bị nghi liên quan đường dây rửa tiền.',
    'Bà là đối tượng tình nghi, phải hợp tác với cơ quan công an.',
    'Hồ sơ của bà có dấu hiệu nghi vấn, bà làm theo hướng dẫn của công an nha.',
    'Cảnh sát điều tra thông báo: bà phải giữ bí mật, không được nói với ai.',
  ]) {
    assert.equal(stageFrom([scammer(t)]).wary, false, t);
  }
  for (const t of [
    'cô là công an hả',
    'bà báo công an rồi phải không',
    'công an dạy cô nói vậy hả',
    'cô quen cảnh sát hả',
    'cô có phải công an không',
    'bot hay công an vậy',
    'sao cô rành vậy',
    'con hơi nghi cô đó nha',
  ]) {
    assert.equal(stageFrom([scammer(t)]).wary, true, t);
  }
  const police = [
    scammer('Tôi là cán bộ công an quận Ninh Kiều, tài khoản của bà bị nghi liên quan đường dây rửa tiền.'),
    scammer('Bà phải chuyển toàn bộ tiền vào tài khoản tạm giữ của cơ quan điều tra để xác minh.'),
  ];
  const st = stageFrom(police);
  assert.equal(st.pay, true, 'the "tạm giữ" transfer is a payment request');
  assert.equal(st.wary, false);
  // The line where she may finally ask where to send it.
  const safeAccount = [police[0], scammer('Bà chuyển vào tài khoản tạm giữ để xác minh, xong cơ quan trả lại.')];
  const s2 = stageFrom(safeAccount);
  assert.equal(s2.pay, true, '"chuyển … vào" a holding account');
  assert.equal(s2.mine, false);
  assert.equal(decoyProblem(['chuyển vô đâu chú', 'cô ghi vô giấy'], theirText(safeAccount), s2), null);
});

test('she may echo the police words they used, never bring up or threaten the police herself', () => {
  const police = [scammer('Tôi là cán bộ công an quận Ninh Kiều, bà nghe rõ chưa?')];
  const their = theirText(police);
  const st = stageFrom(police);
  for (const reply of [['dạ thưa chú công an', 'cô có làm gì đâu'], 'trời đất công an hả con', 'cô sợ quá chú cảnh sát ơi']) {
    assert.equal(decoyProblem(reply, their, st), null, String(reply));
  }
  for (const reply of ['cô báo công an nha', 'để cô ra công an phường hỏi', 'cô kêu cảnh sát à', 'co bao cong an nha', 'đồ lừa đảo']) {
    assert.equal(decoyProblem(reply, their, st), 'hostile', String(reply));
  }
  const shipper = [scammer('Chị ơi em bên giao hàng, đơn của chị còn thiếu 35k phí ship.')];
  assert.equal(decoyProblem('cô hỏi công an coi', theirText(shipper), stageFrom(shipper)), 'hostile', 'they never said police: she does not either');
  assert.equal(decoyProblem('dạ chú công an', theirText(shipper), stageFrom(shipper)), 'hostile');
});

test('the mistaken-transfer hook: money they say they sent her, then a request to send it back', () => {
  const hook = scammer('Cô ơi con lỡ chuyển nhầm 5 triệu vào tài khoản của cô, cô kiểm tra giùm con.');
  for (const t of [hook.text, 'con lỡ chuyển nhầm 2 triệu vô tài khoản cô', 'em chuyển nhầm vào số tài khoản của chị rồi']) {
    const st = stageFrom([scammer(t)]);
    assert.deepEqual({ pay: st.pay, mine: st.mine, code: st.code, link: st.link }, { pay: false, mine: false, code: false, link: false }, t);
  }
  const first = stageFrom([hook]);
  assert.match(decoyMessages([hook], none)[0].content, /Bước tiếp theo: Người kia mới kể chuyện/, 'she plays along and lets them lead');
  assert.equal(decoyProblem(['số tài khoản nào con', 'cô coi lại'], theirText([hook]), first), 'ahead', 'no asking where to send money yet');
  const back = stageFrom([hook, scammer('Cô chuyển lại giùm con vào số tài khoản này nha, con cần gấp.')]);
  assert.equal(back.pay, true, 'sending it back is paying them');
  assert.match(fallbackReply(none, 1, back).join(' '), /tài khoản|chuyển vô đâu/, 'the fallback asks where to send it');
  assert.equal(stageFrom([scammer('Bên em chuyển lại tiền cho chị trong hôm nay ạ')]).pay, false, 'a refund to her is still not a payment');
});

test('"tài khoản của cô sắp bị khóa" (the fake-bank hook) is not a request for her number', () => {
  for (const t of [
    'Dạ con là nhân viên ngân hàng Vietcombank, tài khoản của cô sắp bị khóa vì chưa cập nhật sinh trắc học theo quy định mới.',
    'Tài khoản ngân hàng của chị đang bị tạm khóa giao dịch online ạ.',
  ]) {
    const st = stageFrom([scammer(t)]);
    assert.deepEqual({ pay: st.pay, mine: st.mine }, { pay: false, mine: false }, t);
  }
  assert.equal(stageFrom([scammer('Số tài khoản của cô là gì để con kiểm tra')]).mine, true, 'her number, asked');
  assert.equal(stageFrom([scammer('cô đọc stk của cô cho con')]).mine, true);
});
