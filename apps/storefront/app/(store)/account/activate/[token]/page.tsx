import LiquidForm from '@/components/LiquidForm';
import { customerForToken, passwordFormErrors } from '@/lib/handlers/account';
import { pageMetadata } from '@/lib/seo';

/**
 * templates/customers[activate_account].liquid. Activation uses the same
 * token as a password reset (issued for a customer with no password yet);
 * "Decline invitation" posts `decline`, which voids the token.
 */
export async function generateMetadata() {
  return pageMetadata('Activate account');
}

export default async function ActivateAccountPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const rec = await customerForToken(token);
  const errors = await passwordFormErrors('activate_customer_password', !!rec);

  return (
    <section className="page-container section-pad account-narrow">
      <h1 className="section-title">Activate account</h1>
      <p className="account-note">Create a password to activate your account.</p>

      <LiquidForm type="activate_customer_password" id="activate_customer_password">
        <input type="hidden" name="token" value={token} />
        {errors.length ? (
          <div className="form-errors">
            Please check the fields below.
            <ul>
              {errors.map(([field, message]) => (
                <li key={field}>{`${field}: ${message}`}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="field">
          <label htmlFor="ActivatePassword">Password</label>
          <input className="input" type="password" name="customer[password]" id="ActivatePassword" autoComplete="new-password" required />
        </div>
        <div className="field">
          <label htmlFor="ActivatePasswordConfirm">Confirm password</label>
          <input className="input" type="password" name="customer[password_confirmation]" id="ActivatePasswordConfirm" autoComplete="new-password" required />
        </div>

        <button type="submit" className="btn btn--primary btn--full">Activate account</button>
        <div className="account-links">
          <button type="submit" name="decline" className="account-link">Decline invitation</button>
        </div>
      </LiquidForm>
    </section>
  );
}
