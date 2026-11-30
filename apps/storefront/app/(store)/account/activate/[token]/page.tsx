import LiquidForm from '@/components/LiquidForm';
import { customerForToken, passwordFormErrors } from '@/lib/handlers/account';
import { pageMetadata } from '@/lib/seo';

/**
 * templates/customers[activate_account].liquid. Activation uses the same
 * token as a password reset (issued for a customer with no password yet);
 * "Decline invitation" posts `decline`, which voids the token.
 */
export async function generateMetadata() {
  return pageMetadata('Kích hoạt tài khoản');
}

export default async function ActivateAccountPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const rec = await customerForToken(token);
  const errors = await passwordFormErrors('activate_customer_password', !!rec);

  return (
    <section className="page-container section-pad account-narrow">
      <h1 className="section-title">Kích hoạt tài khoản</h1>
      <p className="account-note">Tạo mật khẩu để kích hoạt tài khoản của bạn.</p>

      <LiquidForm type="activate_customer_password" id="activate_customer_password">
        <input type="hidden" name="token" value={token} />
        {errors.length ? (
          <div className="form-errors">
            Vui lòng kiểm tra lại thông tin bên dưới.
            <ul>
              {errors.map(([field, message]) => (
                <li key={field}>{message}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="field">
          <label htmlFor="ActivatePassword">Mật khẩu</label>
          <input className="input" type="password" name="customer[password]" id="ActivatePassword" autoComplete="new-password" required />
        </div>
        <div className="field">
          <label htmlFor="ActivatePasswordConfirm">Nhập lại mật khẩu</label>
          <input className="input" type="password" name="customer[password_confirmation]" id="ActivatePasswordConfirm" autoComplete="new-password" required />
        </div>

        <button type="submit" className="btn btn--primary btn--full">Kích hoạt tài khoản</button>
        <div className="account-links">
          <button type="submit" name="decline" className="account-link">Từ chối lời mời</button>
        </div>
      </LiquidForm>
    </section>
  );
}
