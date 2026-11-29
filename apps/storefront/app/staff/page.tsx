import type { Metadata } from 'next';
import './staff.css';
import { currentStaff, staffEnabled } from '@/lib/staff-auth';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Bàn làm việc · MODA',
  robots: { index: false, follow: false },
};

/**
 * /staff — the staff console: the shop conversations, who owns each one
 * (the assistant AI or a staff member), and the controls to take a
 * conversation over, reply, and hand it back to the AI.
 *
 * The server renders the frame (or the sign-in form); public/staff.js runs it
 * against /api/staff/* (polling: the list every 3 s, the open conversation
 * every 2 s). Accounts: STAFF_USERS (lib/staff-auth.ts).
 *
 * "Tin đáng ngờ": conversations where a message check ("Xác minh với chính
 * chủ", lib/verify) came out scam or suspicious and nobody has taken them
 * yet (`meta.check`, lib/verify/view.ts). A shopper who then asks for a person
 * moves up to "Khách cần người"; the verdict badge follows the conversation.
 *
 * The briefing card (lib/brief) sits on top of a shop conversation: what the
 * shopper needs, the facts, their mood, what to do first. It is written when
 * the shopper asks for a person, and again on "Tóm tắt lại".
 *
 * "Mồi nhử đang chạy": decoy conversations (lib/decoy), where an AI plays the
 * victim to a scammer. "Giao cho mồi nhử" on a shopper's conversation starts
 * one; the evidence it collects waits here for a person to approve
 * (into GET /api/check-account) or reject.
 */
export default async function StaffPage() {
  const staff = await currentStaff();
  return (
    <div className="sd" data-staffdesk="" data-staff={staff ?? ''} lang="vi">
      {staff ? <Desk staff={staff} /> : <SignIn enabled={staffEnabled()} />}
      <script src="/staff.js" defer />
    </div>
  );
}

function SignIn({ enabled }: { enabled: boolean }) {
  return (
    <div className="sd-signin">
      <form className="sd-card" data-sd-login="">
        <h1 className="sd-card__title">Bàn làm việc MODA</h1>
        <p className="sd-card__lead">Dành cho nhân viên chăm sóc khách hàng.</p>
        {enabled ? (
          <>
            <label className="sd-field">
              <span>Tên đăng nhập</span>
              <input name="name" autoComplete="username" required autoFocus />
            </label>
            <label className="sd-field">
              <span>Mật khẩu</span>
              <input name="password" type="password" autoComplete="current-password" required />
            </label>
            <button type="submit" className="sd-btn sd-btn--primary sd-btn--block">
              Đăng nhập
            </button>
            <p className="sd-error" data-sd-error="" role="alert" />
          </>
        ) : (
          <p className="sd-error">Chưa cấu hình tài khoản nhân viên (biến môi trường STAFF_USERS).</p>
        )}
      </form>
    </div>
  );
}

const GROUPS: { key: string; title: string; empty: string }[] = [
  { key: 'waiting', title: 'Khách cần người', empty: 'Không có khách nào đang chờ.' },
  { key: 'suspicious', title: 'Tin đáng ngờ', empty: 'Chưa có tin lừa đảo hay đáng ngờ nào cần xem.' },
  { key: 'decoy', title: 'Mồi nhử đang chạy', empty: 'Chưa có phiên mồi nhử nào.' },
  { key: 'mine', title: 'Bạn đang xử lý', empty: 'Bạn chưa nhận cuộc trò chuyện nào.' },
  { key: 'others', title: 'Nhân viên khác đang xử lý', empty: 'Không có.' },
  { key: 'ai', title: 'Trợ lý AI đang trả lời', empty: 'Chưa có cuộc trò chuyện nào.' },
];

function Desk({ staff }: { staff: string }) {
  return (
    <>
      <header className="sd-head">
        <div className="sd-brand">
          <strong>MODA</strong>
          <span>Bàn làm việc</span>
        </div>
        <div className="sd-me">
          <span>
            Nhân viên: <strong>{staff}</strong>
          </span>
          <button type="button" className="sd-btn sd-btn--ghost" data-sd-logout="">
            Đăng xuất
          </button>
        </div>
      </header>

      <main className="sd-main">
        <aside className="sd-side" aria-label="Cuộc trò chuyện">
          {GROUPS.map((g) => (
            <section key={g.key} className="sd-group" data-sd-group={g.key}>
              <h2 className="sd-group__title">
                {g.title} <span className="sd-count" data-sd-count="" />
              </h2>
              <ul className="sd-list" data-sd-list="" />
              <p className="sd-empty" data-sd-empty="">
                {g.empty}
              </p>
            </section>
          ))}
        </aside>

        <section className="sd-thread" aria-label="Nội dung cuộc trò chuyện">
          <p className="sd-thread__placeholder" data-sd-placeholder="">
            Chọn một cuộc trò chuyện ở cột bên trái.
          </p>
          <div className="sd-thread__view" data-sd-view="" hidden>
            <header className="sd-thread__head">
              <div>
                <h2 className="sd-thread__title" data-sd-title="" />
                <p className="sd-owner" data-sd-owner="" />
                <p className="sd-check" data-sd-check="" hidden />
                <p className="sd-decoy-line" data-sd-decoy-line="" hidden />
              </div>
              <div className="sd-actions">
                <button type="button" className="sd-btn sd-btn--decoy" data-sd-decoy="" hidden>
                  Giao cho mồi nhử
                </button>
                <button type="button" className="sd-btn sd-btn--primary" data-sd-take="" hidden>
                  Nhận chat
                </button>
                <button type="button" className="sd-btn" data-sd-back="" hidden>
                  Trả lại cho AI
                </button>
              </div>
            </header>
            <p className="sd-banner" data-sd-banner="" hidden />
            <section className="sd-brief" data-sd-brief="" hidden aria-label="Thẻ tóm tắt">
              <header className="sd-brief__head">
                <h3 className="sd-brief__title">Tóm tắt cho nhân viên</h3>
                <span className="sd-brief__mood" data-sd-brief-mood="" />
                <button type="button" className="sd-btn sd-btn--ghost sd-brief__refresh" data-sd-brief-refresh="">
                  Tóm tắt lại
                </button>
              </header>
              <p className="sd-brief__need" data-sd-brief-need="" />
              <ul className="sd-brief__facts" data-sd-brief-facts="" />
              <p className="sd-brief__next" data-sd-brief-next="" />
              <p className="sd-brief__meta" data-sd-brief-meta="" />
            </section>
            <section className="sd-evidence" data-sd-evidence="" hidden aria-label="Bằng chứng mồi nhử thu được">
              <h3 className="sd-evidence__title">Bằng chứng mồi nhử thu được</h3>
              <p className="sd-evidence__lead">Một số tài khoản bị nhắc tới chưa phải bằng chứng phạm tội. Chỉ duyệt khi chắc chắn: tài khoản đã duyệt sẽ bị cảnh báo cho mọi người kiểm tra.</p>
              <ul className="sd-evidence__list" data-sd-evidence-list="" />
            </section>
            <ol className="sd-log" data-sd-log="" aria-live="polite" />
            <form className="sd-composer" data-sd-form="">
              <textarea data-sd-input="" rows={2} maxLength={4000} placeholder="Nhận chat để trả lời khách" disabled />
              <button type="submit" className="sd-btn sd-btn--primary" data-sd-send="" disabled>
                Gửi
              </button>
            </form>
            <p className="sd-hint" data-sd-hint="" role="status" />
          </div>
        </section>
      </main>
    </>
  );
}
