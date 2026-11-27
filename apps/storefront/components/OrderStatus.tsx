/**
 * snippets/order-status.liquid — Haravan's raw order statuses as English labels.
 * An unknown value prints as-is rather than hiding information.
 */
const FINANCIAL: Record<string, string> = {
  pending: 'Pending',
  authorized: 'Authorized',
  paid: 'Paid',
  partially_paid: 'Partially paid',
  refunded: 'Refunded',
  partially_refunded: 'Partially refunded',
  voided: 'Voided',
  '': '—',
};

const FULFILLMENT: Record<string, string> = {
  fulfilled: 'Fulfilled',
  partial: 'Partially fulfilled',
  restocked: 'Restocked',
  unfulfilled: 'Unfulfilled',
  '': 'Unfulfilled',
};

export function orderStatusLabel(kind: 'financial' | 'fulfillment', value: string | null | undefined): string {
  const raw = value ?? '';
  const table = kind === 'financial' ? FINANCIAL : FULFILLMENT;
  return table[raw.toLowerCase()] ?? raw;
}

export default async function OrderStatus({ kind, value }: { kind: 'financial' | 'fulfillment'; value: string | null | undefined }) {
  return <>{orderStatusLabel(kind, value)}</>;
}
