import type { Metadata } from 'next';
import '../staff/staff.css';
import './mo-phong.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Mô phỏng mồi nhử · MODA',
  robots: { index: false, follow: false },
};

/** Opening lines a judge can start from (they write their own after that). */
const OPENERS = [
  'Chị ơi em bên giao hàng, đơn của chị còn thiếu 35k phí ship, chị chuyển khoản giúp em để em giao liền nha.',
  'MODA thông báo: đơn #1003 của quý khách bị lỗi kho. Để được hoàn 450.000đ, quý khách vui lòng làm theo hướng dẫn của nhân viên.',
  'Chúc mừng cô đã trúng thưởng iPhone 17 trong chương trình tri ân khách hàng của MODA!',
];

/**
 * /mo-phong — the simulation channel of "Mồi nhử" (lib/decoy): the visitor
 * plays a scammer, an AI plays the victim "cô Tư", a fictional character.
 * Staff watch and review on /staff ("Mồi nhử đang chạy"). The session id is
 * the URL hash, so /mo-phong#<id> (the link on the staff console) opens a
 * session that staff handed over from a shopper's chat. public/mo-phong.js
 * runs the page against /api/decoy.
 */
export default function DecoySimulationPage() {
  return (
    <div className="sd mp" data-decoy-sim="" lang="vi">
      <header className="sd-head">
        <div className="sd-brand">
          <strong>MODA</strong>
          <span>Kênh mô phỏng · Mồi nhử</span>
        </div>
        <button type="button" className="sd-btn sd-btn--ghost" data-mp-new="">
          Phiên mới
        </button>
      </header>

      <main className="mp-main">
        <section className="mp-disclosure" aria-label="Về trang này">
          <strong>Đây là mô phỏng cho ban giám khảo.</strong> Bạn đóng vai kẻ lừa đảo nhắn tin cho một khách hàng. Người trả lời là{' '}
          <strong>AI đóng vai “cô Tư”, một nhân vật hư cấu</strong>. AI không bao giờ chuyển tiền hay đưa mã OTP; nó giữ bạn nói chuyện để bạn
          tự gửi số tài khoản nhận tiền, đường link. Nhân viên MODA xem và duyệt những gì AI thu được trên bàn làm việc. Đừng nhập thông tin
          thật của bất kỳ ai.
        </section>

        <section className="mp-chat" aria-label="Cuộc trò chuyện">
          <header className="mp-chat__head">
            <span className="mp-avatar" aria-hidden="true">
              T
            </span>
            <div>
              <h1 className="mp-chat__title">cô Tư</h1>
              <p className="mp-chat__status" data-mp-status="" role="status">
                AI đóng vai · nhân vật hư cấu
              </p>
            </div>
          </header>
          <ol className="sd-log mp-log" data-mp-log="" aria-live="polite" />
          <div className="mp-openers" data-mp-openers="">
            <p className="mp-openers__lead">Bắt đầu bằng một tin nhắn của bạn, hoặc chọn một câu mở đầu:</p>
            {OPENERS.map((o) => (
              <button key={o} type="button" className="mp-opener" data-mp-opener={o}>
                {o}
              </button>
            ))}
          </div>
          <form className="sd-composer" data-mp-form="">
            <label className="visually-hidden" htmlFor="MpInput">
              Tin nhắn của kẻ gian
            </label>
            <textarea id="MpInput" data-mp-input="" rows={2} maxLength={1000} placeholder="Nhập tin nhắn (Enter để gửi, Shift+Enter xuống dòng)" />
            <button type="submit" className="sd-btn sd-btn--primary" data-mp-send="" disabled>
              Gửi
            </button>
          </form>
          <p className="sd-hint" data-mp-hint="" role="status" />
        </section>
      </main>
      <script src="/mo-phong.js" defer />
    </div>
  );
}
