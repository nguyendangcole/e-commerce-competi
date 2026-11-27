import 'server-only';
import { timingSafeEqual } from 'node:crypto';
import QRCode from 'qrcode';
import type { NextRequest } from 'next/server';
import type { Catalog, Product, Variant } from './types';
import type { AssistantCard, AssistantReply } from './assistant';
import { getCatalog } from './data/catalog';
import { imgUrl, money } from './liquid';
import { swatchColor } from './swatch-color';
import { sizeOptionIndex } from './size-guide';
import { KIOSK_STRINGS, type KioskLang } from './kiosk-i18n';

/**
 * The in-store RFID self-scan kiosk (spec: docs/architecture/rfid_self_scan_kiosk.md).
 *
 * Tags → products. Until the `rfid_tags` table exists (spec § 5, phase R0),
 * every variant gets a demo tag registry built from the catalogue: one EPC per
 * piece in stock (status in_store) plus one already-sold piece. EPCs are
 * SGTIN-96 shaped, 24 hex characters:
 *
 *   3034 · variant id (12 hex) · serial (8 hex)      serial 0 = the sold piece
 *
 * so "in-store stock" (count of in_store tags) equals inventory_quantity here.
 */

export type TagStatus = 'in_store' | 'sold';

interface Tag {
  epc: string;
  status: TagStatus;
  product: Product;
  variant: Variant;
}

const MAX_PIECES = 20;
const EPC = /^[0-9A-F]{24}$/;

export function demoEpc(variantId: number, serial: number): string {
  return '3034' + variantId.toString(16).toUpperCase().padStart(12, '0') + serial.toString(16).toUpperCase().padStart(8, '0');
}

const registries = new WeakMap<Catalog, Map<string, Tag>>();

function registry(catalog: Catalog): Map<string, Tag> {
  let tags = registries.get(catalog);
  if (tags) return tags;
  tags = new Map();
  for (const product of catalog.products) {
    for (const variant of product.variants) {
      const pieces = Math.min(Math.max(variant.inventory_quantity, 0), MAX_PIECES);
      for (let serial = 1; serial <= pieces; serial++) {
        const epc = demoEpc(variant.id, serial);
        tags.set(epc, { epc, status: 'in_store', product, variant });
      }
      const sold = demoEpc(variant.id, 0);
      tags.set(sold, { epc: sold, status: 'sold', product, variant });
    }
  }
  registries.set(catalog, tags);
  return tags;
}

/* ------------------------------------------------------------------ */
/* Access                                                              */
/* ------------------------------------------------------------------ */

/** The kiosk is on in development, and in production only with KIOSK_ENABLED=1. */
export function kioskEnabled(): boolean {
  return process.env.NODE_ENV !== 'production' || process.env.KIOSK_ENABLED === '1';
}

/** The scan simulator (spec § 4.2, mode `sim`): on unless KIOSK_SIMULATOR=0. */
export function simulatorEnabled(): boolean {
  return process.env.KIOSK_SIMULATOR !== '0';
}

/** With KIOSK_TOKEN set, every kiosk call needs `Authorization: Kiosk <token>` (spec § 6.1). */
export function kioskAuthorized(req: NextRequest): boolean {
  const token = process.env.KIOSK_TOKEN?.trim();
  if (!token) return true;
  const sent = req.headers.get('authorization')?.replace(/^Kiosk\s+/i, '').trim() ?? '';
  const a = Buffer.from(sent);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

/* ------------------------------------------------------------------ */
/* Product facts                                                       */
/* ------------------------------------------------------------------ */

function colourIndex(p: Pick<Product, 'options'>): number {
  return p.options.findIndex((o) => /colou?r|màu|mau/i.test(o));
}

export function colourOf(p: Product, v: Variant | null = null): string | null {
  const i = colourIndex(p);
  if (i < 0) return null;
  return (v ?? p.variants[0])?.options[i] ?? null;
}

function sizeOf(p: Product, v: Variant): string | null {
  const i = sizeOptionIndex(p);
  return i < 0 ? null : (v.options[i] ?? null);
}

/** The style without its colour: "Off White Dot A-line Dress" → "dot a-line dress". */
function styleKey(p: Product): string {
  const colour = colourOf(p)?.toLowerCase() ?? '';
  const title = p.title.toLowerCase();
  return `${p.type.toLowerCase()}|${colour && title.startsWith(colour) ? title.slice(colour.length).trim() : title}`;
}

export interface SizeStock {
  variant_id: number;
  sku: string | null;
  size: string;
  count: number;
}

/** Pieces of each size on the shop floor (count of in_store tags), in the product's size order. */
export function stockHere(p: Product, catalog: Catalog): SizeStock[] {
  const tags = registry(catalog);
  const counts = new Map<number, number>();
  for (const t of tags.values()) if (t.product.id === p.id && t.status === 'in_store') counts.set(t.variant.id, (counts.get(t.variant.id) ?? 0) + 1);
  return p.variants.map((v) => ({ variant_id: v.id, sku: v.sku, size: sizeOf(p, v) ?? v.title, count: counts.get(v.id) ?? 0 }));
}

export interface KioskCard {
  handle: string;
  title: string;
  type: string;
  image: string | null;
  price: string;
  compare_at_price: string | null;
  available: boolean;
  colour: string | null;
  swatch: string | null;
}

function kioskCard(p: Product, fmt: string): KioskCard {
  const colour = colourOf(p);
  return {
    handle: p.handle,
    title: p.title,
    type: p.type,
    image: p.featured_image ? imgUrl(p.featured_image, 'large') : null,
    price: money(p.price, fmt),
    compare_at_price: p.compare_at_price > p.price ? money(p.compare_at_price, fmt) : null,
    available: p.available,
    colour,
    swatch: colour ? swatchColor(colour) : null,
  };
}

/** The same style in other colours. */
export function siblingsOf(p: Product, catalog: Catalog): Product[] {
  const key = styleKey(p);
  const own = colourOf(p)?.toLowerCase();
  const seen = new Set(own ? [own] : []);
  const out: Product[] = [];
  for (const q of catalog.products) {
    if (q.id === p.id || styleKey(q) !== key) continue;
    const c = colourOf(q)?.toLowerCase() ?? q.handle;
    if (seen.has(c)) continue;
    seen.add(c);
    out.push(q);
  }
  return out.slice(0, 6);
}

/** What to wear it with: a garment type → the types that complete the outfit. */
const PAIRS: Record<string, string[]> = {
  dress: ['jacket'],
  skirt: ['top', 'jacket'],
  top: ['skirt', 'leggings/tights', 'jacket'],
  jacket: ['dress', 'top', 'skirt'],
  'leggings/tights': ['top', 'jacket', 'dress'],
};
/** Garment types in the kiosk's language, for replies. */
const TYPE_NAMES: Record<string, Record<KioskLang, string>> = {
  dress: { vi: 'váy đầm', en: 'a dress' },
  skirt: { vi: 'chân váy', en: 'a skirt' },
  top: { vi: 'áo', en: 'a top' },
  jacket: { vi: 'áo khoác', en: 'a jacket' },
  'leggings/tights': { vi: 'quần legging', en: 'leggings' },
};
const typeName = (type: string, lang: KioskLang) => TYPE_NAMES[type.toLowerCase()]?.[lang] ?? type.toLowerCase();
const typeLabel = (type: string, lang: KioskLang) => {
  const name = TYPE_NAMES[type.toLowerCase()]?.[lang]?.replace(/^an? /, '');
  return name ? name.charAt(0).toUpperCase() + name.slice(1) : type;
};

const NEUTRAL = /\b(black|white|off white|beige|light beige|grey|light grey|navy|cream|đen|trắng|be|xám|kem)\b/i;

export function pairsFor(p: Product, catalog: Catalog, limit = 4): Product[] {
  const types = PAIRS[p.type.toLowerCase()] ?? [];
  const pool = catalog.products.filter((q) => q.id !== p.id && q.available && (types.length ? types.includes(q.type.toLowerCase()) : q.type !== p.type));
  // A patterned or bold piece goes with neutrals; a neutral one with anything. Mix the types, stable per product.
  const boldOwn = !NEUTRAL.test(colourOf(p) ?? '');
  const score = (q: Product) =>
    (types.indexOf(q.type.toLowerCase()) >= 0 ? 10 - types.indexOf(q.type.toLowerCase()) * 2 : 0) +
    (boldOwn && NEUTRAL.test(colourOf(q) ?? '') ? 4 : 0) +
    (((q.id * 31 + p.id) % 7) / 7);
  const ranked = pool.sort((a, b) => score(b) - score(a));
  const out: Product[] = [];
  const perType = new Map<string, number>();
  for (const q of ranked) {
    const t = q.type.toLowerCase();
    if ((perType.get(t) ?? 0) >= Math.ceil(limit / Math.max(types.length, 1))) continue;
    perType.set(t, (perType.get(t) ?? 0) + 1);
    out.push(q);
    if (out.length === limit) break;
  }
  return out;
}

const DETAIL_LABELS: Record<string, Record<KioskLang, string>> = {
  material: { vi: 'Chất liệu', en: 'Fabric' },
  pattern: { vi: 'Họa tiết', en: 'Pattern' },
  fit: { vi: 'Dáng', en: 'Fit' },
  length: { vi: 'Độ dài', en: 'Length' },
  sleeves: { vi: 'Tay áo', en: 'Sleeves' },
  neckline: { vi: 'Cổ áo', en: 'Neckline' },
  season: { vi: 'Mùa', en: 'Season' },
};

/** "Material: Chiffon" lines from the description's list. */
export function detailsOf(p: Product, lang: KioskLang): { key: string; label: string; value: string }[] {
  const out: { key: string; label: string; value: string }[] = [];
  for (const m of p.description.matchAll(/<li>\s*([^<:]+):\s*([^<]+)<\/li>/gi)) {
    const key = m[1].trim().toLowerCase();
    if (key === 'product code') continue;
    out.push({ key, label: DETAIL_LABELS[key]?.[lang] ?? m[1].trim(), value: m[2].trim() });
  }
  return out;
}

/** Care advice by fabric. The label sewn into the garment has the final word. */
const CARE: [RegExp, Record<KioskLang, string>][] = [
  [/silk|lụa/i, { vi: 'Giặt tay nước lạnh hoặc giặt khô, không vắt mạnh, phơi trong bóng râm.', en: 'Hand wash cold or dry clean; don’t wring; dry in the shade.' }],
  [/chiffon|tulle|voan/i, { vi: 'Giặt tay nước lạnh, cho vào túi giặt nếu giặt máy, ủi nhiệt thấp.', en: 'Hand wash cold (or use a laundry bag in the machine); iron on low.' }],
  [/velvet|nhung/i, { vi: 'Giặt khô hoặc giặt tay nhẹ, không ủi trực tiếp lên mặt nhung.', en: 'Dry clean or gentle hand wash; never iron the pile directly.' }],
  [/lace|ren/i, { vi: 'Giặt tay nhẹ, lộn trái, phơi phẳng để giữ form.', en: 'Gentle hand wash inside out; dry flat to keep the shape.' }],
  [/knit|len/i, { vi: 'Giặt tay hoặc chế độ len, phơi phẳng để không giãn.', en: 'Hand or wool-cycle wash; dry flat so it doesn’t stretch.' }],
  [/faux leather|leather|\bda\b/i, { vi: 'Lau bằng khăn ẩm, không giặt máy, tránh nhiệt cao.', en: 'Wipe with a damp cloth; don’t machine wash; keep away from heat.' }],
  [/cotton|melange|woven|linen/i, { vi: 'Giặt máy 30°C, lộn trái, ủi nhiệt vừa.', en: 'Machine wash at 30°C inside out; iron on medium.' }],
];

export function careFor(p: Product, lang: KioskLang): string | null {
  const material = detailsOf(p, 'en').find((d) => d.key === 'material')?.value ?? p.title;
  for (const [re, text] of CARE) if (re.test(material)) return text[lang];
  return null;
}

/* ------------------------------------------------------------------ */
/* What the kiosk screen shows                                         */
/* ------------------------------------------------------------------ */

export interface KioskProduct {
  handle: string;
  title: string;
  vendor: string;
  type: string;
  /** The garment type in the kiosk's language ("Váy đầm"). */
  type_label: string;
  url: string;
  images: string[];
  price: string;
  compare_at_price: string | null;
  colour: string | null;
  swatch: string | null;
  sizes: SizeStock[];
  online: boolean;
  summary: string;
  details: { key: string; label: string; value: string }[];
  care: string | null;
  siblings: KioskCard[];
  pairs: KioskCard[];
  qr: { url: string; svg: string };
}

export interface ScannedItem {
  epc: string;
  status: TagStatus;
  /** The piece on the tray. */
  held: { variant_id: number; sku: string | null; size: string | null; colour: string | null };
  product: KioskProduct;
}

async function qr(url: string): Promise<string> {
  return QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#111111', light: '#FFFFFF' } });
}

export async function kioskProduct(p: Product, catalog: Catalog, lang: KioskLang, origin: string, variantId: number | null = null): Promise<KioskProduct> {
  const fmt = catalog.shop.money_format;
  const colour = colourOf(p);
  const link = `${origin}${p.url}?${variantId ? `variant=${variantId}&` : ''}utm_source=kiosk`;
  return {
    handle: p.handle,
    title: p.title,
    vendor: p.vendor,
    type: p.type,
    type_label: typeLabel(p.type, lang),
    url: p.url,
    images: p.images.slice(0, 4).map((i) => imgUrl(i, '1024x1024')),
    price: money(p.price, fmt),
    compare_at_price: p.compare_at_price > p.price ? money(p.compare_at_price, fmt) : null,
    colour,
    swatch: colour ? swatchColor(colour) : null,
    sizes: stockHere(p, catalog),
    online: p.available,
    summary: p.summary,
    details: detailsOf(p, lang),
    care: careFor(p, lang),
    siblings: siblingsOf(p, catalog).map((q) => kioskCard(q, fmt)),
    pairs: pairsFor(p, catalog).map((q) => kioskCard(q, fmt)),
    qr: { url: link, svg: await qr(link) },
  };
}

/** Upper-case hex EPCs, deduplicated, at most `max`. */
export function cleanEpcs(list: unknown, max = 20): string[] {
  if (!Array.isArray(list)) return [];
  const out = new Set<string>();
  for (const item of list) {
    const raw = typeof item === 'string' ? item : item && typeof item === 'object' ? (item as { epc?: unknown }).epc : null;
    const epc = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
    if (EPC.test(epc)) out.add(epc);
    if (out.size >= max) break;
  }
  return [...out];
}

/** POST /api/kiosk/scan: EPCs on the tray → products. Sold tags show the product, never the sale. */
export async function lookupTags(epcs: string[], lang: KioskLang, origin: string): Promise<{ items: ScannedItem[]; unknown: string[] }> {
  const catalog = await getCatalog();
  const tags = registry(catalog);
  const items: ScannedItem[] = [];
  const unknown: string[] = [];
  for (const epc of epcs) {
    const tag = tags.get(epc);
    if (!tag) {
      unknown.push(epc);
      continue;
    }
    items.push({
      epc,
      status: tag.status,
      held: { variant_id: tag.variant.id, sku: tag.variant.sku, size: sizeOf(tag.product, tag.variant), colour: colourOf(tag.product, tag.variant) },
      product: await kioskProduct(tag.product, catalog, lang, origin, tag.variant.id),
    });
  }
  return { items, unknown };
}

/** The simulator's list (spec § 4.2): every product, one tag per size, plus a sold one. */
export async function simulatorCatalogue() {
  const catalog = await getCatalog();
  return catalog.products.map((p) => ({
    handle: p.handle,
    title: p.title,
    sku: p.variants[0]?.sku?.replace(/-[^-]+$/, '') ?? '',
    image: p.featured_image ? imgUrl(p.featured_image, 'small') : null,
    sizes: p.variants.map((v) => ({
      size: sizeOf(p, v) ?? v.title,
      sku: v.sku,
      epc: v.inventory_quantity > 0 ? demoEpc(v.id, 1) : null,
      sold: demoEpc(v.id, 0),
    })),
  }));
}

/* ------------------------------------------------------------------ */
/* The assistant on the kiosk (spec § 6.2)                             */
/* ------------------------------------------------------------------ */

/** What the kiosk sends with each chat message. */
export interface KioskChat {
  /** Handles of the products on the tray. */
  scanned: string[];
  /** The product on screen (scanned, or tapped in "Wear it with"). */
  viewing: string | null;
  lang: KioskLang;
}

export function parseKioskChat(value: unknown): KioskChat | null {
  let v = value;
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      return null;
    }
  }
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const handle = (h: unknown) => (typeof h === 'string' && /^[a-z0-9-]{1,200}$/.test(h) ? h : null);
  const scanned = Array.isArray(o.scanned) ? o.scanned.map(handle).filter((h): h is string => !!h).slice(0, 4) : [];
  return { scanned, viewing: handle(o.viewing), lang: o.lang === 'en' ? 'en' : 'vi' };
}

const RE = {
  rfid: /rfid|cắt thẻ|cắt tem|cắt mác|tháo thẻ|\bcut\b.*\btag|\btag\b.*\bcut|removed? the tag/,
  policy: /đổi trả|đổi hàng|trả hàng|trả lại|đổi size|hoàn tiền|bảo hành|\breturns?\b|\bexchange|\brefund|warranty/,
  sizeAdvice: /mặc size|size nào (thì )?vừa|vừa size|size của (tôi|mình|em)|tôi mặc size|mình mặc size|(which|what) size|my size|size am i|fit me|chọn size/,
  stock: /còn size|size nào còn|còn hàng|còn không|còn bao nhiêu|hết hàng|hết size|in stock|available|sizes? (are )?left|any left|sold out|have (it|this|one) in/,
  colours: /màu khác|màu nào|có màu|những màu|màu (đen|trắng|đỏ|xanh|be|xám|hồng|nâu|vàng|tím)|other colou?rs?|which colou?rs?|another colou?r|come in|colou?r options|\bin (black|white|red|blue|beige|grey|gray|pink|green|navy|brown|yellow|purple)\b/,
  pair: /phối|mặc với|mặc cùng|đi với|kết hợp|hợp với|go(es)? with|wear (it |this )?with|\bpair|\bmatch|style (it|this)|complete the (look|outfit)/,
  material: /chất liệu|vải|giặt|\bủi\b|bảo quản|material|fabric|made of|\bwash|\bcare\b|\biron/,
  price: /giá|bao nhiêu tiền|giảm giá|khuyến mãi|\bsale\b|price|how much|discount|cost/,
};
const PRONOUN = /\b(this|it|this one|these|that one)\b|cái này|món này|áo này|váy này|đầm này|quần này|chân váy này|mẫu này|bộ này/;

/** Policy for in-store purchases, from the store handbook (data/knowledge/so_tay_chinh_sach_moda_store.md § 2–3). */
const POLICY: Record<'returns' | 'rfid', Record<KioskLang, string>> = {
  returns: {
    vi: 'Mua tại cửa hàng: hàng nguyên giá được đổi hoặc trả trong 30 ngày; hàng giảm giá dưới 50% chỉ được đổi trong 14 ngày; hàng giảm từ 50% không áp dụng đổi trả (trừ lỗi nhà sản xuất, bảo hành 90 ngày). Sản phẩm cần chưa mặc, chưa giặt, còn nguyên tem mác và thẻ RFID, kèm hóa đơn hoặc số điện thoại thành viên.',
    en: 'Bought in store: full-price items can be exchanged or refunded within 30 days; items under 50% off can be exchanged within 14 days; items 50% off or more can’t be returned (except manufacturing faults, covered for 90 days). Items must be unworn and unwashed, with the label and RFID tag still on, plus the receipt or your member phone number.',
  },
  rfid: {
    vi: 'Sau khi cắt thẻ RFID, sản phẩm không còn được đổi trả vì đổi ý hay không vừa size — nhưng vẫn được bảo hành 90 ngày nếu có lỗi từ nhà sản xuất (chỉ cần hóa đơn hoặc số điện thoại thành viên). Bạn nên giữ thẻ tới khi chắc chắn giữ sản phẩm nhé.',
    en: 'Once the RFID tag is cut off, the item can no longer be returned for a change of mind or the wrong size — but manufacturing faults are still covered for 90 days (just bring the receipt or your member phone number). Keep the tag on until you’re sure you’re keeping it.',
  },
};

const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));

/**
 * Answers the questions a shopper asks about the item in their hands, in the
 * kiosk's language: stock here, other colours, what to wear it with, fabric
 * and care, price, the size finder, and the in-store returns / RFID policy.
 * Anything else returns null and goes to the normal assistant.
 */
export async function kioskAnswer(text: string, chat: KioskChat, card: (p: Product) => AssistantCard): Promise<AssistantReply | null> {
  const catalog = await getCatalog();
  const lang = chat.lang;
  const s = KIOSK_STRINGS[lang];
  const handle = chat.viewing ?? chat.scanned[0] ?? null;
  const p = handle ? catalog.products.find((x) => x.handle === handle) ?? null : null;
  const followups = (skip: string) =>
    (['prompt.pair', 'prompt.stock', 'prompt.colours', 'prompt.material'] as const).filter((k) => k !== skip).slice(0, 3).map((k) => s[k]);
  const reply = (r: Partial<AssistantReply> & { reply: string }): AssistantReply => ({
    products: [],
    links: [],
    followups: [],
    source: 'store',
    turn: null,
    notice: null,
    tools: [],
    ...r,
  });
  const vi = lang === 'vi';

  if (RE.rfid.test(text)) return reply({ reply: POLICY.rfid[lang], followups: [s['prompt.returns']] });
  if (RE.policy.test(text)) return reply({ reply: POLICY.returns[lang], followups: p ? followups('') : [] });
  if (!p) return null;

  if (RE.sizeAdvice.test(text)) {
    return reply({
      reply: vi
        ? `Mình sẽ tính size ${p.title} theo bảng size của MODA — bạn chỉ cần nhập chiều cao và cân nặng.`
        : `I’ll work out your size in the ${p.title} from MODA’s size chart — just enter your height and weight.`,
      tools: ['size'],
      followups: [s['prompt.stock']],
    });
  }

  if (RE.colours.test(text)) {
    const sib = siblingsOf(p, catalog);
    const colour = colourOf(p) ?? '';
    if (sib.length) {
      const names = sib.map((q) => colourOf(q)).filter(Boolean).join(', ');
      return reply({
        reply: vi ? `Kiểu này còn có màu: ${names}. Chạm vào một mẫu để xem size còn hàng.` : `This style also comes in: ${names}. Tap one to see the sizes in stock.`,
        products: sib.slice(0, 4).map(card),
        followups: followups('prompt.colours'),
      });
    }
    return reply({
      reply: vi ? `Kiểu này tại MODA chỉ có màu ${colour}. Bạn có thể thử hỏi "món này phối với gì?".` : `At MODA this style only comes in ${colour}. Try asking "what goes with this?".`,
      followups: followups('prompt.colours'),
    });
  }

  if (RE.stock.test(text)) {
    const sizes = stockHere(p, catalog);
    const have = sizes.filter((x) => x.count > 0);
    const out = sizes.filter((x) => x.count === 0);
    const asked = text.match(/\b(xxs|xs|s|m|l|xl|xxl|xxxl)\b/i)?.[1]?.toUpperCase();
    const one = asked ? sizes.find((x) => x.size.toUpperCase() === asked) : null;
    let r: string;
    if (one) {
      r = one.count > 0 ? fill(s['product.sizeOkHint'], { size: one.size, n: one.count }) : fill(s['product.sizeOutHint'], { size: one.size });
    } else if (!have.length) {
      r = vi ? `${p.title} đã hết tại cửa hàng.` : `The ${p.title} is sold out in this store.`;
    } else {
      const list = have.map((x) => `${x.size} (${x.count})`).join(', ');
      r = vi ? `Tại cửa hàng, ${p.title} còn: ${list}.` : `In this store, the ${p.title} has: ${list}.`;
      if (out.length) r += vi ? ` Hết: ${out.map((x) => x.size).join(', ')}.` : ` Sold out: ${out.map((x) => x.size).join(', ')}.`;
    }
    r += ` ${s['product.online']}: ${p.available ? s['product.onlineYes'] : s['product.onlineNo']}.`;
    return reply({ reply: r, followups: followups('prompt.stock'), tools: ['size'] });
  }

  if (RE.pair.test(text)) {
    const picks = pairsFor(p, catalog);
    if (!picks.length) return null;
    const colour = colourOf(p);
    const neutral = NEUTRAL.test(colour ?? '');
    return reply({
      reply: vi
        ? `Gợi ý phối với ${p.title}: ${[...new Set(picks.map((q) => typeName(q.type, lang)))].join(', ')}. ${neutral ? 'Màu trung tính nên phối được với hầu hết mọi màu.' : 'Món này đã nổi bật, nên đi cùng màu trung tính như đen, trắng hoặc be.'}`
        : `To wear with the ${p.title}: ${[...new Set(picks.map((q) => typeName(q.type, lang)))].join(' or ')}. ${neutral ? 'A neutral colour like this goes with almost anything.' : 'It’s a statement piece, so keep the rest neutral — black, white or beige.'}`,
      products: picks.map(card),
      followups: followups('prompt.pair'),
    });
  }

  if (RE.material.test(text)) {
    const details = detailsOf(p, lang);
    const care = careFor(p, lang);
    const facts = details.map((d) => `${d.label}: ${d.value}`).join(' · ');
    return reply({
      reply: [facts || p.summary, care ? (vi ? `Bảo quản: ${care}` : `Care: ${care}`) : null, vi ? 'Hướng dẫn trên tem mác là chính xác nhất.' : 'The care label inside has the final word.']
        .filter(Boolean)
        .join('\n'),
      followups: followups('prompt.material'),
    });
  }

  if (RE.price.test(text)) {
    const fmt = catalog.shop.money_format;
    const sale = p.compare_at_price > p.price;
    return reply({
      reply: vi
        ? `${p.title}: ${money(p.price, fmt)}${sale ? ` (giảm từ ${money(p.compare_at_price, fmt)})` : ''}.`
        : `${p.title}: ${money(p.price, fmt)}${sale ? ` (was ${money(p.compare_at_price, fmt)})` : ''}.`,
      followups: followups(''),
    });
  }

  return null;
}

/** "Does this come in…" → the product's title added, so the general assistant knows what "this" is. */
export async function kioskRewrite(message: string, chat: KioskChat): Promise<string> {
  const handle = chat.viewing ?? chat.scanned[0];
  if (!handle || !PRONOUN.test(message.toLowerCase())) return message;
  const p = (await getCatalog()).products.find((x) => x.handle === handle);
  return p ? `${message} (${p.title})` : message;
}
