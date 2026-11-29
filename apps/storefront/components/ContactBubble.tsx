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
 * expanded, docked, phone sheet), photo search and keyboard model are
 * specified in docs/ASSISTANT-UX.md; the /assistant page (`embedded`), tools
 * and style profile in docs/ASSISTANT-WORKSPACE.md.
 */

const SUGGESTIONS = ['Outfit for the office', 'A dress for a party', 'Sneakers under 1.5m', 'Shipping & returns'];
const TOOL_CHIPS: [string, string][] = [
  ['verify', 'Kiểm tra tin nhắn lạ'],
  ['size', 'Find my size'],
  ['colour', 'Find my colours'],
  ['order', 'Track my order'],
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
 * no photo search, no channel links (docs/architecture/rfid_self_scan_kiosk.md § 7.3).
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
  const name = kiosk ? kiosk.title : `${shop.name} Assistant`;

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
          lang={kiosk ? kiosk.lang : 'en'}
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
                <span data-assistant-status-text="">{kiosk ? kiosk.status : 'Online · replies instantly'}</span>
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
              <button type="button" className="assistant__icon-btn" data-assistant-reset="" aria-label="Start a new chat" title="New chat">
                <svg {...icon}>
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                </svg>
              </button>
              {embedded ? null : (
                <>
                  <a className="assistant__icon-btn" href="/assistant" data-assistant-fullpage="" aria-label="Open the assistant in a full page" title="Open full page">
                    <svg {...icon}>
                      <path d="M14 4h6v6M20 4l-8 8" />
                      <path d="M19 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4" />
                    </svg>
                  </a>
                  <button type="button" className="assistant__icon-btn assistant__only-wide" data-assistant-expand="" aria-pressed="false" aria-label="Expand chat" title="Expand">
                    <svg {...icon} className="assistant__icon-expand">
                      <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
                    </svg>
                    <svg {...icon} className="assistant__icon-collapse">
                      <path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7" />
                    </svg>
                  </button>
                  <button type="button" className="assistant__icon-btn assistant__only-dock" data-assistant-dock="" aria-pressed="false" aria-label="Dock chat to the side" title="Dock to the side">
                    <svg {...icon}>
                      <rect x="3" y="4" width="18" height="16" rx="2" />
                      <path d="M15 4v16" />
                    </svg>
                  </button>
                  <button type="button" className="assistant__icon-btn" data-assistant-close="" aria-label="Close chat" title="Close">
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
            <div className="assistant__log" data-assistant-log="" role="log" aria-label="Conversation">
              <div className="assistant-msg assistant-msg--bot" data-welcome="">
                <span className="assistant-msg__avatar">
                  <Sparkle size={14} />
                </span>
                <div className="assistant-msg__content">
                  <div className="assistant-msg__bubble" data-assistant-welcome="">
                    {kiosk ? kiosk.welcome : <>Hi! I’m your {shop.name} shopping assistant. Tell me what you’re looking for — an occasion, a colour or a budget — or send a photo of something you like, and I’ll find pieces for you. I can also work out your size, find the colours that suit you, track an order or start a return.</>}
                  </div>
                </div>
              </div>
              <div className="assistant__chips" data-assistant-chips="">
                {kiosk ? null : SUGGESTIONS.map((s) => (
                  <button key={s} type="button" className="assistant__chip" data-assistant-prompt={s}>
                    {s}
                  </button>
                ))}
                {kiosk ? null : TOOL_CHIPS.map(([tool, label]) => (
                  <button key={tool} type="button" className="assistant__chip assistant__chip--tool" data-assistant-tool={tool}>
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <button type="button" className="assistant__jump" data-assistant-jump="" hidden>
              <svg {...icon} width={16} height={16}>
                <path d="M12 5v14M6 13l6 6 6-6" />
              </svg>
              <span data-assistant-jump-text="">New messages</span>
            </button>

            <div className="assistant__composer">
              <div className="assistant__tray" data-assistant-tray="" hidden />
              <form className="assistant__form" data-assistant-form="" noValidate>
                <input type="file" className="visually-hidden" data-assistant-file="" accept="image/jpeg,image/png,image/webp" tabIndex={-1} aria-hidden="true" />
                <button type="button" className="assistant__attach" data-assistant-attach="" aria-label="Attach a photo" title="Attach a photo">
                  <svg {...icon}>
                    <path d="m21.4 11.6-8.5 8.5a5.5 5.5 0 0 1-7.8-7.8l8.5-8.5a3.7 3.7 0 0 1 5.2 5.2l-8.5 8.5a1.8 1.8 0 0 1-2.6-2.6l7.8-7.8" />
                  </svg>
                </button>
                <label className="visually-hidden" htmlFor="AssistantInput">
                  Message
                </label>
                <textarea
                  id="AssistantInput"
                  className="assistant__input"
                  data-assistant-input=""
                  rows={1}
                  placeholder={kiosk ? kiosk.placeholder : 'Ask about styles, sizes or orders…'}
                  autoComplete="off"
                  enterKeyHint="send"
                  aria-describedby="AssistantHint"
                />
                <button type="submit" className="assistant__send" data-assistant-send="" aria-label="Send message" disabled>
                  <svg {...icon} strokeWidth={2} className="assistant__send-icon">
                    <path d="M5 12h14M13 6l6 6-6 6" />
                  </svg>
                  <span className="assistant__spinner" aria-hidden="true" />
                </button>
              </form>
              <p className="assistant__hint" id="AssistantHint" data-assistant-hint="" />
            </div>

            <div className="assistant__drop" data-assistant-drop="" hidden>
              <div className="assistant__drop-inner">
                <svg {...icon} width={28} height={28}>
                  <path d="M12 16V4M7 9l5-5 5 5" />
                  <path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
                </svg>
                <p data-assistant-drop-text="" aria-live="polite">
                  Drop a photo to find similar styles
                </p>
              </div>
            </div>
          </div>

          <footer className="assistant__foot">
            {hasChannels ? (
              <div className="assistant__channels">
                <span>Prefer a person?</span>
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
                    Call {hotline}
                  </a>
                ) : null}
              </div>
            ) : null}
            <p className="assistant__disclaimer" data-assistant-disclaimer="">
              {kiosk ? kiosk.disclaimer : 'Automated assistant — answers can be imperfect; product pages have the final details.'}
            </p>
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
            aria-label={`Chat with the ${name}`}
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
