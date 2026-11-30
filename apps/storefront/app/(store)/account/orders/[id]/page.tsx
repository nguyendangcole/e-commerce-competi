import { redirect } from 'next/navigation';
import type { Order } from '@/lib/types';
import { sessionCustomerId } from '@/lib/auth';
import { store } from '@/lib/data/store';
import { date, isBlank, money } from '@/lib/liquid';
import { pageMetadata } from '@/lib/seo';
import { CANCELLED_LABEL, orderStatusLabel } from '@/components/OrderStatus';
import { SHIPPING_METHODS } from '@/lib/handlers/checkout';

/** templates/customers[order].liquid — single order detail, owner only. */
async function ownOrder(id: string): Promise<Order | null> {
  const customerId = await sessionCustomerId();
  if (!customerId) return null;
  const order = Number(id) > 0 ? await (await store()).getOrder(Number(id)) : null;
  return order && order.customer_id === customerId ? order : null;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const order = await ownOrder((await params).id);
  return pageMetadata(order ? `Đơn hàng ${order.name}` : 'Đơn hàng');
}

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await sessionCustomerId())) redirect('/account/login');
  const order = await ownOrder((await params).id);
  // Someone else's or unknown order: back to the account (a notFound() here would render blank, see StaticBody).
  if (!order) redirect('/account');
  const addr = order.shipping_address;
  // order.shipping_methods: one method per order here.
  const shippingMethods = [{ title: SHIPPING_METHODS[order.shipping_method] ?? order.shipping_method, price: order.shipping_price }];

  return (
    <section className="page-container section-pad">
      <div className="account-head">
        <div>
          <h1 className="section-title">{`Đơn hàng ${order.name}`}</h1>
          <p className="account-sub">
            {`Đặt ngày ${date(order.created_at, '%d/%m/%Y')} · ${order.cancelled ? CANCELLED_LABEL : orderStatusLabel('financial', order.financial_status)}`}
          </p>
        </div>
        <a className="btn btn--secondary" href="/account">Quay lại tài khoản</a>
      </div>

      <div className="account-table-wrap">
        <table className="account-table account-table--order">
          <thead>
            <tr>
              <th>Sản phẩm</th>
              <th>Đơn giá</th>
              <th>Số lượng</th>
              <th>Thành tiền</th>
            </tr>
          </thead>
          <tbody>
            {order.line_items.map((li, i) => (
              <tr key={i}>
                <td>
                  <a href={li.url}>{li.title}</a>
                  {li.variant_title && !li.variant_title.includes('Default') ? (
                    <>
                      <br />
                      <small style={{ opacity: '.6' }}>{li.variant_title}</small>
                    </>
                  ) : null}
                </td>
                <td>{money(li.price)}</td>
                <td>{li.quantity}</td>
                <td>{money(li.line_price)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><td colSpan={3}>Tạm tính</td><td>{money(order.subtotal_price)}</td></tr>
            {shippingMethods.map((m, i) => (
              <tr key={i}><td colSpan={3}>{`Phí giao hàng (${m.title})`}</td><td>{m.price === 0 ? 'Miễn phí' : money(m.price)}</td></tr>
            ))}
            <tr className="account-order-total"><td colSpan={3}><strong>Tổng cộng</strong></td><td><strong>{money(order.total_price)}</strong></td></tr>
          </tfoot>
        </table>
      </div>

      {addr ? (
        <>
          <h2 className="account-h2">Địa chỉ giao hàng</h2>
          <p className="account-address">
            {addr.name}
            <br />
            {`${addr.address1}${!isBlank(addr.address2) ? `, ${addr.address2}` : ''}`}
            <br />
            {`${addr.city}${!isBlank(addr.province) ? `, ${addr.province}` : ''}`}
            <br />
            {addr.phone}
          </p>
        </>
      ) : null}
    </section>
  );
}
