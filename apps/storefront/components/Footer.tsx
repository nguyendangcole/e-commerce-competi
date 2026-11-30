import type { Link } from '@/lib/types';
import { getLinklist, getSettings, getShop } from '@/lib/data/queries';
import { getCatalog } from '@/lib/data/catalog';
import { formState } from '@/lib/request';
import { imgUrl, isBlank } from '@/lib/liquid';
import LiquidForm from './LiquidForm';
import { dflt, liquidTemplate, telDigits } from './chrome/liquid';

const SCRIPT = `
  (function () {
    'use strict';
    document.querySelectorAll('[data-footer-toggle]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (window.matchMedia('(min-width: 1024px)').matches) return;
        var col = btn.closest('[data-footer-col]');
        var open = col.classList.toggle('is-open');
        btn.setAttribute('aria-expanded', String(open));
      });
    });
  })();
`;

const POLICY_WORDS = ['chinh-sach', 'dieu-khoan', 'doi-tra', 'bao-hanh', 'van-chuyen', 'policy', 'terms', 'privacy'];
const isPolicy = (s: string) => POLICY_WORDS.some((w) => s.includes(w));

function LinkColumn({ title, links }: { title: string; links: { title: string; url: string }[] }) {
  return (
    <div className="site-footer__col" data-footer-col="">
      <button type="button" className="site-footer__heading" data-footer-toggle="" aria-expanded="false">
        {title}{' '}
        <svg className="site-footer__chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m19.5 8.25-7.5 7.5-7.5-7.5" />
        </svg>
      </button>
      <div className="site-footer__content">
        <ul className="site-footer__links">
          {links.map((l, i) => (
            <li key={i}>
              <a href={l.url}>{l.title}</a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/**
 * snippets/footer.liquid — brand, policy and quick-link columns (accordions on
 * mobile), newsletter + social, payment row and copyright.
 *
 * With no menu assigned, the policy column lists the store's policy pages and
 * the quick column takes the 'footer' menu minus those; an empty column is
 * dropped. Only one signup form may render per page (Haravan's reCAPTCHA
 * breaks a second one — HANDOVER § 3), and the footer's is the one that
 * stands down.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export default async function Footer(_props: {}) {
  const [settings, shop, template, catalog] = await Promise.all([getSettings(), getShop(), liquidTemplate(), getCatalog()]);
  const [policyMenu, quickMenu, footerMenu] = await Promise.all([
    getLinklist(settings.footer_menu_policy),
    getLinklist(settings.footer_menu_quick),
    getLinklist('footer'),
  ]);

  const policyLinks: Pick<Link, 'title' | 'url'>[] = policyMenu?.links.length
    ? policyMenu.links
    : catalog.pages.filter((pg) => isPolicy(pg.handle)).map((pg) => ({ title: pg.title, url: `/pages/${pg.handle}` }));
  const quickLinks: Pick<Link, 'title' | 'url'>[] = quickMenu?.links.length ? quickMenu.links : (footerMenu?.links ?? []).filter((l) => !isPolicy(l.url));

  let footerNews = !!settings.footer_newsletter_enable;
  if (settings.popup_enable && settings.popup_newsletter) footerNews = false;
  if (template.includes('contact')) footerNews = false;
  if (template.includes('customers')) footerNews = false;
  // The article page owns the blog comment form; the product page its back-in-stock form.
  if (template.includes('article')) footerNews = false;
  if (template.includes('product') && settings.pdp_bis_enable !== false) footerNews = false;
  if (template.includes('index') && settings.nlb_enable !== false) footerNews = false;
  const form = footerNews ? await formState('customer') : null;

  const hasSocial = !isBlank(settings.social_facebook) || !isBlank(settings.social_instagram) || !isBlank(settings.social_tiktok);
  const copyrightOwner = dflt(settings.copyright_owner, shop.name);

  return (
    <>
      <footer className="site-footer">
        <div className="page-container">
          <div className="site-footer__grid">
            <div className="site-footer__col site-footer__col--static">
              <div className="site-footer__brand">
                {settings.logo ? (
                  <img src={imgUrl(settings.logo, 'grande')} alt={shop.name} style={{ maxWidth: `${dflt(settings.logo_max_width, '140')}px` }} loading="lazy" />
                ) : (
                  <span className="site-footer__wordmark">{shop.name}</span>
                )}
              </div>
              {!isBlank(settings.footer_about_text) ? <p className="site-footer__about">{settings.footer_about_text}</p> : null}
              <ul className="site-footer__contact">
                {!isBlank(settings.footer_address) ? (
                  <li>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M12 21s-7-5.3-7-11a7 7 0 1 1 14 0c0 5.7-7 11-7 11Z" />
                      <circle cx="12" cy="10" r="2.5" />
                    </svg>
                    <span>{settings.footer_address}</span>
                  </li>
                ) : null}
                {!isBlank(settings.footer_hotline) ? (
                  <li>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3 19.4 19.4 0 0 1-6-6 19.8 19.8 0 0 1-3-8.7A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.3 1.8.6 2.7a2 2 0 0 1-.4 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.5 2.7.6a2 2 0 0 1 1.9 2.2Z" />
                    </svg>
                    <a href={`tel:${telDigits(settings.footer_hotline)}`}>{settings.footer_hotline}</a>
                  </li>
                ) : null}
                {!isBlank(settings.footer_email) ? (
                  <li>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect x="2" y="4" width="20" height="16" rx="2" />
                      <path d="m22 7-10 6L2 7" />
                    </svg>
                    <a href={`mailto:${settings.footer_email}`}>{settings.footer_email}</a>
                  </li>
                ) : null}
              </ul>
            </div>

            {policyLinks.length > 0 ? <LinkColumn title={dflt(settings.footer_title_policy, 'Chính sách')} links={policyLinks} /> : null}
            {quickLinks.length > 0 ? <LinkColumn title={dflt(settings.footer_title_quick, 'Liên kết nhanh')} links={quickLinks} /> : null}

            <div className="site-footer__col site-footer__col--static">
              <p className="site-footer__heading site-footer__heading--plain">{dflt(settings.footer_title_newsletter, 'Kết nối với chúng tôi')}</p>
              {form ? (
                <>
                  {!isBlank(settings.footer_newsletter_text) ? <p className="site-footer__about">{settings.footer_newsletter_text}</p> : null}
                  <LiquidForm type="customer">
                    {form.posted_successfully ? (
                      <p className="form-success">Cảm ơn bạn đã đăng ký!</p>
                    ) : (
                      <>
                        {form.errors.length > 0 ? <p className="form-errors">Vui lòng nhập email hợp lệ.</p> : null}
                        <input type="hidden" name="contact[tags]" value="newsletter" />
                        <div className="site-footer__newsletter">
                          <input className="input" type="email" name="contact[email]" placeholder="Email của bạn" required aria-label="Địa chỉ email" autoComplete="email" />
                          <button type="submit" className="btn btn--primary">
                            Đăng ký
                          </button>
                        </div>
                      </>
                    )}
                  </LiquidForm>
                </>
              ) : null}

              {hasSocial ? (
                <div className="site-footer__social">
                  {!isBlank(settings.social_facebook) ? (
                    <a className="tap-target" href={settings.social_facebook} target="_blank" rel="noopener nofollow" aria-label="Facebook">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <path d="M22 12.06C22 6.5 17.52 2 12 2S2 6.5 2 12.06c0 5.02 3.66 9.18 8.44 9.94v-7.03H7.9v-2.9h2.54V9.85c0-2.5 1.5-3.89 3.78-3.89 1.09 0 2.23.2 2.23.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56v1.88h2.78l-.45 2.9h-2.33V22c4.78-.76 8.44-4.92 8.44-9.94Z" />
                      </svg>
                    </a>
                  ) : null}
                  {!isBlank(settings.social_instagram) ? (
                    <a className="tap-target" href={settings.social_instagram} target="_blank" rel="noopener nofollow" aria-label="Instagram">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                        <rect x="3" y="3" width="18" height="18" rx="5" />
                        <circle cx="12" cy="12" r="4" />
                        <circle cx="17.3" cy="6.7" r="1.2" fill="currentColor" stroke="none" />
                      </svg>
                    </a>
                  ) : null}
                  {!isBlank(settings.social_tiktok) ? (
                    <a className="tap-target" href={settings.social_tiktok} target="_blank" rel="noopener nofollow" aria-label="TikTok">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <path d="M16.6 5.82A4.28 4.28 0 0 1 15.54 3h-3.09v12.4a2.59 2.59 0 1 1-1.59-2.39V9.84a5.76 5.76 0 1 0 4.15 5.54V9.05a7.35 7.35 0 0 0 4.3 1.38V7.29a4.83 4.83 0 0 1-2.71-1.47Z" />
                      </svg>
                    </a>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        </div>

        {/* Generic line icons on purpose: the card schemes' marks are trademarks. */}
        {settings.footer_payment_enable !== false ? (
          <div className="site-footer__payments">
            <div className="page-container site-footer__payments-inner">
              <span className="site-footer__payments-label">Chấp nhận thanh toán</span>
              <ul className="pay-list">
                <li className="pay-item" title="Thẻ ATM nội địa">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="2.5" y="5.5" width="19" height="13" rx="2.5" />
                    <path d="M2.5 10h19" />
                    <rect x="5.5" y="13" width="4.5" height="2.8" rx="0.6" />
                  </svg>
                  <span className="visually-hidden">Thẻ ATM nội địa</span>
                </li>
                <li className="pay-item" title="Thẻ quốc tế">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="2.5" y="5.5" width="19" height="13" rx="2.5" />
                    <path d="M2.5 9.5h19" />
                    <path d="M15.6 15.4a3 3 0 0 0 0-4.2M18 17a6 6 0 0 0 0-7.4" />
                  </svg>
                  <span className="visually-hidden">Thẻ quốc tế</span>
                </li>
                <li className="pay-item" title="Ví điện tử">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3 8.2A2.2 2.2 0 0 1 5.2 6h11.3A2.2 2.2 0 0 1 18.7 8.2" />
                    <rect x="3" y="8.2" width="18" height="10.3" rx="2.2" />
                    <path d="M15.4 13.4h5.6" />
                  </svg>
                  <span className="visually-hidden">Ví điện tử</span>
                </li>
                <li className="pay-item" title="Chuyển khoản ngân hàng">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3.4 9.8 12 5.2l8.6 4.6" />
                    <path d="M6 11.4v6M10 11.4v6M14 11.4v6M18 11.4v6" />
                    <path d="M3.2 19.4h17.6" />
                  </svg>
                  <span className="visually-hidden">Chuyển khoản ngân hàng</span>
                </li>
                <li className="pay-item" title="Thanh toán khi nhận hàng (COD)">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="2.5" y="7" width="19" height="10" rx="2.2" />
                    <circle cx="12" cy="12" r="2.6" />
                    <path d="M6 12h.01M18 12h.01" />
                  </svg>
                  <span className="visually-hidden">Thanh toán khi nhận hàng</span>
                </li>
              </ul>
            </div>
          </div>
        ) : null}

        <div className="site-footer__bottom">
          <div className="page-container site-footer__bottom-inner">
            {/* The theme's Haravan credit is dropped: this store no longer runs on Haravan. */}
            <p className="site-footer__copyright">
              ©{' '}
              {!isBlank(settings.copyright_owner_link) ? (
                <>
                  <a href={settings.copyright_owner_link} target="_blank" rel="noopener nofollow">
                    {copyrightOwner}
                  </a>
                  .
                </>
              ) : (
                `${copyrightOwner}.`
              )}{' '}
              Bảo lưu mọi quyền.
            </p>
          </div>
        </div>
      </footer>
      <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
    </>
  );
}
