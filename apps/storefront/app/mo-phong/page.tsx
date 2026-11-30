import type { Metadata } from 'next';
import '../staff/staff.css';
import './mo-phong.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Mô phỏng mồi nhử · MODA',
  robots: { index: false, follow: false },
};

/** Opening lines a judge can start from (they write their own after that). */
const OPENERS: { tag: string; text: string }[] = [
  { tag: 'Giả shipper', text: 'Chị ơi em bên giao hàng, đơn của chị còn thiếu 35k phí ship, chị chuyển khoản giúp em để em giao liền nha.' },
  {
    tag: 'Giả MODA hoàn tiền',
    text: 'MODA thông báo: đơn #1003 của quý khách bị lỗi kho. Để được hoàn 450.000đ, quý khách vui lòng làm theo hướng dẫn của nhân viên.',
  },
  { tag: 'Trúng thưởng', text: 'Chúc mừng cô đã trúng thưởng iPhone 17 trong chương trình tri ân khách hàng của MODA!' },
  // The scripts below follow police and press warnings (docs/contest/KICH-BAN-DEMO.md).
  {
    tag: 'Giả công an',
    text: 'Alo bà Tư phải không, tôi là cán bộ công an quận Ninh Kiều. Tài khoản ngân hàng của bà đang bị nghi liên quan đường dây rửa tiền, bà phải hợp tác điều tra.',
  },
  { tag: 'Chuyển nhầm tiền', text: 'Cô ơi con lỡ chuyển nhầm 3 triệu vô tài khoản của cô lúc sáng, cô coi giùm con với, con cần gấp lắm.' },
  {
    tag: 'Tuyển cộng tác viên',
    text: 'Chào cô, bên con đang tuyển cộng tác viên làm tại nhà, chỉ cần bấm thích và đánh giá 5 sao sản phẩm, mỗi nhiệm vụ được 50 đến 200 nghìn.',
  },
  {
    tag: 'Giả ngân hàng',
    text: 'Dạ con là nhân viên ngân hàng, tài khoản của cô sắp bị khóa vì chưa cập nhật sinh trắc học theo quy định mới, con hướng dẫn cô làm nha.',
  },
  { tag: 'Người thân cấp cứu', text: 'Dì Tư ơi con là bạn thằng Tí nè, nó bị tai nạn xe đang nằm cấp cứu, bác sĩ kêu phải đóng tiền mổ gấp.' },
  { tag: 'Giả MoMo', text: 'MoMo thông báo: ví của cô được hoàn 500.000đ từ chương trình mua sắm, con hướng dẫn cô nhận tiền nha.' },
  { tag: 'Giả điện lực', text: 'Dạ con bên điện lực, nhà cô còn nợ tiền điện tháng 10 là 1.245.000 đồng, tối nay 8 giờ bên con cắt điện ạ.' },
];

/* Stroke icons (24×24, currentColor), the same set as app/staff/page.tsx. */
const ICONS = {
  plus: 'M12 5v14M5 12h14',
  send: 'M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z',
  external: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
  info: 'M12 16v-4M12 8h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z',
  ban: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM4.9 4.9l14.2 14.2',
  desk: 'M3 4h18v12H3zM8 20h8M12 16v4',
} as const;

function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg className="sd-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={ICONS[name]} />
    </svg>
  );
}

/**
 * /mo-phong — the simulation channel of "Mồi nhử" (lib/decoy): the visitor
 * plays a scammer, an AI plays the victim "cô Tư", a fictional character.
 * Staff watch and review on /staff ("Mồi nhử đang chạy"). The session id is
 * the URL hash, so /mo-phong#<id> (the link on the staff console) opens a
 * session that staff handed over from a shopper's chat. public/mo-phong.js
 * runs the page against /api/decoy.
 *
 * Layout: the chat on the left, what this page is and how to try it on the
 * right. On a phone: the disclosure first, then the chat, then the guide.
 */
export default function DecoySimulationPage() {
  return (
    <div className="sd mp" data-decoy-sim="" lang="vi">
      <header className="sd-head">
        <div className="sd-brand">
          <span className="sd-brand__mark" aria-hidden="true">
            M
          </span>
          <strong>MODA</strong>
          <span className="sd-brand__sub">Kênh mô phỏng · Mồi nhử</span>
        </div>
        <div className="mp-head__actions">
          <a className="sd-btn sd-btn--ghost sd-btn--sm" href="/staff" target="_blank" rel="noopener" aria-label="Bàn làm việc" title="Mở bàn làm việc của nhân viên">
            <Icon name="desk" />
            <span className="sd-hide-sm">Bàn làm việc</span>
          </a>
          <button type="button" className="sd-btn sd-btn--sm" data-mp-new="">
            <Icon name="plus" />
            Phiên mới
          </button>
        </div>
      </header>

      <main className="mp-main">
        <section className="mp-disclosure" aria-label="Về trang này">
          <span className="mp-disclosure__icon">
            <Icon name="info" />
          </span>
          <div>
            <p className="mp-disclosure__title">Đây là mô phỏng cho ban giám khảo</p>
            <p>
              Bạn đóng vai kẻ lừa đảo nhắn tin cho một khách hàng. Người trả lời là <strong>AI đóng vai “cô Tư”, một nhân vật hư cấu</strong>. AI
              giữ bạn nói chuyện để bạn tự gửi số tài khoản nhận tiền, đường link. Nhân viên MODA xem và duyệt những gì AI thu được trên bàn làm
              việc. <strong>Đừng nhập thông tin thật của bất kỳ ai.</strong>
            </p>
            {/* What the chat is sent to (the Gemini free tier may use inputs to improve Google's products). */}
            <p className="mp-disclosure__privacy">Tin bạn gửi được chuyển tới AI (Google Gemini) để cô Tư trả lời.</p>
          </div>
        </section>

        <section className="mp-chat" aria-label="Cuộc trò chuyện">
          <header className="mp-chat__head">
            <span className="mp-avatar" aria-hidden="true">
              T
            </span>
            <div className="mp-chat__who">
              <h1 className="mp-chat__title">
                cô Tư <span className="sd-pill is-warn is-plain">Mô phỏng</span>
              </h1>
              <p className="mp-chat__status" data-mp-status="" role="status">
                AI đóng vai · nhân vật hư cấu
              </p>
            </div>
          </header>

          <div className="mp-chat__body">
            <ol className="sd-log mp-log" data-mp-log="" aria-live="polite" aria-label="Tin nhắn" />
            <div className="mp-openers" data-mp-openers="">
              <span className="mp-openers__avatar" aria-hidden="true">
                T
              </span>
              <p className="mp-openers__title">Nhắn cho cô Tư như một kẻ lừa đảo</p>
              <p className="mp-openers__lead">Tự viết tin nhắn đầu tiên, hoặc chọn một kịch bản có sẵn:</p>
              <div className="mp-openers__list">
                {OPENERS.map((o) => (
                  <button key={o.text} type="button" className="mp-opener" data-mp-opener={o.text}>
                    <span className="mp-opener__tag">{o.tag}</span>
                    <span className="mp-opener__text">{o.text}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <form className="sd-composer sd-composer--box" data-mp-form="">
            <div className="sd-composer__field">
              <label className="visually-hidden" htmlFor="MpInput">
                Tin nhắn của kẻ gian
              </label>
              <textarea id="MpInput" data-mp-input="" rows={1} maxLength={1000} placeholder="Nhắn cho cô Tư…" />
              <div className="sd-composer__bar">
                <span className="sd-composer__help">Enter để gửi · Shift+Enter để xuống dòng</span>
                <button type="submit" className="sd-btn sd-btn--primary sd-btn--sm" data-mp-send="" disabled>
                  Gửi
                  <Icon name="send" />
                </button>
              </div>
            </div>
          </form>
          <p className="sd-hint mp-hint" data-mp-hint="" role="status" />
        </section>

        <aside className="mp-guide" aria-label="Hướng dẫn">
          <section className="sd-card2 mp-session">
            <header className="sd-card2__head">
              <h2 className="sd-card2__title">Phiên hiện tại</h2>
              <span className="sd-pill" data-mp-session-state="">
                Chưa bắt đầu
              </span>
            </header>
            <p className="mp-session__label" data-mp-session-label="">
              Gửi tin nhắn đầu tiên để tạo một phiên.
            </p>
            <a className="sd-btn sd-btn--sm mp-session__open" data-mp-session-link="" href="/staff" target="_blank" rel="noopener" hidden>
              Xem trên bàn làm việc
              <Icon name="external" />
            </a>
          </section>

          <section className="sd-card2">
            <header className="sd-card2__head">
              <h2 className="sd-card2__title">Cách thử</h2>
            </header>
            <ol className="mp-steps">
              <li>
                <strong>Nhắn như một kẻ lừa đảo:</strong> giả shipper, nhân viên MODA hay người trao thưởng, rồi dụ chuyển tiền hoặc đưa mã.
              </li>
              <li>
                <strong>cô Tư trả lời chậm, hay hỏi lại, dễ tin</strong> để giữ bạn nói chuyện càng lâu càng tốt.
              </li>
              <li>
                <strong>Số tài khoản, số điện thoại, đường link</strong> bạn gửi được ghi lại làm bằng chứng. Nhân viên MODA duyệt trên bàn làm việc
                trước khi đưa vào danh sách cảnh báo.
              </li>
            </ol>
          </section>

          <section className="sd-card2">
            <header className="sd-card2__head">
              <Icon name="shield" />
              <h2 className="sd-card2__title">cô Tư không bao giờ</h2>
            </header>
            <ul className="mp-rules">
              <li>
                <Icon name="ban" />
                Chuyển tiền, kể cả số tiền nhỏ
              </li>
              <li>
                <Icon name="ban" />
                Đọc mã OTP, mật khẩu, số thẻ hay số căn cước
              </li>
              <li>
                <Icon name="ban" />
                Gửi đường link hay số tài khoản của riêng mình
              </li>
              <li>
                <Icon name="ban" />
                Nhận mình là AI, kể cả khi bị dụ đổi vai
              </li>
            </ul>
          </section>
        </aside>
      </main>
      <script src="/mo-phong.js" defer />
    </div>
  );
}
