import LiquidForm from '@/components/LiquidForm';
import { customerForToken, passwordFormErrors } from '@/lib/handlers/account';
import { pageMetadata } from '@/lib/seo';

/**
 * templates/customers[reset_password].liquid. The reset link is
 * /account/reset/<token>; Haravan's form carried the token as a hidden field.
 * An expired or unknown token shows as a form error.
 */
export async function generateMetadata() {
  return pageMetadata('Đặt lại mật khẩu');
}

export default async function ResetPasswordPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const rec = await customerForToken(token);
  const errors = await passwordFormErrors('reset_customer_password', !!rec);

  return (
    <section className="page-container section-pad account-narrow">
      <h1 className="section-title">Đặt lại mật khẩu</h1>
      <p className="account-note">{rec ? `Nhập mật khẩu mới cho ${rec.email}.` : 'Nhập mật khẩu mới cho tài khoản của bạn.'}</p>

      <LiquidForm type="reset_customer_password" id="reset_customer_password">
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
          <label htmlFor="ResetPassword">Mật khẩu mới</label>
          <input className="input" type="password" name="customer[password]" id="ResetPassword" autoComplete="new-password" required />
        </div>
        <div className="field">
          <label htmlFor="ResetPasswordConfirm">Nhập lại mật khẩu</label>
          <input className="input" type="password" name="customer[password_confirmation]" id="ResetPasswordConfirm" autoComplete="new-password" required />
        </div>

        <button type="submit" className="btn btn--primary btn--full">Đặt lại mật khẩu</button>
        <div className="account-links">
          <a className="account-link" href="/account/login">Quay lại đăng nhập</a>
        </div>
      </LiquidForm>
    </section>
  );
}
