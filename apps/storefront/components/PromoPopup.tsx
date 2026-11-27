import { getSettings, getShop } from '@/lib/data/queries';
import { formState } from '@/lib/request';
import { imageSrcset, imgUrl, isBlank } from '@/lib/liquid';
import LiquidForm from './LiquidForm';
import { dflt, liquidTemplate } from './chrome/liquid';

/**
 * snippets/promo-popup.liquid — newsletter / sale popup, off unless enabled.
 * theme.js opens it after data-delay seconds and remembers a dismissal for
 * data-days. On pages that own a form of their own the signup form gives way
 * to the plain CTA (one form per page — see Footer).
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export default async function PromoPopup(_props: {}) {
  const settings = await getSettings();
  if (!settings.popup_enable) return null;
  const [shop, template] = await Promise.all([getShop(), liquidTemplate()]);

  let popupForm = !!settings.popup_newsletter;
  if (template.includes('contact')) popupForm = false;
  if (template.includes('customers')) popupForm = false;
  if (template.includes('product') && settings.pdp_bis_enable !== false) popupForm = false;
  const form = popupForm ? await formState('customer') : null;

  return (
    <div className="promo-popup" data-promo-popup="" data-delay={dflt(settings.popup_delay, 5)} data-days={dflt(settings.popup_dismiss_days, 7)} hidden>
      <div className="promo-popup__overlay" data-promo-close=""></div>
      <div className="promo-popup__panel" role="dialog" aria-modal="true" aria-labelledby="PromoPopupTitle">
        <button type="button" className="promo-popup__close" data-promo-close="" aria-label="Close">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
            <path d="M6 18 18 6M6 6l12 12" />
          </svg>
        </button>
        {!isBlank(settings.popup_image) ? (
          <div className="promo-popup__media">
            <img
              src={imgUrl(settings.popup_image, 'large')}
              srcSet={imageSrcset(settings.popup_image, 1, 1)}
              sizes="(min-width: 768px) 300px, 100vw"
              width={480}
              height={480}
              alt={dflt(settings.popup_heading, shop.name)}
              loading="lazy"
              decoding="async"
            />
          </div>
        ) : null}
        <div className="promo-popup__body">
          <h2 className="promo-popup__title" id="PromoPopupTitle">
            {dflt(settings.popup_heading, '10% off your first order')}
          </h2>
          {!isBlank(settings.popup_text) ? <p className="promo-popup__text">{settings.popup_text}</p> : null}
          {form ? (
            <LiquidForm type="customer">
              {form.posted_successfully ? (
                <p className="form-success">Thanks for subscribing!</p>
              ) : (
                <>
                  {form.errors.length > 0 ? <p className="form-errors">Please enter a valid email address.</p> : null}
                  <input type="hidden" name="contact[tags]" value="newsletter" />
                  <div className="promo-popup__form">
                    <input className="input" type="email" name="contact[email]" placeholder="Your email" required aria-label="Email address" autoComplete="email" />
                    <button type="submit" className="btn btn--primary">
                      {dflt(settings.popup_button_label, 'Subscribe')}
                    </button>
                  </div>
                </>
              )}
            </LiquidForm>
          ) : !isBlank(settings.popup_button_label) ? (
            <a className="btn btn--primary promo-popup__cta" href={dflt(settings.popup_button_link, '/collections/all')}>
              {settings.popup_button_label}
            </a>
          ) : null}
          <button type="button" className="promo-popup__dismiss" data-promo-close="">
            Maybe later
          </button>
        </div>
      </div>
    </div>
  );
}
