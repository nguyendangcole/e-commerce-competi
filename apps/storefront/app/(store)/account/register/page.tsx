import { redirect } from 'next/navigation';
import LiquidForm from '@/components/LiquidForm';
import { sessionCustomerId } from '@/lib/auth';
import { formState } from '@/lib/request';
import { pageMetadata } from '@/lib/seo';

/** templates/customers[register].liquid — create account. */
export async function generateMetadata() {
  return pageMetadata('Tạo tài khoản');
}

export default async function RegisterPage() {
  if (await sessionCustomerId()) redirect('/account');
  const form = await formState('create_customer');

  return (
    <section className="page-container section-pad account-narrow">
      <h1 className="section-title">Tạo tài khoản</h1>
      <LiquidForm type="create_customer" id="create_customer">
        {form.errors.length ? <div className="form-errors">Vui lòng kiểm tra lại thông tin bên dưới.</div> : null}
        <div className="field">
          <label htmlFor="RegLastName">Họ</label>
          <input className="input" type="text" name="customer[last_name]" id="RegLastName" autoComplete="family-name" />
        </div>
        <div className="field">
          <label htmlFor="RegFirstName">Tên</label>
          <input className="input" type="text" name="customer[first_name]" id="RegFirstName" autoComplete="given-name" />
        </div>
        <div className="field">
          <label htmlFor="RegEmail">Email</label>
          <input className="input" type="email" name="customer[email]" id="RegEmail" autoComplete="email" required />
        </div>
        <div className="field">
          <label htmlFor="RegPassword">Mật khẩu</label>
          <input className="input" type="password" name="customer[password]" id="RegPassword" autoComplete="new-password" required />
        </div>
        <button type="submit" className="btn btn--primary btn--full">Tạo tài khoản</button>
        <div className="account-links">
          <a className="account-link" href="/account/login">Đã có tài khoản? Đăng nhập</a>
        </div>
      </LiquidForm>
    </section>
  );
}
