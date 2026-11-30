import { getSettings, getShop } from '@/lib/data/queries';
import { isBlank } from '@/lib/liquid';
import { dflt, telDigits } from './chrome/liquid';

/**
 * The floating chat bubble, bottom-left: the MODA shopping assistant.
 *
 * Started life as snippets/contact-bubble.liquid (a Zalo / Messenger / hotline
 * menu); the bubble now opens a chat that talks to POST /api/assistant
 * (lib/assistant.ts). The human channels stay in the panel footer.
 *
 * This component renders the markup only; public/assistant.js runs it (React
 * never hydrates the body — see components/StaticBody), and
 * public/assistant-tools.js adds the tool cards. The layout modes (panel,
 * expanded, docked, phone sheet) and keyboard model are
 * specified in docs/ASSISTANT-UX.md; the /assistant page (`embedded`), tools
 * and style profile in docs/ASSISTANT-WORKSPACE.md.
 */

const SUGGESTIONS = ['Đồ đi làm cho nữ', 'Đầm đi tiệc', 'Giày dưới 1,5 triệu', 'Phí ship và đổi trả'];
/** Shown before SUGGESTIONS: the message check comes first. */
const TOOL_CHIPS: [string, string][] = [
  ['verify', 'Kiểm tra tin nhắn lạ'],
  ['order', 'Tra cứu đơn hàng'],
  ['size', 'Tính size'],
  ['colour', 'Tìm màu hợp da'],
];

const Sparkle = ({ size }: { size: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true">
    <path d="M12 2.5 14.2 9 21 11.5l-6.8 2.5L12 20.5 9.8 14 3 11.5 9.8 9 12 2.5Z" />
  </svg>
);

const icon = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;

/** The in-store kiosk's chat copy, in the kiosk's language (lib/kiosk-i18n.ts). */
export interface KioskChatCopy {
  lang: string;
  title: string;
  status: string;
  welcome: string;
  placeholder: string;
  disclaimer: string;
}

/**
 * `embedded`: the /assistant page — the same chat, always open, in the page instead of over it.
 * `kiosk`: the same, on the in-store kiosk (/kiosk): its own copy and prompts (public/kiosk.js),
 * no channel links (docs/architecture/rfid_self_scan_kiosk.md § 7.3).
 */
export default async function ContactBubble({ embedded = false, kiosk = null }: { embedded?: boolean; kiosk?: KioskChatCopy | null }) {
  const [settings, shop] = await Promise.all([getSettings(), getShop()]);
  if (kiosk) embedded = true;
  if (settings.cb_enable === false && !embedded) return null;

  const hotline = dflt(settings.cb_hotline, settings.footer_hotline) as string | null | undefined;
  const zalo = settings.cb_zalo as string | null | undefined;
  const messenger = settings.cb_messenger as string | null | undefined;
  const zaloHref = zalo && zalo.includes('zalo.me') ? zalo : `https://zalo.me/${telDigits(zalo ?? '')}`;
  const hasChannels = !kiosk && (!isBlank(zalo) || !isBlank(messenger) || !isBlank(hotline));
  const name = kiosk ? kiosk.title : `Trợ lý AI ${shop.name}`;

  return (
    <>
      <div
        className={kiosk ? 'assistant assistant--page assistant--kiosk is-open is-seen' : embedded ? 'assistant assistant--page is-open is-seen' : 'contact-fab assistant'}
        data-assistant=""
        data-assistant-name={name}
        data-mode={embedded ? 'page' : 'panel'}
        data-embedded={embedded ? '' : undefined}
        data-kiosk={kiosk ? '' : undefined}
      >
        <section
          className="assistant__panel"
          id="AssistantPanel"
          data-assistant-panel=""
          role={embedded ? 'region' : 'dialog'}
          aria-modal={embedded ? undefined : 'false'}
          aria-labelledby="AssistantTitle"
          aria-hidden={embedded ? undefined : 'true'}
          lang={kiosk ? kiosk.lang : 'vi'}
        >
          <header className="assistant__head">
            <span className="assistant__avatar">
              <Sparkle size={18} />
            </span>
            <div className="assistant__heading">
              <h2 className="assistant__title" id="AssistantTitle">
                {name}
              </h2>
              <p className="assistant__status" data-assistant-status="" role="status">
                <span className="assistant__status-dot" aria-hidden="true" />
                <span data-assistant-status-text="">{kiosk ? kiosk.status : 'Đang trực tuyến · trả lời ngay'}</span>
              </p>
            </div>
            <div className="assistant__tools">
              {kiosk ? null : (
                <button type="button" className="assistant__icon-btn assistant__human-btn" data-assistant-human="" aria-label="Gặp nhân viên" title="Gặp nhân viên">
                  <svg {...icon}>
                    <circle cx="12" cy="8" r="3.5" />
                    <path d="M5 20c.9-3.6 3.6-5.5 7-5.5s6.1 1.9 7 5.5" />
                  </svg>
                </button>
              )}
              <button type="button" className="assistant__icon-btn" data-assistant-reset="" aria-label="Bắt đầu cuộc trò chuyện mới" title="Trò chuyện mới">
                <svg {...icon}>
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                </svg>
              </button>
              {embedded ? null : (
                <>
                  <a className="assistant__icon-btn" href="/assistant" data-assistant-fullpage="" aria-label="Mở trợ lý toàn trang" title="Mở toàn trang">
                    <svg {...icon}>
                      <path d="M14 4h6v6M20 4l-8 8" />
                      <path d="M19 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4" />
                    </svg>
                  </a>
                  <button type="button" className="assistant__icon-btn assistant__only-wide" data-assistant-expand="" aria-pressed="false" aria-label="Phóng to khung chat" title="Phóng to">
                    <svg {...icon} className="assistant__icon-expand">
                      <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
                    </svg>
                    <svg {...icon} className="assistant__icon-collapse">
                      <path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7" />
                    </svg>
                  </button>
                  <button type="button" className="assistant__icon-btn assistant__only-dock" data-assistant-dock="" aria-pressed="false" aria-label="Ghim khung chat sang bên" title="Ghim sang bên">
                    <svg {...icon}>
                      <rect x="3" y="4" width="18" height="16" rx="2" />
                      <path d="M15 4v16" />
                    </svg>
                  </button>
                  <button type="button" className="assistant__icon-btn" data-assistant-close="" aria-label="Đóng khung chat" title="Đóng">
                    <svg {...icon}>
                      <path d="M6 18 18 6M6 6l12 12" />
                    </svg>
                  </button>
                </>
              )}
            </div>
          </header>

          {/* The saved style profile in one line (public/assistant-tools.js); the page shows it in its own column. */}
          {embedded ? null : <p className="assistant__profile" data-assistant-profile-line="" hidden />}

          <div className="assistant__body" data-assistant-body="">
            <div className="assistant__log" data-assistant-log="" role="log" aria-label="Cuộc trò chuyện">
              <div className="assistant-msg assistant-msg--bot" data-welcome="">
                <span className="assistant-msg__avatar">
                  <Sparkle size={14} />
                </span>
                <div className="assistant-msg__content">
                  <div className="assistant-msg__bubble" data-assistant-welcome="">
                    {kiosk ? kiosk.welcome : <>Chào bạn, mình là trợ lý AI của {shop.name}. Nhận được tin nhắn lạ tự xưng là shop? Dán vào đây, mình đối chiếu với đơn hàng, kênh chính thức và chính sách của shop. Cần người thật thì nhắn "gặp nhân viên", nhân viên sẽ vào khung chat này. Mình cũng tư vấn chọn đồ, tính size, tra đơn và đổi trả.</>}
                  </div>
                </div>
              </div>
              <div className="assistant__chips" data-assistant-chips="">
                {kiosk ? null : TOOL_CHIPS.map(([tool, label]) => (
                  <button key={tool} type="button" className="assistant__chip assistant__chip--tool" data-assistant-tool={tool}>
                    {label}
                  </button>
                ))}
                {kiosk ? null : SUGGESTIONS.map((s) => (
                  <button key={s} type="button" className="assistant__chip" data-assistant-prompt={s}>
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <button type="button" className="assistant__jump" data-assistant-jump="" hidden>
              <svg {...icon} width={16} height={16}>
                <path d="M12 5v14M6 13l6 6 6-6" />
              </svg>
              <span data-assistant-jump-text="">Tin nhắn mới</span>
            </button>

            <div className="assistant__composer">
              <form className="assistant__form" data-assistant-form="" noValidate>
                <label className="visually-hidden" htmlFor="AssistantInput">
                  Tin nhắn
                </label>
                <textarea
                  id="AssistantInput"
                  className="assistant__input"
                  data-assistant-input=""
                  rows={1}
                  placeholder={kiosk ? kiosk.placeholder : 'Hỏi về mẫu, size hay đơn hàng…'}
                  autoComplete="off"
                  enterKeyHint="send"
                  aria-describedby="AssistantHint"
                />
                <button type="submit" className="assistant__send" data-assistant-send="" aria-label="Gửi tin nhắn" disabled>
                  <svg {...icon} strokeWidth={2} className="assistant__send-icon">
                    <path d="M5 12h14M13 6l6 6-6 6" />
                  </svg>
                  <span className="assistant__spinner" aria-hidden="true" />
                </button>
              </form>
              <p className="assistant__hint" id="AssistantHint" data-assistant-hint="" />
            </div>
          </div>

          <footer className="assistant__foot">
            {hasChannels ? (
              <div className="assistant__channels">
                <span>Muốn nói chuyện với người?</span>
                {!isBlank(zalo) ? (
                  <a className="assistant__channel" href={zaloHref} target="_blank" rel="noopener nofollow">
                    Zalo
                  </a>
                ) : null}
                {!isBlank(messenger) ? (
                  <a className="assistant__channel" href={messenger as string} target="_blank" rel="noopener nofollow">
                    Messenger
                  </a>
                ) : null}
                {!isBlank(hotline) ? (
                  <a className="assistant__channel" href={`tel:${telDigits(hotline as string)}`}>
                    Gọi {hotline}
                  </a>
                ) : null}
              </div>
            ) : null}
            <p className="assistant__disclaimer" data-assistant-disclaimer="">
              {kiosk ? kiosk.disclaimer : 'Trợ lý AI có thể nhầm. Giá và tồn kho chính xác nhất ở trang sản phẩm.'}
            </p>
            {/* What the chat is sent to (the Gemini free tier may use inputs to improve Google's products). One line: the full
                sentence on the /assistant page, a shorter one in the 420px bubble. Not on the kiosk, which has its own copy. */}
            {kiosk ? null : (
              <p className="assistant__privacy" data-assistant-privacy="">
                {embedded
                  ? 'Tin bạn gõ hoặc dán vào khung chat được gửi tới AI (Google Gemini) để xử lý. Đừng gửi OTP, mật khẩu hay số thẻ.'
                  : 'Tin chat được gửi tới Google Gemini. Đừng gửi OTP, mật khẩu, số thẻ.'}
              </p>
            )}
          </footer>

          {/* Finished replies are announced here once; the log itself is not a live region. */}
          <div className="visually-hidden" data-assistant-announce="" aria-live="polite" aria-atomic="true" />
        </section>

        {embedded ? null : (
          <button
            type="button"
            className="contact-fab__toggle"
            data-assistant-toggle=""
            aria-expanded="false"
            aria-controls="AssistantPanel"
            aria-label={`Trò chuyện với ${name}`}
            aria-keyshortcuts="Control+K Meta+K"
          >
            <svg className="contact-fab__icon-chat" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 11.5a8.38 8.38 0 0 1-8.5 8.5 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 8.5-8.5 8.38 8.38 0 0 1 8.5 8.5Z" />
            </svg>
            <svg className="contact-fab__icon-close" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="M6 18 18 6M6 6l12 12" />
            </svg>
            <span className="assistant__unread" data-assistant-unread="" hidden />
          </button>
        )}
      </div>
      <script src="/assistant.js" defer />
      <script src="/assistant-tools.js" defer />
    </>
  );
}
