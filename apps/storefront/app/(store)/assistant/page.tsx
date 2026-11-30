import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { getSettings, getShop } from '@/lib/data/queries';
import { isBlank } from '@/lib/liquid';
import { pageMetadata } from '@/lib/seo';
import ContactBubble from '@/components/ContactBubble';
import { dflt, telDigits } from '@/components/chrome/liquid';

export async function generateMetadata(): Promise<Metadata> {
  const shop = await getShop();
  return pageMetadata(`Trợ lý AI ${shop.name}`, {
    description: 'Hỏi về mẫu, size và đơn hàng, tìm màu hợp da, tra cứu đơn, đổi trả và kiểm tra tin nhắn lạ tự xưng là shop.',
  });
}

/**
 * /assistant — the assistant's full-page workspace (docs/ASSISTANT-WORKSPACE.md § 3):
 * tools and help on the left, the conversation in the middle (the same chat as
 * the bubble, `embedded`), the style profile and human channels on the right.
 * The buttons here carry data-assistant-tool / -ask and are run by
 * public/assistant.js and public/assistant-tools.js; ?tool=<name> starts a tool.
 */

const icon = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;

const ICONS: Record<string, ReactNode> = {
  colour: (
    <svg {...icon}>
      <path d="M12 3a9 9 0 1 0 0 18c1 0 1.6-.8 1.6-1.6 0-.5-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.7-1.6 1.6-1.6H16a5 5 0 0 0 5-5C21 6.6 17 3 12 3Z" />
      <circle cx="7.5" cy="11" r="1.2" />
      <circle cx="10.5" cy="7" r="1.2" />
      <circle cx="15" cy="7.5" r="1.2" />
    </svg>
  ),
  size: (
    <svg {...icon}>
      <rect x="2.5" y="8.5" width="19" height="7" rx="1.5" />
      <path d="M6.5 8.5v3M10.25 8.5v2M14 8.5v3M17.75 8.5v2" />
    </svg>
  ),
  order: (
    <svg {...icon}>
      <path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5Z" />
      <path d="m3.5 7.5 8.5 4.5 8.5-4.5M12 12v9" />
    </svg>
  ),
  request: (
    <svg {...icon}>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </svg>
  ),
  shipping: (
    <svg {...icon}>
      <path d="M2.5 6.5h11v9h-11ZM13.5 9.5h4l3 3v3h-7" />
      <circle cx="6.5" cy="17.5" r="1.8" />
      <circle cx="17" cy="17.5" r="1.8" />
    </svg>
  ),
  verify: (
    <svg {...icon}>
      <path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6Z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  ),
  contact: (
    <svg {...icon}>
      <path d="M21 11.5a8.38 8.38 0 0 1-8.5 8.5 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 8.5-8.5 8.38 8.38 0 0 1 8.5 8.5Z" />
    </svg>
  ),
};

type Entry = { key: string; title: string; text: string; attrs: Record<string, string> };

const STYLE_TOOLS: Entry[] = [
  { key: 'colour', title: 'Tìm màu hợp da', text: 'Màu tôn làn da của bạn', attrs: { 'data-assistant-tool': 'colour' } },
  { key: 'size', title: 'Tính size', text: 'Theo bảng size của shop', attrs: { 'data-assistant-tool': 'size' } },
];

/** Listed first: the message check and the hand-over to a person lead the page. */
const HELP: Entry[] = [
  { key: 'verify', title: 'Kiểm tra tin nhắn lạ', text: 'Có thật từ shop gửi không?', attrs: { 'data-assistant-tool': 'verify' } },
  // Live hand-over: the message asks for a person, so a staff member joins this chat (lib/conversations/handoff.ts).
  { key: 'contact', title: 'Gặp nhân viên', text: 'Nhân viên vào chat ngay', attrs: { 'data-assistant-ask': 'Cho mình gặp nhân viên' } },
  { key: 'order', title: 'Tra cứu đơn hàng', text: 'Tình trạng và giao hàng', attrs: { 'data-assistant-tool': 'order' } },
  { key: 'request', title: 'Đổi trả', text: 'Gửi yêu cầu đổi hoặc trả', attrs: { 'data-assistant-tool': 'request' } },
  { key: 'shipping', title: 'Giao hàng', text: 'Thời gian và phí ship', attrs: { 'data-assistant-ask': 'Giao hàng mất mấy ngày, phí ship bao nhiêu?' } },
];

function ToolList({ entries }: { entries: Entry[] }) {
  return (
    <ul className="assistant-page__tools">
      {entries.map((e) => (
        <li key={e.key}>
          <button type="button" className="assistant-page__tool" {...e.attrs}>
            <span className="assistant-page__tool-icon">{ICONS[e.key]}</span>
            <span className="assistant-page__tool-text">
              <strong>{e.title}</strong>
              <small>{e.text}</small>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export default async function AssistantPage() {
  const [settings, shop] = await Promise.all([getSettings(), getShop()]);
  const hotline = dflt(settings.cb_hotline, settings.footer_hotline) as string | null | undefined;
  const zalo = settings.cb_zalo as string | null | undefined;
  const messenger = settings.cb_messenger as string | null | undefined;
  const zaloHref = zalo && zalo.includes('zalo.me') ? zalo : `https://zalo.me/${telDigits(zalo ?? '')}`;

  return (
    <div className="assistant-page page-container">
      <h1 className="visually-hidden">Trợ lý AI {shop.name}</h1>

      <aside className="assistant-page__side" aria-label="Hỗ trợ và công cụ">
        <section className="assistant-page__group">
          <h2 className="assistant-page__heading">Hỗ trợ</h2>
          <ToolList entries={HELP} />
        </section>
        <section className="assistant-page__group">
          <h2 className="assistant-page__heading">Công cụ phối đồ</h2>
          <ToolList entries={STYLE_TOOLS} />
        </section>
      </aside>

      <div className="assistant-page__chat">
        <ContactBubble embedded />
      </div>

      <aside className="assistant-page__aside" aria-label="Liên hệ shop và hồ sơ phong cách">
        <section className="assistant-page__group">
          <h2 className="assistant-page__heading">Liên hệ shop</h2>
          <p className="assistant-page__note">Cần người thật? Nhắn "gặp nhân viên" trong khung chat, hoặc liên hệ:</p>
          <div className="assistant-page__channels">
            {!isBlank(zalo) ? (
              <a className="assistant-link" href={zaloHref} target="_blank" rel="noopener nofollow">
                Zalo
              </a>
            ) : null}
            {!isBlank(messenger) ? (
              <a className="assistant-link" href={messenger as string} target="_blank" rel="noopener nofollow">
                Messenger
              </a>
            ) : null}
            {!isBlank(hotline) ? (
              <a className="assistant-link" href={`tel:${telDigits(hotline as string)}`}>
                Gọi {hotline}
              </a>
            ) : null}
            <a className="assistant-link" href="/pages/contact">
              Trang liên hệ
            </a>
          </div>
        </section>
        <section className="assistant-page__group">
          <h2 className="assistant-page__heading">Hồ sơ phong cách</h2>
          {/* Filled in by public/assistant-tools.js from localStorage. */}
          <div className="assistant-page__profile" data-assistant-profile-card="">
            <p className="assistant-page__note">Chưa có gì. Kết quả "Tìm màu hợp da" và "Tính size" sẽ được lưu ở đây.</p>
          </div>
        </section>
        <p className="assistant-page__privacy">
          Tìm màu hợp da chạy ngay trên máy bạn: ảnh và hình từ camera không bị tải lên hay lưu lại. Hồ sơ chỉ nằm trong trình duyệt này và bạn xóa được bất cứ lúc nào.
        </p>
      </aside>
    </div>
  );
}
