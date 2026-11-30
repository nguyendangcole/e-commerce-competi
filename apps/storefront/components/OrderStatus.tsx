/**
 * snippets/order-status.liquid — Haravan's raw order statuses as Vietnamese
 * labels. The stored values stay Haravan's; only what is printed changes.
 * An unknown value prints as-is rather than hiding information.
 * Fulfilment wording matches the assistant's order lookup (lib/assistant-tools.ts).
 */
const FINANCIAL: Record<string, string> = {
  pending: 'Chờ thanh toán',
  authorized: 'Đã xác nhận thanh toán',
  paid: 'Đã thanh toán',
  partially_paid: 'Đã thanh toán một phần',
  refunded: 'Đã hoàn tiền',
  partially_refunded: 'Đã hoàn tiền một phần',
  voided: 'Đã hủy thanh toán',
  '': '—',
};

const FULFILLMENT: Record<string, string> = {
  fulfilled: 'Đã gửi hàng',
  partial: 'Đã gửi một phần',
  restocked: 'Đã nhập lại kho',
  unfulfilled: 'Chưa gửi hàng',
  '': 'Chưa gửi hàng',
};

/** Printed instead of the fulfilment status when order.cancelled is set. */
export const CANCELLED_LABEL = 'Đã hủy';

export function orderStatusLabel(kind: 'financial' | 'fulfillment', value: string | null | undefined): string {
  const raw = value ?? '';
  const table = kind === 'financial' ? FINANCIAL : FULFILLMENT;
  return table[raw.toLowerCase()] ?? raw;
}

export default async function OrderStatus({ kind, value }: { kind: 'financial' | 'fulfillment'; value: string | null | undefined }) {
  return <>{orderStatusLabel(kind, value)}</>;
}
