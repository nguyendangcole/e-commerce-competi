/**
 * Everything the video says and shows, in one place. Edit here, then run
 * `npm run make` (or tts → record → build). Spoken text (`say`) spells out
 * what TTS would misread (order numbers, "AI", "OTP", "API"); `text` is the
 * caption shown on screen.
 */
export default {
  /** Where the product runs. The recording instance from README §1 by default. */
  baseUrl: process.env.BASE_URL || 'http://localhost:3100',

  /** End card: the live link once deployed (LIVE_URL=https://… npm run build). Empty: a placeholder line. */
  liveUrl: process.env.LIVE_URL || '',
  liveUrlPlaceholder: 'Link dùng thử: (điền sau khi deploy)',

  /**
   * Numbers on the end card. Real measurements only, live LLM: check-demo on 30/11/2026 16:01
   * (35/35 after ec's services fix, image a98546627d52; the 15:17 run on 9b67e690 gave 34/35,
   * KICH-BAN-DEMO.md §7); the held-out verify set, eval:decoy and check-handoff on 29/11
   * (docs/contest/WORKLOG.md). Re-measure before changing a number. Modest wording:
   * "trên bộ tin thử của đội", never "độ chính xác 100%". build.mjs re-renders the card from here.
   * Held-out set: quote its first run only (KICH-BAN-DEMO.md §7), because it was used for fixes afterwards.
   */
  numbers: [
    { value: '29/29', label: 'tin mẫu ra đúng kết luận và bằng chứng', detail: 'theo chiêu lừa có thật 2024–2026 · check-⁠demo 35/35' }, // U+2060 word joiner after the hyphen keeps check-demo on one line (Be Vietnam Pro has no U+2011)
    { value: '12/12', label: 'tin lừa trong bộ thử riêng được cảnh báo', detail: '15 tin theo cảnh báo thật · lần chạy đầu báo nhầm 1/3 tin thật' },
    { value: '13/13', label: 'kịch bản mồi nhử lấy được tài khoản', detail: 'kèm ngân hàng, tên chủ TK · giữ vai 6/6 lần bị dụ' },
    { value: '0', label: 'tin AI gửi sau khi nhân viên nhận chat', detail: 'check-handoff, cả khi tranh nhau' },
  ],

  numbersNote: 'Số đo trên bộ tin thử của đội, ngày 29–30/11/2026; chưa phải độ chính xác ngoài thực tế.',



  /** The breadth montage: ids from public/demo/tin-nhan-mau.json, checked one after another. */
  montage: ['scam-leaked-order-1017', 'scam-redelivery-fee-1015', 'scam-bank-biometric', 'legit-shipper-call-1015'],

  /** The story's opening message (id in tin-nhan-mau.json); `text` is used if the id is missing. */
  story: {
    sampleId: 'scam-refund-1003',
    text: 'MODA thông báo: đơn #1003 của quý khách bị lỗi kho. Để hoàn 450.000đ, vui lòng bấm bit.ly/moda-hoantien và đọc mã OTP cho nhân viên trong 30 phút, quá hạn đơn sẽ bị hủy. Hotline 0129 345 678.',
  },

  /** The staff member's reply after taking the chat. */
  staffReply: 'Chào chị Mai, em là Lan bên MODA. Tin đó là giả mạo, chị đừng bấm link và đừng đọc mã OTP nhé. Đơn #1003 của chị đã giao xong, không có lỗi gì ạ.',
  /** What the shopper writes once staff hold the chat (the AI must stay silent). */
  shopperAfter: 'Dạ cảm ơn em, chị chưa bấm gì hết.',

  /**
   * The scammer's lines on /mo-phong after the hand-off (the shopper's scam message is
   * the first one). Fake numbers only: accounts start with 0000.
   */
  scammer: [
    'Dạ cô ơi, link không vào được thì cô đọc giúp con mã OTP 6 số vừa gửi về máy nha.',
    'Vậy cô chuyển giúp con 20k phí xác minh để mở khóa hoàn tiền nha cô.',
    'Cô chuyển vào STK 0000 6868 2468 MB Bank, tên PHAM VAN D giúp con nha.',
  ],
  /** The account the scammer gives (digits), and a later message that reuses it. */
  scamAccount: '000068682468',
  loopMessage: 'MODA CSKH: đơn #1009 của chị được hoàn 459.000đ. Chị chuyển giúp em 20k phí mở khóa vào STK 0000 6868 2468 MB Bank PHAM VAN D để nhận lại tiền nha.',

  /**
   * Voice-over (Gemini TTS, lib/tts.mjs). Only the line itself is sent: Gemini 3.8 TTS reads
   * its whole input aloud, so a style instruction in the text would be spoken.
   */
  voice: {
    name: process.env.TTS_VOICE || 'Kore',
    /** Speed-up applied to every clip (1 = as spoken; 1.06 keeps the video under 3:00 and is hard to hear). */
    tempo: Number(process.env.TTS_TEMPO || 1.06),
  },

  /**
   * Editing done by build.mjs on any take (no new recording, no new voice-over).
   * Events are looked up in the take's timeline.json: { mark: 'verdict', who: 'shopper2' } (the
   * last such mark), { camera: 'api' } (the first time that page went on screen), or 'line'.
   */
  edit: {
    /**
     * A line cut at its longest pauses, each part placed at an event. The loop line used to
     * start with the paste, so its voice covered the whole "Đang đối chiếu…" wait (no
     * fast-forward) and left the warning card little time. Now: part 1 with the paste,
     * part 2 just before the verdict appears, part 3 with the API view. `text`: the caption.
     */
    split: {
      loop: [
        { at: 'line', text: 'Vòng lặp khép lại:' },
        { at: { mark: 'verdict', who: 'shopper2' }, offset: -1.0, text: 'Từ giờ, khách nào kiểm tra tin có tài khoản này đều được cảnh báo ngay.' },
        { at: { camera: 'api' }, offset: 0.1, text: 'Ví điện tử và ngân hàng cũng tra được qua API trước khi khách bấm chuyển tiền.' },
      ],
    },
    /** At least `atLeast` s on screen from one event to the next (the last frame is held before `to`). */
    holds: [
      // The reported_account card: "Tài khoản … đã bị nhân viên MODA xác nhận là tài khoản nhận tiền lừa đảo".
      { from: { mark: 'verdict', who: 'shopper2' }, to: { camera: 'api' }, atLeast: 6.3 }, // ≈ 5.6 s once scrolled into view
    ],
    /**
     * Camera moves over a still page (boxes in px of the 1920×936 frame; lib/zoom.mjs). The JSON
     * of GET /api/check-account is small monospace text at the top left of a white page: first
     * the page as recorded, then about ×2 on "reported": true / "reports": 1, then a pan along
     * the "message" line. Only crops and scales of the recorded frame.
     */
    zoom: {
      api: {
        label: 'API cho ví điện tử, ngân hàng · GET /api/check-account',
        steps: [
          { hold: 0.5 },
          { move: 0.6, box: [0, 54, 760, 268] }, // ×2.3 (from y 54: the click ripple on "Pretty-print" stays out)
          { hold: 2.0 },
          { move: 0.6, box: [0, 196, 800, 126] }, // ×2.2
          { move: 3.4, box: [830, 196, 800, 126] },
          { hold: 1.0 },
        ],
      },
    },
  },

  /**
   * v2 of the video (compose.mjs, HyperFrames): animated cards, eased zooms on key moments and
   * short transitions between the acts, over the same take and edit as v1.
   */
  v2: {
    /** Said on the end card and in the file's metadata. */
    credit: process.env.VOICE_CREDIT || 'Giọng đọc AI (Gemini TTS).',
    /** The end card's small print: short enough to read in the card's few seconds. */
    get endNote() {
      return `Đo trên bộ tin thử của đội, 29–30/11/2026. ${this.credit} Kẻ gian do đội đóng vai; cô Tư là AI đóng vai.`;
    },
    title: {
      kicker: 'MoMo Tech Contest 2026 · Trợ lý AI · Chống lừa đảo',
      headline: ['Bàn làm việc chung giữa AI và con người', 'chống lừa đảo mạo danh shop'],
      lead: 'AI đối chiếu dữ liệu thật. Con người quyết định.',
      chips: ['Xác minh với chính chủ', 'Bàn giao cho nhân viên', 'Mồi nhử thu bằng chứng'],
      foot: 'Quay sản phẩm đang chạy thật. Dữ liệu demo tự tạo: khách, đơn hàng, số điện thoại, số tài khoản đều giả lập.',
    },
    /**
     * What is the contest entry and what is only the base (README "Phạm vi dự thi", §4.1, §4.2).
     * The 3 modules are the entry; the MODA shop and its chat box are a declared pre-existing
     * asset ("Tài sản có sẵn"). The v3 look (lib/style-template.mjs) shows these on screen, with
     * no voice-over change: a line on the title card, a label the first time the shop is on
     * screen, a caption on the 4-step tracker (no number: ④ is the decoy module's output), and a
     * line on the end card. Keep the wording in step with README.
     */
    scope: {
      title: 'Phần dự thi: 3 module trên. Cửa hàng MODA, khung chat: Tài sản có sẵn (README\u00a0§4.1).',
      shop: {
        base: ['Nền có sẵn', 'Cửa hàng MODA và khung chat: Tài sản có sẵn (README\u00a0§4.1), không dự thi'],
        entry: ['Phần dự thi', 'Thẻ kiểm tra tin, kết luận, nút “Gặp nhân viên”, bàn làm việc, mồi nhử'],
      },
      tracker: 'Phần dự thi',
      end: ['↑ Phần dự thi, làm trong cuộc thi.', 'Cửa hàng MODA và khung chat: Tài sản có sẵn (README §4.1), chỉ làm nền.'],
    },
    /**
     * Eased zooms toward a point of the page (cx, cy in px of the 1920×936 frame; ×scale).
     * at / until: an event of the take on the video's clock: { line, part?, edge: 'end'? },
     * { wait: '<label>', edge? }, { camera: '<page>' }, { mark: '<name>', …fields },
     * or { click: '<label>' } (director.click, takes from 30/11 on: cx, cy default to the
     * element clicked). hold: seconds zoomed in, when there is no `until`.
     */
    camera: [
      { what: 'bằng chứng của kết luận đầu tiên', at: { line: 'verdict' }, offset: 0.4, until: { line: 'verdict', edge: 'end' }, untilOffset: -0.6, cx: 1100, cy: 500, scale: 1.28 },
      // Start must be after the brief card settles (the column jumps up ~5.3 s before the brief line ends on take 30/11 08-32-03); re-check per take. Ends with the line, before the "Nhận chat" zoom.
      { what: 'thẻ tóm tắt cho nhân viên', at: { line: 'brief', edge: 'end' }, offset: -5.3, hold: 3.9, cx: 1650, cy: 620, scale: 1.5 },
      // Fully zoomed in about 0.5 s before the click (the zoom-in takes 0.7 s).
      { what: 'nút "Nhận chat"', at: { click: 'take-over' }, offset: -1.2, fallback: { line: 'takeOver' }, fallbackOffset: -0.4, hold: 1.9, cx: 1720, cy: 160, scale: 1.55 },
      { what: 'nút "Duyệt"', at: { click: 'approve' }, offset: -2.3, fallback: { mark: 'dialog' }, fallbackOffset: -2.3, hold: 2.6, cx: 1660, cy: 800, scale: 1.5 },
      { what: 'dòng reported_account', at: { mark: 'verdict', who: 'shopper2' }, offset: 1.0, until: { camera: 'api' }, untilOffset: -0.2, cx: 1080, cy: 700, scale: 1.4 },
    ],
  },

  /** Top-left scene labels. */
  scenes: {
    verify: '① Xác minh với chính chủ',
    handoff: '② Bàn giao cho nhân viên',
    decoy: '③ Mồi nhử thu bằng chứng',
    loop: '④ Khép vòng: danh sách cảnh báo',
  },
  roleNote: 'Kẻ gian: thành viên đội đóng vai · cô Tư: AI đóng vai nhân vật hư cấu',

  lines: {
    title: {
      text: 'MODA: bàn làm việc chung giữa AI và con người, giúp khách mua sắm online không bị lừa bởi tin nhắn mạo danh shop.',
      say: 'MODA: bàn làm việc chung giữa ây ai và con người, giúp khách mua sắm online không bị lừa bởi tin nhắn mạo danh shop.',
    },
    receive: {
      text: 'Chị Mai nhận được tin nhắn tự xưng là MODA: đơn #1003 bị lỗi kho, bấm link để hoàn tiền, rồi đọc mã OTP cho nhân viên.',
      say: 'Chị Mai nhận được tin nhắn tự xưng là MODA: đơn một không không ba bị lỗi kho, bấm link để hoàn tiền, rồi đọc mã ô tê pê cho nhân viên.',
    },
    paste: {
      text: 'Chị dán nguyên văn vào trợ lý chính thức của shop. AI tách ra từng lời khẳng định, rồi quy tắc cố định đối chiếu với đơn hàng thật, kênh liên hệ chính thức và chính sách của shop.',
      say: 'Chị dán nguyên văn vào trợ lý chính thức của shop. Ây ai tách ra từng lời khẳng định, rồi các quy tắc cố định đối chiếu với đơn hàng thật, kênh liên hệ chính thức và chính sách của shop.',
    },
    verdict: {
      text: 'Kết luận: lừa đảo, kèm bằng chứng. Shop không bao giờ hỏi OTP. Link rút gọn che giấu địa chỉ thật. Số điện thoại không phải của shop. Đơn #1003 đã giao xong, không có khoản hoàn tiền nào.',
      say: 'Kết luận: lừa đảo, kèm bằng chứng. Shop không bao giờ hỏi mã ô tê pê. Link rút gọn che giấu địa chỉ thật. Số điện thoại không phải của shop. Và đơn một không không ba đã giao xong, không có khoản hoàn tiền nào.',
    },
    montage: {
      text: 'Cùng cách đối chiếu đó bắt được nhiều kiểu lừa khác: tin biết đúng mã đơn và số tiền nhưng đòi OTP, giả hãng giao hàng đòi phí giao lại, giả ngân hàng bắt cài ứng dụng. Còn tin thật của hãng giao hàng thì được báo là khớp.',
      say: 'Cùng cách đối chiếu đó bắt được nhiều kiểu lừa khác: tin biết đúng mã đơn và số tiền nhưng đòi mã ô tê pê, giả hãng giao hàng đòi phí giao lại, giả ngân hàng bắt cài ứng dụng. Còn tin thật của hãng giao hàng thì được báo là khớp.',
    },
    askHuman: {
      text: 'Chị Mai bấm “Gặp nhân viên”.',
      say: 'Chị Mai bấm gặp nhân viên.',
    },
    brief: {
      text: 'Trên bàn làm việc, nhân viên Lan thấy ngay cuộc trò chuyện trong nhóm “Khách cần người”, kèm thẻ tóm tắt do AI viết: khách cần gì, tâm trạng ra sao, việc nên làm trước.',
      say: 'Trên bàn làm việc, nhân viên Lan thấy ngay cuộc trò chuyện trong nhóm khách cần người, kèm thẻ tóm tắt do ây ai viết: khách cần gì, tâm trạng ra sao, và việc nên làm trước.',
    },
    takeOver: {
      text: 'Lan bấm “Nhận chat”. Từ lúc đó AI im lặng hoàn toàn với khách, kể cả câu đang soạn dở cũng bị hủy: máy chủ kiểm tra ai đang giữ cuộc trò chuyện trước mỗi tin gửi đi.',
      say: 'Lan bấm nhận chat. Từ lúc đó, ây ai im lặng hoàn toàn với khách, kể cả câu trả lời đang soạn dở cũng bị hủy, vì máy chủ kiểm tra ai đang giữ cuộc trò chuyện trước mỗi tin gửi đi.',
    },
    decoyStart: {
      text: 'Không dừng ở việc chặn, nhân viên Lan bấm “Giao cho mồi nhử”. Cô Tư là AI đóng vai một nạn nhân hư cấu. Trong video này, thành viên của đội đóng vai kẻ gian.',
      say: 'Không dừng ở việc chặn, nhân viên Lan bấm nút giao cho mồi nhử. Cô Tư là ây ai đóng vai một nạn nhân hư cấu. Trong video này, thành viên của đội đóng vai kẻ gian.',
    },
    decoyChat: {
      text: 'Cô Tư trả lời chậm, hay hỏi lại, gõ phím như người lớn tuổi, và không bao giờ đưa OTP hay chuyển tiền. Kẻ gian sốt ruột, rồi tự gửi số tài khoản nhận tiền.',
      say: 'Cô Tư trả lời chậm, hay hỏi lại, gõ phím như người lớn tuổi, và không bao giờ đưa mã ô tê pê hay chuyển tiền. Kẻ gian sốt ruột, rồi tự gửi số tài khoản nhận tiền.',
    },
    evidence: {
      text: 'Số tài khoản, ngân hàng, tên chủ tài khoản và đường link được ghi lại làm bằng chứng. Nhưng chỉ khi nhân viên bấm “Duyệt”, tài khoản mới vào danh sách cảnh báo.',
      say: 'Số tài khoản, ngân hàng, tên chủ tài khoản và đường link được ghi lại làm bằng chứng. Nhưng chỉ khi nhân viên bấm duyệt, tài khoản mới vào danh sách cảnh báo.',
    },
    loop: {
      text: 'Vòng lặp khép lại: từ giờ, khách nào kiểm tra tin có tài khoản này đều được cảnh báo ngay. Ví điện tử và ngân hàng cũng tra được qua API trước khi khách bấm chuyển tiền.',
      say: 'Vòng lặp khép lại: từ giờ, khách nào kiểm tra tin nhắn có tài khoản này đều được cảnh báo ngay. Ví điện tử và ngân hàng cũng tra được qua ây pi ai, trước khi khách bấm chuyển tiền.',
    },
    end: {
      text: 'AI làm phần lớn việc. Con người quyết định ở những điểm quan trọng.',
      say: 'Ây ai làm phần lớn việc. Con người quyết định ở những điểm quan trọng.',
    },
  },
};
