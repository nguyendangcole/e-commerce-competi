import { redirect } from 'next/navigation';
import LiquidForm from '@/components/LiquidForm';
import { sessionCustomerId } from '@/lib/auth';
import { formState } from '@/lib/request';
import { pageMetadata } from '@/lib/seo';

/**
 * templates/customers[login].liquid — sign in + recover password, one page
 * (HANDOVER 3.9d). The recover handler redirects back to #recover, which the
 * inline script below turns into the recover view.
 */
export async function generateMetadata() {
  return pageMetadata('Đăng nhập');
}

const SCRIPT = `
  (function () {
    'use strict';
    var loginView = document.querySelector('[data-login-view]');
    var recoverView = document.querySelector('[data-recover-view]');
    if (!loginView || !recoverView) return;
    function toggle(showRecover) {
      loginView.hidden = showRecover;
      recoverView.hidden = !showRecover;
    }
    document.querySelectorAll('[data-show-recover]').forEach(function (btn) {
      btn.addEventListener('click', function () { toggle(true); });
    });
    document.querySelectorAll('[data-show-login]').forEach(function (btn) {
      btn.addEventListener('click', function () { toggle(false); });
    });
    if (window.location.hash === '#recover') toggle(true);
  })();
`;

export default async function LoginPage() {
  if (await sessionCustomerId()) redirect('/account');
  const [login, recover] = await Promise.all([formState('customer_login'), formState('recover_customer_password')]);

  return (
    <>
      <section className="page-container section-pad account-narrow">
        <div data-login-view="">
          <h1 className="section-title">Đăng nhập</h1>
          <LiquidForm type="customer_login" id="customer_login">
            {login.errors.length ? <div className="form-errors">Email hoặc mật khẩu chưa đúng. Bạn thử lại nhé.</div> : null}
            <div className="field">
              <label htmlFor="LoginEmail">Email</label>
              <input className="input" type="email" name="customer[email]" id="LoginEmail" autoComplete="email" required />
            </div>
            <div className="field">
              <label htmlFor="LoginPassword">Mật khẩu</label>
              <input className="input" type="password" name="customer[password]" id="LoginPassword" autoComplete="current-password" required />
            </div>
            <button type="submit" className="btn btn--primary btn--full">Đăng nhập</button>
            <div className="account-links">
              <button type="button" className="account-link" data-show-recover="">Quên mật khẩu?</button>
              <a className="account-link" href="/account/register">Tạo tài khoản</a>
            </div>
          </LiquidForm>
        </div>

        <div data-recover-view="" hidden>
          <h1 className="section-title">Đặt lại mật khẩu</h1>
          <p className="account-note">Chúng tôi sẽ gửi link đặt lại mật khẩu qua email cho bạn.</p>
          <LiquidForm type="recover_customer_password" id="recover_customer_password">
            {recover.posted_successfully ? <div className="form-success">Bạn kiểm tra hộp thư để nhận link đặt lại mật khẩu nhé.</div> : null}
            {recover.errors.length ? <div className="form-errors">Vui lòng nhập email hợp lệ.</div> : null}
            <div className="field">
              <label htmlFor="RecoverEmail">Email</label>
              <input className="input" type="email" name="email" id="RecoverEmail" autoComplete="email" required />
            </div>
            <button type="submit" className="btn btn--primary btn--full">Gửi link đặt lại</button>
            <div className="account-links">
              <button type="button" className="account-link" data-show-login="">Quay lại đăng nhập</button>
            </div>
          </LiquidForm>
        </div>
      </section>

      <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
    </>
  );
}
