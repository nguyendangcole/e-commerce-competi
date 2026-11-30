import { redirect } from 'next/navigation';
import LiquidForm from '@/components/LiquidForm';
import { currentCustomer } from '@/lib/auth';
import { getCart } from '@/lib/cart';
import { getSettings } from '@/lib/data/queries';
import { errorMessage } from '@/lib/forms';
import { CHECKOUT_FIELDS, PAYMENT_METHODS, SHIPPING_METHODS, shippingPrice } from '@/lib/handlers/checkout';
import { imgUrl, money } from '@/lib/liquid';
import { currentSearch, formState } from '@/lib/request';
import { pageMetadata } from '@/lib/seo';

/**
 * /checkout — new (Haravan hosted checkout, so there is no Liquid to port).
 * A plain form posting to lib/handlers/checkout.ts; after a failed post the
 * handler echoes the values back and lists error codes (missing_<field>,
 * email_invalid, phone_invalid, out_of_stock …) in the query string.
 */
export async function generateMetadata() {
  return pageMetadata('Thanh toán');
}

const OWN_MESSAGES = new Set(['missing_payment_method', 'missing_shipping_method']);

type Field = (typeof CHECKOUT_FIELDS)[number];

export default async function CheckoutPage() {
  const [cart, settings, customer, form, search] = await Promise.all([
    getCart(),
    getSettings(),
    currentCustomer(),
    formState('checkout'),
    currentSearch(),
  ]);
  if (!cart.items.length) redirect('/cart');

  const codes = search.get('form_type') === 'checkout' ? (search.get('form_error') ?? '').split(',').filter(Boolean) : [];
  const invalid = new Set(codes.map((c) => (c.startsWith('missing_') ? c.slice(8) : c === 'email_invalid' ? 'email' : c === 'phone_invalid' ? 'phone' : '')));
  const messages = [
    ...new Set(
      codes
        .filter((c) => !c.startsWith('missing_') || c === 'missing_payment_method' || c === 'missing_shipping_method')
        .map((c) => errorMessage(c))
    ),
  ];
  if (codes.some((c) => c.startsWith('missing_') && !OWN_MESSAGES.has(c))) messages.unshift(errorMessage('required'));

  // Echoed values after an error; otherwise prefill from the customer's default address.
  const addr = customer?.default_address;
  const prefill: Record<string, string> = codes.length
    ? form.values
    : {
        email: customer?.email ?? '',
        phone: addr?.phone || customer?.phone || '',
        name: addr?.name || (customer ? `${customer.last_name} ${customer.first_name}`.trim() : ''),
        address1: addr?.address1 ?? '',
        ward: addr?.ward || addr?.address2 || '',
        district: addr?.district || addr?.city || '',
        province: addr?.province ?? '',
        note: cart.note ?? '',
      };
  const payment = prefill.payment_method && prefill.payment_method in PAYMENT_METHODS ? prefill.payment_method : 'cod';

  const subtotal = cart.total_price;
  const shipping = shippingPrice(subtotal, settings);

  const input = (name: Field, label: string, type: string, autoComplete: string, placeholder?: string) => {
    const id = `Checkout-${name}`;
    return (
      <div className="field">
        <label htmlFor={id}>{label}</label>
        <input
          className="input"
          type={type}
          name={`checkout[${name}]`}
          id={id}
          defaultValue={prefill[name] ?? ''}
          autoComplete={autoComplete}
          placeholder={placeholder}
          aria-invalid={invalid.has(name) ? 'true' : undefined}
          required
        />
      </div>
    );
  };

  return (
    <section className="page-container section-pad checkout">
      <h1 className="section-title">Thanh toán</h1>
      <LiquidForm type="checkout" action="/checkout" id="checkout_form" className="checkout__grid" returnTo="/checkout">
        <div className="checkout__main">
          {messages.length ? (
            <div className="form-errors" role="alert">
              <ul>
                {messages.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <fieldset className="checkout__section">
            <legend className="account-h2">Thông tin liên hệ</legend>
            <div className="field-row">
              {input('email', 'Email', 'email', 'email')}
              {input('phone', 'Số điện thoại', 'tel', 'tel')}
            </div>
          </fieldset>

          <fieldset className="checkout__section">
            <legend className="account-h2">Địa chỉ giao hàng</legend>
            {input('name', 'Họ và tên', 'text', 'name')}
            {input('address1', 'Địa chỉ', 'text', 'street-address', 'Số nhà, tên đường')}
            <div className="field-row">
              {input('ward', 'Phường/Xã', 'text', 'address-level3')}
              {input('district', 'Quận/Huyện', 'text', 'address-level2')}
            </div>
            {input('province', 'Tỉnh/Thành phố', 'text', 'address-level1')}
            <div className="field">
              <label htmlFor="CheckoutNote">Ghi chú đơn hàng</label>
              <textarea className="input" name="note" id="CheckoutNote" rows={3} defaultValue={prefill.note ?? ''} placeholder="VD: Giao trong giờ hành chính" />
            </div>
          </fieldset>

          <fieldset className="checkout__section">
            <legend className="account-h2">Phương thức giao hàng</legend>
            <div className="checkout__options">
              <label className="checkout__option">
                <input type="radio" name="shipping_method" value="standard" defaultChecked />
                <span className="checkout__option-body">
                  <span>{SHIPPING_METHODS.standard}</span>
                  <span className="checkout__option-hint">Nhận hàng trong 2–4 ngày làm việc</span>
                </span>
                <span className="price">{shipping === 0 ? 'Miễn phí' : money(shipping)}</span>
              </label>
            </div>
          </fieldset>

          <fieldset className="checkout__section">
            <legend className="account-h2">Phương thức thanh toán</legend>
            <div className="checkout__options">
              <label className="checkout__option">
                <input type="radio" name="payment_method" value="cod" defaultChecked={payment === 'cod'} />
                <span className="checkout__option-body">
                  <span>{PAYMENT_METHODS.cod}</span>
                  <span className="checkout__option-hint">Trả tiền mặt khi nhận hàng</span>
                </span>
              </label>
              <label className="checkout__option">
                <input type="radio" name="payment_method" value="bank_transfer" defaultChecked={payment === 'bank_transfer'} />
                <span className="checkout__option-body">
                  <span>{PAYMENT_METHODS.bank_transfer}</span>
                  <span className="checkout__option-hint">Thông tin chuyển khoản hiện ra sau khi bạn đặt hàng</span>
                </span>
              </label>
            </div>
          </fieldset>

          <button type="submit" className="btn btn--primary btn--full checkout__submit">Đặt hàng</button>
        </div>

        <aside className="checkout__summary" aria-label="Tóm tắt đơn hàng">
          <h2 className="account-h2">{`Đơn hàng (${cart.item_count} sản phẩm)`}</h2>
          <ul className="checkout__items">
            {cart.items.map((item) => {
              const short = item.inventory_management && item.quantity > item.inventory_quantity;
              return (
                <li className="cart-page__row" key={item.key}>
                  <div className="cart-page__media checkout__media">
                    {item.image ? <img src={imgUrl(item.image, 'small')} alt={item.product_title} width={72} height={96} loading="lazy" decoding="async" /> : null}
                    <span className="checkout__qty" aria-label={`Số lượng: ${item.quantity}`}>{item.quantity}</span>
                  </div>
                  <div className="cart-page__info">
                    <a className="cart-page__name" href={item.url}>{item.product_title}</a>
                    {item.variant_title ? <p className="cart-page__variant">{item.variant_title}</p> : null}
                    {short ? <p className="cart-page__unit checkout__stock">{`Chỉ còn ${Math.max(item.inventory_quantity, 0)} sản phẩm`}</p> : null}
                  </div>
                  <span className="cart-page__line">{money(item.line_price)}</span>
                </li>
              );
            })}
          </ul>
          <dl className="checkout__totals">
            <div>
              <dt>Tạm tính</dt>
              <dd>{money(subtotal)}</dd>
            </div>
            <div>
              <dt>Phí giao hàng</dt>
              <dd>{shipping === 0 ? 'Miễn phí' : money(shipping)}</dd>
            </div>
            <div className="checkout__grand">
              <dt>Tổng cộng</dt>
              <dd>{money(subtotal + shipping)}</dd>
            </div>
          </dl>
        </aside>
      </LiquidForm>
    </section>
  );
}
