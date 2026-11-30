import type { Page } from '@/lib/types';
import { getSettings } from '@/lib/data/queries';
import { isBlank } from '@/lib/liquid';
import { formState } from '@/lib/request';
import LiquidForm from '@/components/LiquidForm';

/**
 * templates/page.contact.liquid — contact form plus the store details from
 * the footer settings. This page owns the one form (HANDOVER 3.9d).
 */
export default async function PageContact({ page }: { page: Page }) {
  const [settings, form] = await Promise.all([getSettings(), formState('contact')]);
  const hotline = String(settings.footer_hotline ?? '');
  const svg = { width: '18', height: '18', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: '1.5', strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' } as const;

  return (
    <section className="page-container section-pad">
      <h1 className="section-title" style={{ marginBottom: '0.75rem' }}>{page.title}</h1>
      {!isBlank(settings.contact_intro) ? <p className="contact__intro">{settings.contact_intro}</p> : null}

      <div className="contact">
        <div className="contact__form-col">
          <LiquidForm type="contact" id="contact_form">
            {form.posted_successfully ? (
              <p className="form-success">Cảm ơn bạn đã liên hệ. Chúng tôi sẽ phản hồi bạn sớm nhất có thể.</p>
            ) : (
              <>
                {form.errors.length ? <p className="form-errors">Vui lòng kiểm tra lại thông tin và thử lại.</p> : null}
                <div className="contact__row">
                  <label className="contact__field">
                    <span className="contact__label">Họ và tên</span>
                    <input className="input" type="text" name="contact[name]" required autoComplete="name" />
                  </label>
                  <label className="contact__field">
                    <span className="contact__label">Số điện thoại</span>
                    <input className="input" type="tel" name="contact[phone]" autoComplete="tel" />
                  </label>
                </div>
                <label className="contact__field">
                  <span className="contact__label">Email</span>
                  <input className="input" type="email" name="contact[email]" required autoComplete="email" />
                </label>
                <label className="contact__field">
                  <span className="contact__label">Nội dung</span>
                  <textarea className="input contact__textarea" name="contact[body]" rows={6} required></textarea>
                </label>
                <button type="submit" className="btn btn--primary">Gửi tin nhắn</button>
              </>
            )}
          </LiquidForm>
        </div>

        <aside className="contact__info">
          {!isBlank(page.content) ? <div className="rte" dangerouslySetInnerHTML={{ __html: page.content }} /> : null}
          <ul className="contact__list">
            {!isBlank(settings.footer_address) ? (
              <li>
                <svg {...svg}><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z" /><circle cx="12" cy="10" r="3" /></svg>
                <span>{settings.footer_address}</span>
              </li>
            ) : null}
            {!isBlank(hotline) ? (
              <li>
                <svg {...svg}><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z" /></svg>
                <a href={`tel:${hotline.replace(/ /g, '').replace(/\./g, '')}`}>{hotline}</a>
              </li>
            ) : null}
            {!isBlank(settings.footer_email) ? (
              <li>
                <svg {...svg}><rect x="2.5" y="4.5" width="19" height="15" rx="2" /><path d="m3 6 9 6 9-6" /></svg>
                <a href={`mailto:${settings.footer_email}`}>{settings.footer_email}</a>
              </li>
            ) : null}
          </ul>
        </aside>
      </div>

      {!isBlank(settings.contact_map_src) ? (
        <div className="contact__map">
          <iframe src={settings.contact_map_src} title="Bản đồ cửa hàng" loading="lazy" referrerPolicy="no-referrer-when-downgrade" allowFullScreen></iframe>
        </div>
      ) : null}
    </section>
  );
}
