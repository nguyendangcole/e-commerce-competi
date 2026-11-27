import { redirect } from 'next/navigation';
import { currentCustomer } from '@/lib/auth';
import { store } from '@/lib/data/store';
import { date, isBlank, money } from '@/lib/liquid';
import { pageMetadata } from '@/lib/seo';
import OrderStatus from '@/components/OrderStatus';

/** templates/customers[account].liquid — dashboard with order history. */
export async function generateMetadata() {
  return pageMetadata('My account');
}

export default async function AccountPage() {
  const customer = await currentCustomer();
  if (!customer) redirect('/account/login');
  const orders = await (await store()).listOrders(customer.id);
  const addr = customer.default_address;

  return (
    <section className="page-container section-pad">
      <div className="account-head">
        <div>
          <h1 className="section-title">My account</h1>
          <p className="account-sub">
            {`${customer.name} — ${customer.email}`}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <a className="btn btn--secondary" href="/account/addresses">Addresses</a>
          <a className="btn btn--secondary" href="/account/logout">Sign out</a>
        </div>
      </div>

      <h2 className="account-h2">Order history</h2>
      {orders.length > 0 ? (
        <div className="account-table-wrap">
          <table className="account-table">
            <thead>
              <tr>
                <th>Order</th>
                <th>Date</th>
                <th>Payment</th>
                <th>Fulfillment</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr key={order.id}>
                  <td><a href={order.url}>{order.name}</a></td>
                  <td>{date(order.created_at, '%b %e, %Y')}</td>
                  <td><OrderStatus kind="financial" value={order.financial_status} /></td>
                  <td><OrderStatus kind="fulfillment" value={order.fulfillment_status} /></td>
                  <td>{money(order.total_price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <p className="account-empty">You haven’t placed any orders yet.</p>
          <a className="btn btn--primary" href="/collections/all">Start shopping</a>
        </>
      )}

      {addr ? (
        <>
          <h2 className="account-h2">Default address</h2>
          <p className="account-address">
            {`${addr.address1}${!isBlank(addr.address2) ? `, ${addr.address2}` : ''}`}
            <br />
            {`${addr.city}${!isBlank(addr.province) ? `, ${addr.province}` : ''}`}
            <br />
            {!isBlank(addr.phone) ? addr.phone : null}
          </p>
        </>
      ) : null}
    </section>
  );
}
