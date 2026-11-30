import { getSettings, getShop } from '@/lib/data/queries';
import { formState } from '@/lib/request';
import { imageSrcset, imgUrl, isBlank } from '@/lib/liquid';
import LiquidForm from '../LiquidForm';

/**
 * snippets/newsletter-band.liquid — full-width signup band (nlb_* settings).
 * Only one signup form may render per page, so a newsletter popup the
 * merchant switched on wins and the band hides.
 */
export default async function NewsletterBand() {
  const [settings, shop, form] = await Promise.all([getSettings(), getShop(), formState('customer')]);
  if (settings.nlb_enable === false) return null;
  if (settings.popup_enable && settings.popup_newsletter) return null;
  const bg: string | null = settings.nlb_background || null;

  return (
    <section className={`nlb${bg ? ' nlb--has-bg' : ''}`}>
      {bg ? (
        <img className="nlb__bg" src={imgUrl(bg, '1024x1024')} srcSet={imageSrcset(bg, 1, 1)} sizes="100vw" width={1024} height={1024} alt={settings.nlb_title || shop.name} aria-hidden="true" loading="lazy" fetchPriority="low" decoding="async" />
      ) : null}
      <div className="nlb__inner page-container" data-reveal="">
        {!isBlank(settings.nlb_eyebrow) ? <p className="section-eyebrow">{settings.nlb_eyebrow}</p> : null}
        <h2 className="nlb__title">{settings.nlb_title || 'Đăng ký nhận bản tin'}</h2>
        <p className="nlb__text">{settings.nlb_text || 'Là người đầu tiên biết về bộ sưu tập mới và ưu đãi dành riêng cho người đăng ký.'}</p>
        <LiquidForm type="customer">
          {form.posted_successfully ? (
            <p className="form-success nlb__result">Cảm ơn bạn đã đăng ký!</p>
          ) : (
            <>
              {form.errors.length > 0 ? <p className="form-errors nlb__result">Vui lòng nhập email hợp lệ.</p> : null}
              <input type="hidden" name="contact[tags]" value="newsletter" />
              <div className="nlb__form">
                <input className="input nlb__input" type="email" name="contact[email]" placeholder="Email của bạn" required aria-label="Địa chỉ email" autoComplete="email" />
                <button type="submit" className="btn btn--primary nlb__submit">
                  {settings.nlb_button || 'Đăng ký'}
                </button>
              </div>
            </>
          )}
        </LiquidForm>
        {!isBlank(settings.nlb_note) ? <p className="nlb__note">{settings.nlb_note}</p> : null}
      </div>
    </section>
  );
}
