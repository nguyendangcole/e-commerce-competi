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
function measure(v: unknown, field: string, label: string, unit: string, min: number, max: number): number | null {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
  if (!Number.isFinite(n) || n < min || n > max) throw invalid(field, `${label} cần từ ${min} đến ${max} ${unit}.`);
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

const KIND_LABEL: Record<SizeKind, string> = { tops: 'áo', bottoms: 'quần', shoes: 'giày' };

/** lib/size-guide.ts explains each measurement in English; the shopper reads Vietnamese. */
const MEASURE_LABEL: Record<string, string> = { chest: 'Vòng ngực', waist: 'Vòng eo', hips: 'Vòng mông', height: 'Chiều cao', weight: 'Cân nặng', 'foot length': 'Chiều dài bàn chân' };
const WHERE_LABEL: Record<string, string> = { within: 'nằm trong', below: 'nhỏ hơn', above: 'lớn hơn' };

/** "Your height (170 cm) is within M (166–173 cm)." → "Chiều cao 170 cm, nằm trong khoảng của size M (166–173 cm)." Anything else is kept as is. */
function reasonVi(text: string): string {
  const m = text.match(/^Your (.+?) \((.+?)\) is (within|below|above) (.+?) \((.+?)\)\.$/);
  if (!m || !MEASURE_LABEL[m[1]]) return text;
  return `${MEASURE_LABEL[m[1]]} ${m[2]}, ${WHERE_LABEL[m[3]]} khoảng của size ${m[4]} (${m[5]}).`;
}

export async function sizeTool(body: Record<string, unknown>): Promise<SizeToolReply> {
  const { products, settings } = await getCatalog();
  const handle = str(body.product, 200);
  const product = handle ? (products.find((p) => p.handle === handle) ?? null) : null;
  if (handle && !product) throw new ToolError(404, 'not_found', 'Mẫu này hiện không còn bán nữa.');
  const asked = body.kind === 'bottoms' || body.kind === 'shoes' ? body.kind : 'tops';
  const kind: SizeKind = product ? sizeGuideKind(product) : asked;
  const fit: Fit = body.fit === 'fitted' || body.fit === 'relaxed' ? body.fit : 'regular';

  const productInfo = product ? sizesOf(product) : null;
  if (product && productInfo && !productInfo.sizes.length) {
    return { kind, size: null, product: productInfo, reply: `Mẫu ${product.title} chỉ có một size nên bạn không cần chọn nha.` };
  }

  const m: Measurements = {
    height: measure(body.height, 'height', 'Chiều cao', 'cm', 120, 220),
    weight: measure(body.weight, 'weight', 'Cân nặng', 'kg', 30, 200),
    chest: measure(body.chest, 'chest', 'Vòng ngực', 'cm', 60, 160),
    waist: measure(body.waist, 'waist', 'Vòng eo', 'cm', 45, 150),
    hips: measure(body.hips, 'hips', 'Vòng mông', 'cm', 60, 170),
    foot: measure(body.foot, 'foot', 'Chiều dài bàn chân', 'cm', 18, 32),
  };

  let result: SizeResult | null = null;
  if (kind === 'shoes') {
    const shoe = str(body.shoe, 3);
    if (!m.foot && /^\d{2}$/.test(shoe)) {
      result = { size: shoe, alternative: null, confidence: 'medium', outside: false, reasons: [`Bạn hay mang giày size EU ${shoe}.`], estimated: false };
    } else if (!m.foot) {
      throw invalid('foot', 'Bạn nhập chiều dài bàn chân, hoặc chọn size EU bạn hay mang nhé.');
    } else {
      result = recommendSize(parseSizeTable(sizeGuideHtml('shoes', settings)), { foot: m.foot }, fit);
    }
  } else {
    if (!m.height && !m.chest && !m.waist && !m.hips) throw invalid('height', 'Bạn nhập chiều cao và cân nặng, hoặc số đo ba vòng nhé.');
    if (m.height && !m.weight && !m.chest && !m.waist && !m.hips) throw invalid('weight', 'Bạn nhập thêm cân nặng để mình so với bảng size nha.');
    result = recommendSize(parseSizeTable(sizeGuideHtml(kind, settings)), m, fit);
    // Bottoms are charted by waist and hips; with only height and weight, estimate from the tops chart.
    if (!result && kind === 'bottoms') {
      result = recommendSize(parseSizeTable(sizeGuideHtml('tops', settings)), { height: m.height, weight: m.weight }, fit);
      if (result) {
        result.estimated = true;
        if (result.confidence === 'high') result.confidence = 'medium';
        result.reasons.push('Mình ước tính từ chiều cao và cân nặng. Bạn thêm vòng eo và vòng mông để mình tính sát hơn.');
      }
    }
  }
  if (!result) throw invalid('height', 'Bảng size của shop chưa có số đo để mình so. Bạn nhắn cho shop để được tư vấn nhé.');
  result.reasons = result.reasons.map(reasonVi);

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
  const subject = product ? `mẫu ${product.title}` : KIND_LABEL[kind];
  if (r.outside) return `Số đo của bạn nằm ngoài bảng size ${subject}. Bạn nhắn cho shop, nhân viên sẽ tư vấn và trả lời trong vòng 1 ngày làm việc nha.`;
  let text = `Với ${subject}, mình gợi ý bạn chọn size ${r.size}.`;
  if (r.alternative) text += ` Bạn đang ở giữa size ${[r.size, r.alternative].sort(sizeOrder).join(' và ')}. Size ${r.size} ${kind === 'shoes' ? 'sát số đo của bạn hơn' : 'hợp với kiểu mặc bạn chọn'}, muốn ${sizeOrder(r.alternative, r.size) > 0 ? 'rộng rãi hơn' : 'ôm hơn'} thì lấy ${r.alternative}.`;
  if (info) {
    const s = info.sizes.find((x) => x.size.toUpperCase() === r.size.toUpperCase());
    if (!s) {
      const offered = info.sizes.map((x) => x.size);
      const larger = offered.filter((x) => sizeOrder(x, r.size) > 0).sort(sizeOrder);
      const smaller = offered.filter((x) => sizeOrder(x, r.size) < 0).sort(sizeOrder);
      text += ` Mẫu này không có size ${r.size}, chỉ có ${offered.join(', ')}.`;
      if (larger.length && !smaller.length) text += ` Size nhỏ nhất là ${larger[0]}, có thể hơi rộng với bạn.`;
      else if (smaller.length && !larger.length) text += ` Size lớn nhất là ${smaller[smaller.length - 1]}, có thể hơi chật với bạn.`;
    }
    else if (!s.available) text += ` Size ${r.size} của mẫu này đang hết hàng.`;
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
  if (!isSeason(body.season)) throw invalid('season', 'Mình không nhận ra tông màu này, bạn làm lại giúp mình nhé.');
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
  cancelled: 'Đã hủy',
  processing: 'Đang chuẩn bị hàng',
  shipped: 'Đã gửi hàng',
  partially_shipped: 'Đã gửi một phần',
};

/** 18/11/2026 */
const dateText = (iso: string) => new Date(iso).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });

/** "#1003", "1003", "order 1003" → 1003. */
function orderNumber(v: unknown): number {
  const digits = String(v ?? '').replace(/[^\d]/g, '');
  const n = Number(digits);
  if (!digits || digits.length > 9 || !Number.isInteger(n) || n <= 0) throw invalid('number', 'Bạn nhập mã đơn hàng, ví dụ #1003.');
  return n;
}

const NOT_FOUND = 'Mình không tìm thấy đơn nào khớp với mã đơn và email này. Bạn xem lại cả hai trong email xác nhận đơn hàng nha.';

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
  if (!email) throw invalid('email', 'Bạn nhập email đã dùng khi đặt hàng nhé.');
  if (!isEmail(email)) throw invalid('email', 'Email này có vẻ chưa đúng, bạn xem lại giúp mình.');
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
          { label: 'Đặt hàng', done: true, detail: dateText(order.created_at) },
          { label: 'Đã hủy', done: true, detail: null },
        ]
      : [
          // Not-done steps get " (đang chờ)" in public/assistant-tools.js, so the labels name the step, not its outcome.
          { label: 'Đặt hàng', done: true, detail: dateText(order.created_at) },
          { label: paid ? 'Đã thanh toán' : cod ? 'Thanh toán khi nhận hàng' : 'Thanh toán', done: paid || cod, detail: cod && !paid ? 'Trả tiền mặt cho shipper (COD)' : null },
          { label: status === 'partially_shipped' ? 'Đã gửi một phần' : 'Gửi hàng', done: shipped, detail: null },
          { label: 'Nhận hàng', done: false, detail: shipped ? 'Thường 2–4 ngày làm việc sau khi gửi hàng' : null },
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
    payment: cod ? 'Thanh toán khi nhận hàng (COD)' : order.payment_method === 'bank_transfer' ? 'Chuyển khoản ngân hàng' : order.payment_method,
    can_return: shipped,
    can_cancel: status === 'processing',
  };
  const reply =
    status === 'cancelled'
      ? `Đơn ${order.name} đã được hủy.`
      : status === 'processing'
        ? `Đơn ${order.name} đặt ngày ${dateText(order.created_at)} đang được chuẩn bị. Thường shop sẽ gửi hàng trong 1–2 ngày làm việc.`
        : `Đơn ${order.name} ${status === 'shipped' ? 'đã được gửi đi' : 'đã gửi đi một phần'}. Thường bạn sẽ nhận hàng sau 2–4 ngày làm việc kể từ lúc gửi.`;
  return { order: view, reply };
}

const REQUEST_TYPES = { return: 'Yêu cầu trả hàng', exchange: 'Yêu cầu đổi hàng', cancel: 'Yêu cầu hủy đơn' } as const;
/** Reason codes the request card sends (public/assistant-tools.js has the same list), and the label the team reads. */
const REASONS: Record<string, string> = {
  too_small: 'Bị chật',
  too_large: 'Bị rộng',
  not_as_pictured: 'Không giống hình',
  faulty: 'Bị lỗi hoặc hư hỏng',
  changed_mind: 'Đổi ý',
  other: 'Lý do khác',
};
const isReason = (v: string) => Object.prototype.hasOwnProperty.call(REASONS, v);

/** a…@gmail.com */
const maskEmail = (email: string) => email.replace(/^(.)[^@]*(@.*)$/, '$1…$2');

export async function requestTool(body: Record<string, unknown>, customerId: number | null) {
  const type = body.type === 'return' || body.type === 'exchange' || body.type === 'cancel' ? body.type : null;
  if (!type) throw invalid('type', 'Bạn chọn trả hàng, đổi hàng hay hủy đơn nhé.');
  const reason = str(body.reason, 40);
  if (!isReason(reason)) throw invalid('reason', 'Bạn chọn giúp mình lý do nhé.');
  const note = str(body.note, 500);
  const order = await verifiedOrder(body, customerId);
  const status = orderStatus(order);
  if (status === 'cancelled') throw new ToolError(400, 'not_eligible', `Đơn ${order.name} đã được hủy rồi.`);
  if (type === 'cancel' && status !== 'processing') throw new ToolError(400, 'not_eligible', `Đơn ${order.name} đã được gửi đi nên không hủy được nữa. Khi nhận hàng, bạn có thể gửi yêu cầu trả hàng nha.`);
  if (type !== 'cancel' && status === 'processing') throw new ToolError(400, 'not_eligible', `Đơn ${order.name} chưa được gửi đi. Bạn có thể yêu cầu hủy đơn, hoặc đợi nhận hàng rồi gửi yêu cầu trả hàng.`);

  const items = order.line_items.map((li) => `${li.title}${li.variant_title ? ` (${li.variant_title})` : ''} × ${li.quantity}`).join('; ');
  const name = [order.shipping_address?.first_name, order.shipping_address?.last_name].filter(Boolean).join(' ') || order.shipping_address?.name || null;
  await (await store()).createContactMessage({
    name,
    email: order.email,
    phone: order.shipping_address?.phone ?? null,
    body: [`[${REQUEST_TYPES[type]}] Đơn ${order.name}`, `Lý do: ${REASONS[reason]}`, note ? `Ghi chú: ${note}` : null, `Sản phẩm: ${items}`, 'Gửi từ trợ lý MODA.']
      .filter(Boolean)
      .join('\n'),
  });
  return {
    ok: true,
    reply:
      type === 'cancel'
        ? `Mình đã chuyển yêu cầu hủy đơn ${order.name} cho shop. Shop sẽ email cho bạn qua ${maskEmail(order.email)} trong vòng 1 ngày làm việc, trước khi đơn được gửi đi.`
        : `Mình đã chuyển yêu cầu ${type === 'return' ? 'trả hàng' : 'đổi hàng'} cho đơn ${order.name} tới shop. Trong vòng 1 ngày làm việc, shop sẽ email tới ${maskEmail(order.email)} để hướng dẫn bạn gửi hàng lại.`,
  };
}

export async function contactTool(body: Record<string, unknown>) {
  const name = str(body.name, 80);
  const email = str(body.email, 200);
  const phone = str(body.phone, 20);
  const message = str(body.message, 1000);
  const transcript = str(body.transcript, 4000);
  if (!name) throw invalid('name', 'Bạn nhập tên giúp mình nhé.');
  if (!isEmail(email)) throw invalid('email', 'Bạn nhập email đúng để shop trả lời được nha.');
  if (phone && !/^[+\d][\d\s.-]{6,}$/.test(phone)) throw invalid('phone', 'Số điện thoại này có vẻ chưa đúng, bạn xem lại giúp mình.');
  if (!message) throw invalid('message', 'Bạn viết vài dòng nội dung nhé.');
  await (await store()).createContactMessage({
    name,
    email,
    phone: phone || null,
    body: transcript ? `${message}\n\n--- Cuộc trò chuyện với trợ lý ---\n${transcript}` : message,
  });
  // No first name: in a Vietnamese full name the first word is the family name.
  return { ok: true, reply: `Cảm ơn bạn, tin nhắn đã tới shop rồi. Shop sẽ trả lời qua ${maskEmail(email)} trong vòng 1 ngày làm việc.` };
}
