import { redirect } from 'next/navigation';
import type { Order } from '@/lib/types';
import { sessionCustomerId } from '@/lib/auth';
import { getSettings, getShop } from '@/lib/data/queries';
import { store } from '@/lib/data/store';
import { canViewOrder, PAYMENT_METHODS, SHIPPING_METHODS } from '@/lib/handlers/checkout';
import { imgUrl, isBlank, money, newlineToBr } from '@/lib/liquid';
import { pageMetadata } from '@/lib/seo';

/**
 * /checkout/thank-you/<id> — order confirmation. Visible to the order's
 * customer, or for an hour to the browser that placed it (cookie set by
 * lib/handlers/checkout.ts); anyone else gets a 404.
 */
async function viewableOrder(id: string): Promise<Order | null> {
  const order = Number(id) > 0 ? await (await store()).getOrder(Number(id)) : null;
  return order && (await canViewOrder(order)) ? order : null;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const order = await viewableOrder((await params).id);
  return pageMetadata(order ? `Thank you for your order ${order.name}` : 'Thank you for your order');
}

export default async function ThankYouPage({ params }: { params: Promise<{ id: string }> }) {
  const order = await viewableOrder((await params).id);
  // Not this visitor's order (or it expired): a client-rendered notFound() would stay blank here, see StaticBody.
  if (!order) redirect('/');
  const [shop, settings, customerId] = await Promise.all([getShop(), getSettings(), sessionCustomerId()]);
  const mine = !!customerId && order.customer_id === customerId;
  const addr = order.shipping_address;

  return (
    <section className="page-container section-pad checkout checkout__done">
      <div className="account-head">
        <div>
          <h1 className="section-title">Thank you for your order!</h1>
          <p className="account-sub">
            Order <strong>{order.name}</strong>{` · A confirmation has been recorded for ${order.email}`}
          </p>
        </div>
      </div>

      {order.payment_method === 'bank_transfer' ? (
        <div className="checkout__panel">
          <h2 className="account-h2">Bank transfer instructions</h2>
          <p>
            Please transfer <strong>{money(order.total_price)}</strong> with <strong>{order.name}</strong> as the payment reference. We’ll process your
            order as soon as we receive payment.
          </p>
          {!isBlank(settings.checkout_bank_details) ? (
            <p dangerouslySetInnerHTML={{ __html: newlineToBr(settings.checkout_bank_details) }} />
          ) : (
            <p>
              {`We’ll email you our bank account details. Need help? Contact ${shop.phone}${!isBlank(shop.email) ? ` or ${shop.email}` : ''}.`}
            </p>
          )}
        </div>
      ) : null}

      <div className="checkout__panel">
        <h2 className="account-h2">Order details</h2>
        <ul className="checkout__items">
          {order.line_items.map((li, i) => (
            <li className="cart-page__row" key={i}>
              <div className="cart-page__media checkout__media">
                {li.image ? <img src={imgUrl(li.image, 'small')} alt={li.title} width={72} height={96} loading="lazy" decoding="async" /> : null}
                <span className="checkout__qty" aria-label={`Quantity: ${li.quantity}`}>{li.quantity}</span>
              </div>
              <div className="cart-page__info">
                <a className="cart-page__name" href={li.url}>{li.title}</a>
                {li.variant_title ? <p className="cart-page__variant">{li.variant_title}</p> : null}
                <span className="cart-page__unit">{`${money(li.price)} × ${li.quantity}`}</span>
              </div>
              <span className="cart-page__line">{money(li.line_price)}</span>
            </li>
          ))}
        </ul>
        <dl className="checkout__totals">
          <div>
            <dt>Subtotal</dt>
            <dd>{money(order.subtotal_price)}</dd>
          </div>
          <div>
            <dt>{`Shipping (${SHIPPING_METHODS[order.shipping_method] ?? order.shipping_method})`}</dt>
            <dd>{order.shipping_price === 0 ? 'Free' : money(order.shipping_price)}</dd>
          </div>
          <div className="checkout__grand">
            <dt>Total</dt>
            <dd>{money(order.total_price)}</dd>
          </div>
        </dl>
      </div>

      <div className="checkout__panel">
        <h2 className="account-h2">Shipping &amp; payment</h2>
        <p className="account-address">
          {addr.name}
          <br />
          {`${addr.address1}${!isBlank(addr.address2) ? `, ${addr.address2}` : ''}`}
          <br />
          {`${addr.city}${!isBlank(addr.province) ? `, ${addr.province}` : ''}`}
          <br />
          {addr.phone}
        </p>
        <p className="account-address">{`Payment: ${PAYMENT_METHODS[order.payment_method] ?? order.payment_method}`}</p>
        {!isBlank(order.note) ? <p className="account-address">{`Note: ${order.note}`}</p> : null}
      </div>

      <div className="checkout__actions">
        <a className="btn btn--primary" href="/collections/all">Continue shopping</a>
        <a className="btn btn--secondary" href={mine ? order.url : '/account'}>
          {mine ? 'View order in your account' : 'My account'}
        </a>
      </div>
    </section>
  );
}
