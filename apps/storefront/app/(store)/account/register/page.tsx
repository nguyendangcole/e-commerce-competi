import { redirect } from 'next/navigation';
import LiquidForm from '@/components/LiquidForm';
import { sessionCustomerId } from '@/lib/auth';
import { formState } from '@/lib/request';
import { pageMetadata } from '@/lib/seo';

/** templates/customers[register].liquid — create account. */
export async function generateMetadata() {
  return pageMetadata('Create account');
}

export default async function RegisterPage() {
  if (await sessionCustomerId()) redirect('/account');
  const form = await formState('create_customer');

  return (
    <section className="page-container section-pad account-narrow">
      <h1 className="section-title">Create account</h1>
      <LiquidForm type="create_customer" id="create_customer">
        {form.errors.length ? <div className="form-errors">Please check the fields below and try again.</div> : null}
        <div className="field">
          <label htmlFor="RegFirstName">First name</label>
          <input className="input" type="text" name="customer[first_name]" id="RegFirstName" autoComplete="given-name" />
        </div>
        <div className="field">
          <label htmlFor="RegLastName">Last name</label>
          <input className="input" type="text" name="customer[last_name]" id="RegLastName" autoComplete="family-name" />
        </div>
        <div className="field">
          <label htmlFor="RegEmail">Email</label>
          <input className="input" type="email" name="customer[email]" id="RegEmail" autoComplete="email" required />
        </div>
        <div className="field">
          <label htmlFor="RegPassword">Password</label>
          <input className="input" type="password" name="customer[password]" id="RegPassword" autoComplete="new-password" required />
        </div>
        <button type="submit" className="btn btn--primary btn--full">Create account</button>
        <div className="account-links">
          <a className="account-link" href="/account/login">Already have an account? Sign in</a>
        </div>
      </LiquidForm>
    </section>
  );
}
