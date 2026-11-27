import 'server-only';
import type { Order, Product } from './types';
import { getCatalog } from './data/catalog';
import { store } from './data/store';
import { isEmail } from './forms';
import { money } from './liquid';
import { seasonPicks, type AssistantReply, type Profile } from './assistant';
import { isSeason, PALETTES, type Palette } from './colour-season';
import { parseSizeTable, recommendSize, sizeGuideHtml, sizeGuideKind, sizeOptionIndex, type Fit, type Measurements, type SizeKind, type SizeResult } from './size-guide';

/**
 * The assistant's tools behind POST /api/assistant/tools/<tool>
 * (docs/ASSISTANT-WORKSPACE.md §§ 5–7): size finder, colour match products,
 * order tracking, return / exchange / cancellation requests and messages to
 * the team. Every input is client input and is checked here.
 */

export class ToolError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public field?: string
  ) {
    super(message);
  }
}

const invalid = (field: string, message: string) => new ToolError(400, 'invalid', message, field);
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** A number within [min, max], or null when absent; out of range is an error naming the field. */
function measure(v: unknown, field: string, label: string, min: number, max: number): number | null {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
  if (!Number.isFinite(n) || n < min || n > max) throw invalid(field, `${label} should be between ${min} and ${max}.`);
  return Math.round(n * 10) / 10;
}

// ---------------------------------------------------------------------------
// Size finder
// ---------------------------------------------------------------------------

export interface SizeToolReply extends Partial<Omit<SizeResult, 'size'>> {
  kind: SizeKind;
  size: string | null;
  product: { title: string; url: string; handle: string; sizes: { size: string; available: boolean }[] } | null;
  reply: string;
}

const KIND_LABEL: Record<SizeKind, string> = { tops: 'tops', bottoms: 'bottoms', shoes: 'shoes' };

export async function sizeTool(body: Record<string, unknown>): Promise<SizeToolReply> {
  const { products, settings } = await getCatalog();
  const handle = str(body.product, 200);
  const product = handle ? (products.find((p) => p.handle === handle) ?? null) : null;
  if (handle && !product) throw new ToolError(404, 'not_found', 'That product is no longer available.');
  const asked = body.kind === 'bottoms' || body.kind === 'shoes' ? body.kind : 'tops';
  const kind: SizeKind = product ? sizeGuideKind(product) : asked;
  const fit: Fit = body.fit === 'fitted' || body.fit === 'relaxed' ? body.fit : 'regular';

  const productInfo = product ? sizesOf(product) : null;
  if (product && productInfo && !productInfo.sizes.length) {
    return { kind, size: null, product: productInfo, reply: `${product.title} comes in one size, so there’s nothing to choose.` };
  }

  const m: Measurements = {
    height: measure(body.height, 'height', 'Height (cm)', 120, 220),
    weight: measure(body.weight, 'weight', 'Weight (kg)', 30, 200),
    chest: measure(body.chest, 'chest', 'Chest (cm)', 60, 160),
    waist: measure(body.waist, 'waist', 'Waist (cm)', 45, 150),
    hips: measure(body.hips, 'hips', 'Hips (cm)', 60, 170),
    foot: measure(body.foot, 'foot', 'Foot length (cm)', 18, 32),
  };

  let result: SizeResult | null = null;
  if (kind === 'shoes') {
    const shoe = str(body.shoe, 3);
    if (!m.foot && /^\d{2}$/.test(shoe)) {
      result = { size: shoe, alternative: null, confidence: 'medium', outside: false, reasons: [`You usually wear EU ${shoe}.`], estimated: false };
    } else if (!m.foot) {
      throw invalid('foot', 'Enter your foot length, or the EU size you usually wear.');
    } else {
      result = recommendSize(parseSizeTable(sizeGuideHtml('shoes', settings)), { foot: m.foot }, fit);
    }
  } else {
    if (!m.height && !m.chest && !m.waist && !m.hips) throw invalid('height', 'Enter your height and weight, or your measurements.');
    if (m.height && !m.weight && !m.chest && !m.waist && !m.hips) throw invalid('weight', 'Enter your weight too, so I can match the size chart.');
    result = recommendSize(parseSizeTable(sizeGuideHtml(kind, settings)), m, fit);
    // Bottoms are charted by waist and hips; with only height and weight, estimate from the tops chart.
    if (!result && kind === 'bottoms') {
      result = recommendSize(parseSizeTable(sizeGuideHtml('tops', settings)), { height: m.height, weight: m.weight }, fit);
      if (result) {
        result.estimated = true;
        if (result.confidence === 'high') result.confidence = 'medium';
        result.reasons.push('Estimated from your height and weight — add your waist and hips for a closer match.');
      }
    }
  }
  if (!result) throw invalid('height', 'Our size chart has no measurements I can match yet — please message our team.');

  return { kind, ...result, product: productInfo, reply: sizeReply(result, kind, product, productInfo) };
}

function sizesOf(p: Product): NonNullable<SizeToolReply['product']> {
  const index = sizeOptionIndex(p);
  const sizes: { size: string; available: boolean }[] = [];
  if (index >= 0) {
    for (const v of p.variants) {
      const size = v.options[index];
      if (!size) continue;
      const found = sizes.find((s) => s.size === size);
      if (found) found.available ||= v.available;
      else sizes.push({ size, available: v.available });
    }
  }
  return { title: p.title, url: p.url, handle: p.handle, sizes };
}

function sizeReply(r: SizeResult, kind: SizeKind, product: Product | null, info: SizeToolReply['product']): string {
  if (r.outside) return `Your measurements fall outside our size chart for ${product ? product.title : KIND_LABEL[kind]}. Our team can advise on fit — send them a message and they’ll reply within one business day.`;
  const subject = product ? ` for ${product.title}` : ` in ${KIND_LABEL[kind]}`;
  let text = `I’d go for ${r.size}${subject}.`;
  if (r.alternative) text += ` You’re between ${[r.size, r.alternative].sort(sizeOrder).join(' and ')} — ${r.size} suits the fit you chose; ${r.alternative} if you want it ${sizeOrder(r.alternative, r.size) > 0 ? 'roomier' : 'closer'}.`;
  if (info) {
    const s = info.sizes.find((x) => x.size.toUpperCase() === r.size.toUpperCase());
    if (!s) {
      const offered = info.sizes.map((x) => x.size);
      const larger = offered.filter((x) => sizeOrder(x, r.size) > 0).sort(sizeOrder);
      const smaller = offered.filter((x) => sizeOrder(x, r.size) < 0).sort(sizeOrder);
      text += ` This piece doesn’t come in ${r.size} — it comes in ${offered.join(', ')}.`;
      if (larger.length && !smaller.length) text += ` The smallest, ${larger[0]}, may fit loosely.`;
      else if (smaller.length && !larger.length) text += ` The largest, ${smaller[smaller.length - 1]}, may feel snug.`;
    }
    else if (!s.available) text += ` ${r.size} is sold out in this piece right now.`;
  }
  return text;
}

const ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
function sizeOrder(a: string, b: string): number {
  const ia = ORDER.indexOf(a.toUpperCase());
  const ib = ORDER.indexOf(b.toUpperCase());
  if (ia >= 0 && ib >= 0) return ia - ib;
  return Number(a) - Number(b) || a.localeCompare(b);
}

// ---------------------------------------------------------------------------
// Colour match
// ---------------------------------------------------------------------------

export async function coloursTool(body: Record<string, unknown>, profile: Profile | null): Promise<AssistantReply & { palette: Palette }> {
  if (!isSeason(body.season)) throw invalid('season', 'Unknown colour season.');
  const gender = body.gender === 'mens' || body.gender === 'womens' ? body.gender : null;
  const reply = await seasonPicks(body.season, gender, { season: body.season, sizes: profile?.sizes ?? {}, fit: profile?.fit ?? null });
  return { ...reply, palette: PALETTES[body.season] };
}

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

type OrderStatus = 'cancelled' | 'processing' | 'shipped' | 'partially_shipped';

function orderStatus(o: Order): OrderStatus {
  if (o.cancelled) return 'cancelled';
  if (o.fulfillment_status === 'fulfilled') return 'shipped';
  if (o.fulfillment_status === 'partial') return 'partially_shipped';
  return 'processing';
}

const STATUS_LABEL: Record<OrderStatus, string> = {
  cancelled: 'Cancelled',
  processing: 'Being prepared',
  shipped: 'Shipped',
  partially_shipped: 'Partly shipped',
};

const dateText = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** "#1003", "1003", "order 1003" → 1003. */
function orderNumber(v: unknown): number {
  const digits = String(v ?? '').replace(/[^\d]/g, '');
  const n = Number(digits);
  if (!digits || digits.length > 9 || !Number.isInteger(n) || n <= 0) throw invalid('number', 'Enter your order number, e.g. #1003.');
  return n;
}

const NOT_FOUND = 'We couldn’t find an order with that number and email. Check both against your confirmation email.';

/**
 * The order, when the number and the email both match — or the number alone
 * when it is the signed-in customer's order. Every failure gives the same
 * answer, so the lookup can't be used to learn which order numbers exist.
 */
async function verifiedOrder(body: Record<string, unknown>, customerId: number | null): Promise<Order> {
  const number = orderNumber(body.number);
  const email = str(body.email, 200).toLowerCase();
  const order = await (await store()).findOrderByNumber(number);
  if (order && customerId && order.customer_id === customerId) return order;
  if (!email) throw invalid('email', 'Enter the email you used at checkout.');
  if (!isEmail(email)) throw invalid('email', 'That email doesn’t look right.');
  if (!order || order.email.trim().toLowerCase() !== email) throw new ToolError(404, 'not_found', NOT_FOUND);
  return order;
}

/** The signed-in customer's recent orders; a guest gets an empty list (and the number + email form). */
export async function ordersTool(customerId: number | null) {
  if (!customerId) return { signed_in: false, orders: [] };
  const { shop } = await getCatalog();
  const orders = (await (await store()).listOrders(customerId)).slice(0, 3);
  return {
    signed_in: true,
    orders: orders.map((o) => ({
      name: o.name,
      number: o.order_number,
      created_at: o.created_at,
      date: dateText(o.created_at),
      total: money(o.total_price, shop.money_format),
      status: STATUS_LABEL[orderStatus(o)],
    })),
  };
}

export async function orderTool(body: Record<string, unknown>, customerId: number | null) {
  const order = await verifiedOrder(body, customerId);
  const { shop } = await getCatalog();
  const status = orderStatus(order);
  const paid = order.financial_status === 'paid' || order.financial_status === 'partially_refunded';
  const cod = order.payment_method === 'cod';
  const shipped = status === 'shipped' || status === 'partially_shipped';
  const steps =
    status === 'cancelled'
      ? [
          { label: 'Order placed', done: true, detail: dateText(order.created_at) },
          { label: 'Cancelled', done: true, detail: null },
        ]
      : [
          { label: 'Order placed', done: true, detail: dateText(order.created_at) },
          { label: paid ? 'Paid' : cod ? 'Pay on delivery' : 'Awaiting payment', done: paid || cod, detail: cod && !paid ? 'Cash on delivery' : null },
          { label: status === 'partially_shipped' ? 'Partly shipped' : 'Shipped', done: shipped, detail: null },
          { label: 'Delivered', done: false, detail: shipped ? 'Usually 2–4 business days after shipping' : null },
        ];
  const view = {
    name: order.name,
    number: order.order_number,
    created_at: order.created_at,
    status,
    status_label: STATUS_LABEL[status],
    steps,
    items: order.line_items.map((li) => ({ title: li.title, variant_title: li.variant_title, quantity: li.quantity, url: li.url })),
    total: money(order.total_price, shop.money_format),
    payment: cod ? 'Cash on delivery' : order.payment_method === 'bank_transfer' ? 'Bank transfer' : order.payment_method,
    can_return: shipped,
    can_cancel: status === 'processing',
  };
  const reply =
    status === 'cancelled'
      ? `Order ${order.name} was cancelled.`
      : status === 'processing'
        ? `Order ${order.name} from ${dateText(order.created_at)} is being prepared. It usually ships within 1–2 business days.`
        : `Order ${order.name} has ${status === 'shipped' ? 'shipped' : 'partly shipped'} — it usually arrives 2–4 business days after shipping.`;
  return { order: view, reply };
}

const REQUEST_TYPES = { return: 'Return request', exchange: 'Exchange request', cancel: 'Cancellation request' } as const;
const REASONS = ['Too small', 'Too large', 'Not as pictured', 'Faulty or damaged', 'Changed my mind', 'Other'];

/** a…@gmail.com */
const maskEmail = (email: string) => email.replace(/^(.)[^@]*(@.*)$/, '$1…$2');

export async function requestTool(body: Record<string, unknown>, customerId: number | null) {
  const type = body.type === 'return' || body.type === 'exchange' || body.type === 'cancel' ? body.type : null;
  if (!type) throw invalid('type', 'Choose return, exchange or cancellation.');
  const reason = str(body.reason, 40);
  if (!REASONS.includes(reason)) throw invalid('reason', 'Choose a reason.');
  const note = str(body.note, 500);
  const order = await verifiedOrder(body, customerId);
  const status = orderStatus(order);
  if (status === 'cancelled') throw new ToolError(400, 'not_eligible', `Order ${order.name} is already cancelled.`);
  if (type === 'cancel' && status !== 'processing') throw new ToolError(400, 'not_eligible', `Order ${order.name} has already shipped, so it can’t be cancelled — you can return it once it arrives.`);
  if (type !== 'cancel' && status === 'processing') throw new ToolError(400, 'not_eligible', `Order ${order.name} hasn’t shipped yet. You can ask to cancel it instead, or return it once it arrives.`);

  const items = order.line_items.map((li) => `${li.title}${li.variant_title ? ` (${li.variant_title})` : ''} × ${li.quantity}`).join('; ');
  const name = [order.shipping_address?.first_name, order.shipping_address?.last_name].filter(Boolean).join(' ') || order.shipping_address?.name || null;
  await (await store()).createContactMessage({
    name,
    email: order.email,
    phone: order.shipping_address?.phone ?? null,
    body: [`[${REQUEST_TYPES[type]}] Order ${order.name}`, `Reason: ${reason}`, note ? `Note: ${note}` : null, `Items: ${items}`, 'Sent from the MODA Assistant.']
      .filter(Boolean)
      .join('\n'),
  });
  const what = type === 'cancel' ? 'cancellation' : type;
  return {
    ok: true,
    reply: `Your ${what} request for ${order.name} is with our team. We’ll email you at ${maskEmail(order.email)} within one business day${type === 'cancel' ? ', before the order ships' : ' with how to send the item back'}.`,
  };
}

export async function contactTool(body: Record<string, unknown>) {
  const name = str(body.name, 80);
  const email = str(body.email, 200);
  const phone = str(body.phone, 20);
  const message = str(body.message, 1000);
  const transcript = str(body.transcript, 4000);
  if (!name) throw invalid('name', 'Enter your name.');
  if (!isEmail(email)) throw invalid('email', 'Enter a valid email so we can reply.');
  if (phone && !/^[+\d][\d\s.-]{6,}$/.test(phone)) throw invalid('phone', 'That phone number doesn’t look right.');
  if (!message) throw invalid('message', 'Write a short message.');
  await (await store()).createContactMessage({
    name,
    email,
    phone: phone || null,
    body: transcript ? `${message}\n\n--- Conversation with the assistant ---\n${transcript}` : message,
  });
  return { ok: true, reply: `Thanks, ${name.split(' ')[0]} — your message is with our team. They’ll reply to ${maskEmail(email)} within one business day.` };
}
