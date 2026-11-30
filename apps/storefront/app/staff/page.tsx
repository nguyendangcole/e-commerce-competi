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
 * Layout: the queues on the left, the open conversation in the middle, and
 * what is known about it (check verdict, decoy session, briefing card,
 * evidence) in a context column on the right — a drawer below 1200 px. On a
 * phone the list and the conversation take turns (root class is-thread-open).
 *
 * "Tin đáng ngờ": conversations where a message check ("Xác minh với chính
 * chủ", lib/verify) came out scam or suspicious and nobody has taken them
 * yet (`meta.check`, lib/verify/view.ts). A shopper who then asks for a person
 * moves up to "Khách cần người"; the verdict badge follows the conversation.
 *
 * The briefing card (lib/brief) sits beside a shop conversation: what the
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
    <div className={staff ? 'sd sd--desk' : 'sd'} data-staffdesk="" data-staff={staff ?? ''} lang="vi">
      {staff ? <Desk staff={staff} /> : <SignIn enabled={staffEnabled()} />}
      <script src="/staff.js" defer />
    </div>
  );
}

/* Stroke icons (24×24, currentColor). public/staff.js draws the few it needs itself. */
const ICONS = {
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35',
  chevron: 'M6 9l6 6 6-6',
  back: 'M15 18l-6-6 6-6',
  send: 'M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  chat: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  sparkle: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
  info: 'M12 16v-4M12 8h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z',
  refresh: 'M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6',
  close: 'M18 6 6 18M6 6l12 12',
  target: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  take: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM16 11l2 2 4-4',
  bot: 'M12 8V4H8M4 12a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM2 14h2M20 14h2M15 13v2M9 13v2',
  file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M16 13H8M16 17H8',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
} as const;

function Icon({ name, className }: { name: keyof typeof ICONS; className?: string }) {
  return (
    <svg className={className ? `sd-icon ${className}` : 'sd-icon'} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={ICONS[name]} />
    </svg>
  );
}

function Brand({ sub }: { sub: string }) {
  return (
    <div className="sd-brand">
      <span className="sd-brand__mark" aria-hidden="true">
        M
      </span>
      <strong>MODA</strong>
      <span className="sd-brand__sub">{sub}</span>
    </div>
  );
}

function SignIn({ enabled }: { enabled: boolean }) {
  return (
    <div className="sd-signin">
      <div className="sd-signin__inner">
        <div className="sd-signin__brand">
          <span className="sd-brand__mark sd-brand__mark--lg" aria-hidden="true">
            M
          </span>
          <span>MODA</span>
        </div>
        <form className="sd-card" data-sd-login="" noValidate>
          <h1 className="sd-card__title">Đăng nhập bàn làm việc</h1>
          <p className="sd-card__lead">Dành cho nhân viên chăm sóc khách hàng MODA.</p>
          {enabled ? (
            <>
              <label className="sd-field">
                <span className="sd-field__label">Tên đăng nhập</span>
                <input name="name" autoComplete="username" autoCapitalize="none" spellCheck={false} required autoFocus />
              </label>
              <label className="sd-field">
                <span className="sd-field__label">Mật khẩu</span>
                <span className="sd-field__wrap">
                  <input name="password" type="password" autoComplete="current-password" required />
                  <button type="button" className="sd-field__reveal" data-sd-reveal="" aria-label="Hiện mật khẩu" aria-pressed="false">
                    <Icon name="eye" />
                  </button>
                </span>
              </label>
              <p className="sd-error" data-sd-error="" role="alert" />
              <button type="submit" className="sd-btn sd-btn--primary sd-btn--block sd-btn--lg">
                Đăng nhập
              </button>
            </>
          ) : (
            <p className="sd-error">Chưa cấu hình tài khoản nhân viên (biến môi trường STAFF_USERS).</p>
          )}
        </form>
        <p className="sd-signin__foot">Phiên đăng nhập tự hết hạn sau 12 giờ. Mỗi thao tác đều được ghi lại theo tên nhân viên.</p>
      </div>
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
        <Brand sub="Bàn làm việc" />
        <div className="sd-head__right">
          <span className="sd-live" data-sd-live="" role="status">
            <span className="sd-live__dot" aria-hidden="true" />
            <span className="sd-live__text" data-sd-live-text="">
              Đang kết nối…
            </span>
          </span>
          <span className="sd-me">
            <span className="sd-avatar sd-avatar--me" aria-hidden="true">
              {staff.charAt(0).toUpperCase()}
            </span>
            <span className="sd-me__name">
              <strong>{staff}</strong>
              <small>Nhân viên CSKH</small>
            </span>
          </span>
          <button type="button" className="sd-btn sd-btn--ghost sd-btn--sm" data-sd-logout="" title="Đăng xuất">
            <Icon name="logout" />
            <span className="sd-hide-sm">Đăng xuất</span>
          </button>
        </div>
      </header>

      <main className="sd-main">
        <aside className="sd-side" aria-label="Danh sách cuộc trò chuyện">
          <div className="sd-side__top">
            <label className="sd-search">
              <Icon name="search" />
              <input type="search" data-sd-search="" placeholder="Tìm mã khách, nội dung, nhân viên…" aria-label="Tìm cuộc trò chuyện" autoComplete="off" />
            </label>
          </div>
          <div className="sd-side__scroll">
            {GROUPS.map((g) => (
              <section key={g.key} className="sd-group" data-sd-group={g.key}>
                <h2 className="sd-group__head">
                  <button type="button" className="sd-group__toggle" data-sd-toggle={g.key} aria-expanded="true">
                    <Icon name="chevron" className="sd-group__chevron" />
                    <span className="sd-group__title">{g.title}</span>
                    <span className="sd-count" data-sd-count="" />
                  </button>
                </h2>
                <div className="sd-group__body">
                  <ul className="sd-list" data-sd-list="" />
                  <p className="sd-empty" data-sd-empty="">
                    {g.empty}
                  </p>
                </div>
              </section>
            ))}
            <p className="sd-noresult" data-sd-noresult="" hidden>
              Không tìm thấy cuộc trò chuyện nào khớp.
            </p>
          </div>
        </aside>

        <section className="sd-thread" aria-label="Nội dung cuộc trò chuyện">
          <div className="sd-placeholder" data-sd-placeholder="">
            <span className="sd-placeholder__icon">
              <Icon name="chat" />
            </span>
            <h2 className="sd-placeholder__title">Chọn một cuộc trò chuyện</h2>
            <p className="sd-placeholder__text" data-sd-summary="">
              Đang tải danh sách…
            </p>
          </div>

          <div className="sd-view" data-sd-view="" hidden>
            <header className="sd-thread__head">
              <button type="button" className="sd-iconbtn sd-back" data-sd-close="" aria-label="Quay lại danh sách">
                <Icon name="back" />
              </button>
              <span className="sd-avatar sd-avatar--lg" data-sd-avatar="" aria-hidden="true" />
              <div className="sd-thread__id">
                <h2 className="sd-thread__title" data-sd-title="" />
                <p className="sd-thread__status">
                  <span className="sd-pill" data-sd-owner-pill="" />
                  <span className="sd-owner" data-sd-owner="" />
                </p>
              </div>
              <div className="sd-actions">
                <button type="button" className="sd-btn sd-btn--decoy" data-sd-decoy="" hidden>
                  <Icon name="target" />
                  <span className="sd-btn__label">Giao cho mồi nhử</span>
                </button>
                <button type="button" className="sd-btn sd-btn--primary" data-sd-take="" hidden>
                  <Icon name="take" />
                  <span className="sd-btn__label">Nhận chat</span>
                </button>
                <button type="button" className="sd-btn" data-sd-back="" hidden>
                  <Icon name="bot" />
                  <span className="sd-btn__label">Trả lại cho AI</span>
                </button>
                <button type="button" className="sd-btn sd-ctx-toggle" data-sd-ctx-toggle="" aria-expanded="false" hidden>
                  <Icon name="info" />
                  <span className="sd-btn__label">Thông tin</span>
                  <span className="sd-ctx-toggle__dot" data-sd-ctx-dot="" hidden />
                </button>
              </div>
            </header>

            <div className="sd-view__body">
              <div className="sd-convo">
                <p className="sd-banner" data-sd-banner="" hidden />
                <ol className="sd-log" data-sd-log="" aria-live="polite" aria-label="Tin nhắn" />
                <form className="sd-composer sd-composer--box" data-sd-form="">
                  <div className="sd-composer__field">
                    <label className="visually-hidden" htmlFor="SdInput">
                      Tin nhắn trả lời
                    </label>
                    <textarea id="SdInput" data-sd-input="" rows={1} maxLength={4000} placeholder="Nhận chat để trả lời khách" disabled />
                    <div className="sd-composer__bar">
                      <span className="sd-composer__help" data-sd-help="" />
                      <span className="sd-composer__count" data-sd-chars="" />
                      <button type="submit" className="sd-btn sd-btn--primary sd-btn--sm" data-sd-send="" disabled>
                        <span className="sd-btn__label">Gửi</span>
                        <Icon name="send" />
                      </button>
                    </div>
                  </div>
                </form>
              </div>

              <aside className="sd-context" data-sd-context="" aria-label="Thông tin cuộc trò chuyện">
                <header className="sd-context__head">
                  <h3>Thông tin</h3>
                  <button type="button" className="sd-iconbtn" data-sd-ctx-close="" aria-label="Đóng bảng thông tin">
                    <Icon name="close" />
                  </button>
                </header>

                <section className="sd-card2 sd-check" data-sd-check="" hidden aria-label="Kết quả kiểm tra tin nhắn">
                  <header className="sd-card2__head">
                    <Icon name="shield" />
                    <h3 className="sd-card2__title">Kiểm tra tin nhắn</h3>
                    <span className="sd-pill" data-sd-check-label="" />
                  </header>
                  <p className="sd-check__headline" data-sd-check-headline="" />
                  <blockquote className="sd-quote" data-sd-check-quote="" hidden />
                  <p className="sd-card2__meta" data-sd-check-meta="" />
                </section>

                <section className="sd-card2 sd-decoycard" data-sd-decoy-card="" hidden aria-label="Mồi nhử" />

                <section className="sd-card2 sd-brief" data-sd-brief="" hidden aria-label="Thẻ tóm tắt">
                  <header className="sd-card2__head">
                    <Icon name="sparkle" />
                    <h3 className="sd-card2__title">Tóm tắt cho nhân viên</h3>
                    <span className="sd-pill" data-sd-brief-mood="" />
                    <button type="button" className="sd-iconbtn sd-iconbtn--sm sd-brief__refresh" data-sd-brief-refresh="" title="Tóm tắt lại">
                      <Icon name="refresh" />
                      <span className="sd-btn__label">Tóm tắt lại</span>
                    </button>
                  </header>
                  <p className="sd-brief__need" data-sd-brief-need="" />
                  <ul className="sd-brief__facts" data-sd-brief-facts="" />
                  <p className="sd-brief__next" data-sd-brief-next="" />
                  <p className="sd-card2__meta" data-sd-brief-meta="" />
                </section>

                <section className="sd-card2 sd-evidence" data-sd-evidence="" hidden aria-label="Bằng chứng mồi nhử thu được">
                  <header className="sd-card2__head">
                    <Icon name="file" />
                    <h3 className="sd-card2__title">Bằng chứng thu được</h3>
                    <span className="sd-pill" data-sd-evidence-count="" />
                  </header>
                  <p className="sd-evidence__lead">
                    Một số tài khoản bị nhắc tới chưa phải bằng chứng phạm tội. Chỉ duyệt khi chắc chắn: tài khoản đã duyệt sẽ bị cảnh báo cho mọi người
                    kiểm tra.
                  </p>
                  <ul className="sd-evidence__list" data-sd-evidence-list="" />
                </section>
              </aside>
            </div>
          </div>
        </section>
      </main>

      <div className="sd-toasts" data-sd-toasts="" aria-live="polite" />
    </>
  );
}
