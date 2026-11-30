import { redirect } from 'next/navigation';
import { currentCustomer } from '@/lib/auth';
import { store } from '@/lib/data/store';
import { date, isBlank, money } from '@/lib/liquid';
import { pageMetadata } from '@/lib/seo';
import OrderStatus, { CANCELLED_LABEL } from '@/components/OrderStatus';

/** templates/customers[account].liquid — dashboard with order history. */
export async function generateMetadata() {
  return pageMetadata('Tài khoản của tôi');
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
          <h1 className="section-title">Tài khoản của tôi</h1>
          <p className="account-sub">
            {`${`${customer.last_name} ${customer.first_name}`.trim() || customer.name} — ${customer.email}`}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <a className="btn btn--secondary" href="/account/addresses">Sổ địa chỉ</a>
          <a className="btn btn--secondary" href="/account/logout">Đăng xuất</a>
        </div>
      </div>

      <h2 className="account-h2">Lịch sử đơn hàng</h2>
      {orders.length > 0 ? (
        <div className="account-table-wrap">
          <table className="account-table account-table--history">
            <thead>
              <tr>
                <th>Đơn hàng</th>
                <th>Ngày đặt</th>
                <th>Thanh toán</th>
                <th>Giao hàng</th>
                <th>Tổng cộng</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr key={order.id}>
                  <td><a href={order.url}>{order.name}</a></td>
                  <td>{date(order.created_at, '%d/%m/%Y')}</td>
                  <td>
                    <OrderStatus kind="financial" value={order.financial_status} />
                    {/* The delivery column is hidden on phones (theme.css), so a cancelled order says so here too. */}
                    {order.cancelled ? <span className="account-table__cancelled"> · {CANCELLED_LABEL}</span> : null}
                  </td>
                  <td>{order.cancelled ? CANCELLED_LABEL : <OrderStatus kind="fulfillment" value={order.fulfillment_status} />}</td>
                  <td>{money(order.total_price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <p className="account-empty">Bạn chưa có đơn hàng nào.</p>
          <a className="btn btn--primary" href="/collections/all">Bắt đầu mua sắm</a>
        </>
      )}

      {addr ? (
        <>
          <h2 className="account-h2">Địa chỉ mặc định</h2>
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
