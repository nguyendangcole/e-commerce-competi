import 'server-only';
import type { Product, Settings } from './types';
import { getCatalog } from './data/catalog';
import { handleize, imgUrl, money } from './liquid';
import { isSeason, PALETTES, productFit, type Season } from './colour-season';
import { parseSizeTable, sizeGuideHtml, sizeGuideKind, sizeOptionIndex, type SizeKind } from './size-guide';
import { kioskAnswer, kioskRewrite, type KioskChat } from './kiosk';
import { llm } from './llm';
import {
  CHAT_LINKS,
  catalogLine,
  colourVi,
  isVietnamese,
  shopFacts,
  VI_MY_COLOURS,
  viIntent,
  viQuery,
  viStoreReply,
  writeShopChat,
  type ShopSettings,
} from './shop-chat';
import type { Catalog } from './types';

/**
 * The shopping assistant behind the chat (public/assistant.js, POST /api/assistant).
 * The UX it serves is specified in docs/ASSISTANT-UX.md.
 *
 * The LLM (lib/llm, lib/shop-chat.ts) writes the reply from this store's own
 * data: its catalogue, settings and size guides. Without it, or when its answer
 * fails the checks, built-in rules answer store questions (shipping, returns,
 * sizing, orders, codes) and recommend products from the catalogue.
 *
 * Product cards always come from this store's catalogue, so every card links
 * to a real product page and can be added to the cart.
 *
 * Multi-turn: every product reply carries a
 * `turn` (what was asked for and what was shown). The client sends it back
 * with the next message, and follow-ups such as "cheaper", "in black",
 * "show more" or "like the second one" are resolved here into a complete
 * request. No conversation is stored on the server.
 *
 * Style profile (docs/ASSISTANT-WORKSPACE.md § 4.3): the client sends the
 * shopper's colour season and sizes with every message. They rank products
 * (never filter them), except "in my colours", which filters by the season's
 * palette. Replies can offer tools (size finder, order tracking …) as chips.
 */

export interface AssistantCard {
  product_id: number;
  title: string;
  url: string;
  image: string | null;
  vendor: string;
  price: string;
  compare_at_price: string | null;
  available: boolean;
  /** Set when the product has a single variant, so the card can add it straight to the cart. */
  variant_id: number | null;
  /** A short line under the title, e.g. "In Navy" for the colour that suits the shopper's season. */
  note: string | null;
}

/** Tools the client can start from a chip (public/assistant-tools.js). */
export type ToolName = 'colour' | 'size' | 'order' | 'request' | 'contact' | 'verify';

/** The shopper's style profile, as sent by the client (checked field by field). */
export interface Profile {
  season: Season | null;
  sizes: Partial<Record<SizeKind, string>>;
  fit: 'fitted' | 'regular' | 'relaxed' | null;
}

export interface AssistantLink {
  label: string;
  url: string;
}

/** What a product reply was about, echoed back by the client with the next message. */
export interface Turn {
  categories: string[];
  occasion: string[];
  colors: string[];
  sizes: string[];
  gender: 'mens' | 'womens' | null;
  attributes: string[];
  /** Price ceiling, VND. */
  ceiling: number | null;
  words: string[];
  /** Every product shown for this request so far ("show more" skips them). */
  shown: number[];
  /** The last reply's cards, in order ("the second one"). */
  cards: number[];
  /** Cheapest of the last reply's cards, VND ("cheaper"). */
  cheapest: number | null;
  /** "In my colours": products are filtered by this season's palette. */
  season: Season | null;
}

export interface AssistantReply {
  reply: string;
  products: AssistantCard[];
  links: AssistantLink[];
  /** Short follow-up prompts shown as chips under the reply. */
  followups: string[];
  source: 'ai' | 'store';
  turn: Turn | null;
  /** A one-line system note shown above the reply, e.g. "Theo tông màu của bạn · Mùa thu". */
  notice: string | null;
  /** Tools offered as chips under the reply. */
  tools: ToolName[];
  /** Rich parts drawn by public/assistant-tools.js (registerBlock), e.g. the verdict of a message check. */
  blocks?: { type: string; data: unknown }[];
  /** false: a block shows the text itself, so the chat draws no bubble for it. */
  bubble?: boolean;
}

export interface HistoryItem {
  role: 'user' | 'bot';
  text: string;
  turn?: Turn | null;
}

export interface AssistantInput {
  message: string;
  history?: HistoryItem[];
  /** URL of a card the shopper asked for "similar to". */
  similar?: string | null;
  profile?: Profile | null;
  /** Sent by the in-store kiosk: the products on its tray and the screen's language. */
  kiosk?: KioskChat | null;
}

const SIZE_VALUE = /^(xxs|xs|s|m|l|xl|xxl|xxxl|\d{2})$/i;

/** The profile the client sent, or null; unknown fields and values are dropped. */
export function parseProfile(value: unknown): Profile | null {
  let v = value;
  if (typeof value === 'string') {
    try {
      v = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const sizes: Profile['sizes'] = {};
  const raw = o.sizes && typeof o.sizes === 'object' ? (o.sizes as Record<string, unknown>) : {};
  for (const kind of ['tops', 'bottoms', 'shoes'] as const) {
    const size = raw[kind];
    if (typeof size === 'string' && SIZE_VALUE.test(size.trim())) sizes[kind] = size.trim().toUpperCase();
  }
  const fit = o.fit === 'fitted' || o.fit === 'regular' || o.fit === 'relaxed' ? o.fit : null;
  const season = isSeason(o.season) ? o.season : null;
  if (!season && !fit && !Object.keys(sizes).length) return null;
  return { season, sizes, fit };
}

const MAX_CARDS = 4;

export async function answer(input: AssistantInput): Promise<AssistantReply> {
  const catalog = await getCatalog();
  const ctx: Ctx = { products: catalog.products, fmt: catalog.shop.money_format, profile: input.profile ?? null };
  const prev = lastTurn(input.history);

  // The kiosk answers questions about the item on its tray first; "this" in anything else becomes the item's title.
  if (input.kiosk && input.message.trim()) {
    const own = await kioskAnswer(input.message.trim().toLowerCase().normalize('NFC'), input.kiosk, (p) => toCard(p, ctx.fmt));
    if (own) return own;
  }
  const message = input.kiosk ? await kioskRewrite(input.message.trim(), input.kiosk) : input.message.trim();
  const text = message.toLowerCase().normalize('NFC');

  if (input.similar) {
    const anchor = ctx.products.find((p) => p.url === input.similar);
    if (anchor) return productAnswer(similarTo(anchor, prev), message, ctx);
  }

  const vi = isVietnamese(message);
  if (MY_COLOURS.test(text) || VI_MY_COLOURS.test(text)) {
    const season = ctx.profile?.season;
    if (!season) return noSeasonAnswer();
    const rest = text.replace(MY_COLOURS, ' ').replace(VI_MY_COLOURS, ' ');
    const r = resolve(vi ? viQuery(rest) : rest, null, ctx.products);
    r.req.season = season;
    r.req.colors = [];
    return productAnswer(r, message, ctx, vi ? 'vi' : 'en');
  }

  // "Chào shop", "cảm ơn nha": answered at once, no need to wait for the LLM.
  const quick = vi ? viIntent(message) : null;
  if (quick === 'greeting' || quick === 'thanks') {
    const r = viStoreReply(quick, shopSettingsOf(catalog));
    return { reply: r.reply, products: [], links: [], followups: quick === 'greeting' ? ['Đồ đi làm cho nữ', 'Phí ship bao nhiêu?', 'Đổi trả thế nào?'] : [], source: 'store', turn: null, notice: null, tools: [] };
  }

  // Built-in: the LLM writes the reply from the shop's own data (lib/shop-chat.ts) …
  const chat = await chatAnswer(message, input.history, catalog, ctx);
  if (chat) return chat;
  // … and without it, fixed replies: Vietnamese for a Vietnamese message.
  if (vi) {
    const intent = viIntent(message);
    if (intent !== 'products') {
      const r = viStoreReply(intent, shopSettingsOf(catalog));
      return { reply: r.reply, products: [], links: r.links.map((l) => CHAT_LINKS[l]), followups: [], source: 'store', turn: null, notice: null, tools: r.tools };
    }
    return productAnswer(resolve(viQuery(message), prev, ctx.products), message, ctx, 'vi');
  }

  const store = storeAnswer(text, catalog.settings, ctx.fmt, catalog.shop.phone, catalog.shop.email);
  if (store) return store;
  return productAnswer(resolve(text, prev, ctx.products), message, ctx);
}

/** Products in a season's colours, for the colour match result (built-in rules, no LLM). */
export async function seasonPicks(season: Season, gender: 'mens' | 'womens' | null, profile: Profile | null): Promise<AssistantReply> {
  const catalog = await getCatalog();
  const ctx: Ctx = { products: catalog.products, fmt: catalog.shop.money_format, profile };
  const r = resolve('', null, ctx.products);
  r.req.season = season;
  r.req.gender = gender;
  const reply = await productAnswer(r, '', ctx, 'vi');
  if (reply.products.length) reply.followups = ['Đầm hợp màu của mình', 'Áo hợp màu của mình', ...reply.followups].slice(0, 4);
  return reply;
}

// ---------------------------------------------------------------------------
// The LLM conversation (lib/shop-chat.ts)
// ---------------------------------------------------------------------------

/** Above this many products the prompt gets the closest matches only. */
const CHAT_MAX_PRODUCTS = 40;

const plainText = (html: string) => html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|li|h\d|tr)>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/[ \t]+/g, ' ').replace(/\n\s*/g, '\n').trim();

/** The settings both the LLM and the fixed Vietnamese replies read. */
function shopSettingsOf(catalog: Catalog): ShopSettings {
  const s = catalog.settings;
  const fmt = catalog.shop.money_format;
  const threshold = Number(s.free_shipping_threshold) || 0;
  const returnsPage = catalog.pages.find((p) => p.handle === 'returns-policy');
  return {
    shopName: catalog.shop.name || 'shop',
    phone: String(s.footer_hotline || catalog.shop.phone || ''),
    email: String(s.footer_email || catalog.shop.email || ''),
    address: String(s.footer_address || catalog.shop.address || ''),
    shippingText: lines(s.pdp_shipping_text),
    freeShipping: threshold ? money(threshold * 100, fmt) : null,
    shippingFee: money(30_000 * 100, fmt),
    returnsText: returnsPage ? plainText(String(returnsPage.content ?? '')) : '',
    bankDetails: String(s.checkout_bank_details ?? ''),
    promos: [s.announcement_text_1, s.announcement_text_2].map((t) => String(t ?? '').trim()).filter(Boolean),
  };
}

const MEASURE_VI: Record<string, [string, string]> = {
  chest: ['ngực', 'cm'],
  waist: ['eo', 'cm'],
  hips: ['hông', 'cm'],
  height: ['cao', 'cm'],
  weight: ['nặng', 'kg'],
  foot: ['dài bàn chân', 'cm'],
};

/** The website's size guides as text: "Áo · S: ngực 84–88 cm, eo 68–72 cm, cao 160–168 cm, nặng 50–58 kg". */
function sizeGuideLines(settings: Catalog['settings']): string[] {
  const kinds: [Parameters<typeof sizeGuideHtml>[0], string][] = [
    ['tops', 'Áo, đầm, áo khoác'],
    ['bottoms', 'Quần, chân váy'],
    ['shoes', 'Giày (size EU)'],
  ];
  const out: string[] = [];
  for (const [kind, label] of kinds) {
    for (const row of parseSizeTable(sizeGuideHtml(kind, settings))) {
      const parts = Object.entries(row.ranges).map(([m, [lo, hi]]) => {
        const [name, unit] = MEASURE_VI[m] ?? [m, ''];
        return `${name} ${lo}–${hi} ${unit}`.trim();
      });
      if (parts.length) out.push(`${label} · ${row.size}: ${parts.join(', ')}`);
    }
  }
  return out;
}

function profileText(profile: Profile | null): string | null {
  if (!profile) return null;
  const parts: string[] = [];
  const names: Record<string, string> = { tops: 'áo', bottoms: 'quần', shoes: 'giày' };
  for (const [kind, size] of Object.entries(profile.sizes)) if (size) parts.push(`size ${names[kind] ?? kind} ${size}`);
  if (profile.fit) parts.push(`thích mặc ${({ fitted: 'ôm', regular: 'vừa người', relaxed: 'rộng' } as const)[profile.fit]}`);
  if (profile.season) parts.push(`tông màu ${PALETTES[profile.season].name}`);
  return parts.length ? parts.join('; ') : null;
}

/** The products the LLM chooses from: the whole catalogue when it is small, else the closest matches and the last cards. */
function chatProducts(message: string, prev: Turn | null, products: Product[]): Product[] {
  const live = products.filter((p) => p.published !== false);
  if (live.length <= CHAT_MAX_PRODUCTS) return live;
  const r = resolve(isVietnamese(message) ? viQuery(message) : message.toLowerCase(), prev, live);
  const picked = recommend(live, r.req).products.slice(0, CHAT_MAX_PRODUCTS - 8);
  const last = (prev?.cards ?? []).map((id) => live.find((p) => p.id === id)).filter((p): p is Product => !!p);
  const best = live.filter(isBest).slice(0, 8);
  return [...new Map([...last, ...picked, ...best].map((p) => [p.id, p])).values()].slice(0, CHAT_MAX_PRODUCTS);
}

async function chatAnswer(message: string, history: HistoryItem[] | undefined, catalog: Catalog, ctx: Ctx): Promise<AssistantReply | null> {
  const ai = llm();
  if (!ai.configured || !message) return null;
  const prev = lastTurn(history);
  const pool = chatProducts(message, prev, ctx.products);
  const r = await writeShopChat(
    {
      shopName: catalog.shop.name || 'shop',
      message,
      history: (history ?? []).map((h) => ({ role: h.role, text: h.text, cards: h.turn?.cards ?? [] })),
      products: pool.map((p) => ({ id: p.id, line: catalogLine(p, (amount) => money(amount, ctx.fmt)) })),
      facts: shopFacts(shopSettingsOf(catalog)),
      sizeGuide: sizeGuideLines(catalog.settings),
      profile: profileText(ctx.profile),
    },
    { llm: ai, onFallback: (why) => console.warn('[assistant] fixed reply instead of the LLM:', why) },
  );
  if (!r) return null;
  const byId = new Map(pool.map((p) => [p.id, p]));
  const shown = r.productIds.map((id) => byId.get(id)).filter((p): p is Product => !!p);
  const ids = shown.map((p) => p.id);
  const season = ctx.profile?.season ?? null;
  return {
    reply: r.reply,
    products: shown.map((p) => toCard(p, ctx.fmt, seasonNote(p, season))),
    links: r.links.map((l) => CHAT_LINKS[l]),
    followups: r.followups,
    source: 'ai',
    turn: shown.length
      ? {
          categories: [...new Set(shown.map((p) => handleize(p.type)).filter(Boolean))],
          occasion: [],
          colors: [],
          sizes: [],
          gender: null,
          attributes: [],
          ceiling: null,
          words: [],
          shown: [...new Set([...(prev?.shown ?? []), ...ids])],
          cards: ids,
          cheapest: Math.min(...shown.map((p) => p.price / 100)),
          season: null,
        }
      : null,
    notice: null,
    tools: r.tools,
  };
}

interface Ctx {
  products: Product[];
  fmt: string;
  profile: Profile | null;
}

/** "in my colours", "colours that suit me", "what colours flatter me" … */
const MY_COLOURS = /\b(?:in |for )?my colou?rs?\b|\bcolou?rs? (?:that |which )?(?:suits?|flatters?|looks? good on) me\b|\bwhat colou?rs? (?:suits?|flatters?|should i wear)\b/;

function noSeasonAnswer(): AssistantReply {
  return {
    reply: 'Mình chưa biết tông màu của bạn. Bạn bấm "Tìm màu hợp da" bên dưới, chụp nhanh một tấm selfie (ảnh chỉ nằm trên máy bạn) hoặc trả lời 4 câu hỏi, mất chừng một phút, rồi mình chọn đồ theo màu tôn da cho nha.',
    products: [],
    links: [],
    followups: [],
    source: 'store',
    turn: null,
    notice: null,
    tools: ['colour'],
  };
}

// ---------------------------------------------------------------------------
// Built-in assistant
// ---------------------------------------------------------------------------

type Intent = 'greeting' | 'thanks' | 'shipping' | 'returns' | 'size' | 'order' | 'discount' | 'contact' | 'payment' | 'products';

const INTENTS: [Intent, RegExp][] = [
  ['thanks', /^(thanks?|thank you|thx|cheers|great|perfect|ok(ay)?)\b/],
  ['greeting', /^(hi|hello|hey|good (morning|afternoon|evening)|xin chao|chao)\b/],
  ['returns', /\b(return|returns|exchange|refund|send (it )?back)\b/],
  ['shipping', /\b(ship|shipping|deliver|delivery|arrive|courier)\b/],
  ['size', /\b((what|which) size|size guide|size chart|sizing|measurements?|measure|too (big|small)|true to size|runs? (big|small))\b/],
  ['order', /\b(my order|order status|track|tracking|where is my|cancel)\b/],
  ['discount', /\b(discount|coupon|promo|code|voucher|deal|deals)\b/],
  ['payment', /\b(pay|payment|cod|cash on delivery|bank transfer|card)\b/],
  ['contact', /\b(contact|phone|call|hotline|email|human|agent|someone|zalo|messenger|support)\b/],
];

/** Everyday words that say nothing about the product being asked for. */
const STOPWORDS = new Set(
  'a an the i im me my we you your to for of and or with in on at is are be do does can could would should want need looking look find show give get got have has any some something anything item items piece pieces please pls what which that this these those it its style styles recommend suggest ideas idea outfit outfits wear wearing buy shop there here more other like love nice good best new under below less than over above around about max maximum budget price priced cost vnd dong k size sizes in color colour'.split(' ')
);

/** Words → the product categories (plain tags / product types) that answer them. */
const CATEGORY_SYNONYMS: Record<string, string[]> = {
  shirt: ['shirt', 'top'], shirts: ['shirt', 'top'], top: ['top', 't-shirt', 'shirt', 'sweater'], tops: ['top', 't-shirt', 'shirt', 'sweater'], tee: ['t-shirt'], tees: ['t-shirt'], tshirt: ['t-shirt'],
  blouse: ['shirt', 'top'], knit: ['sweater'], knitwear: ['sweater'], jumper: ['sweater'], pullover: ['sweater'],
  jacket: ['jacket', 'blazer', 'coat', 'outerwear'], jackets: ['jacket', 'blazer', 'coat', 'outerwear'], trench: ['coat', 'outerwear'], suit: ['blazer', 'trousers'],
  pants: ['trousers', 'jeans'], trouser: ['trousers'], slacks: ['trousers'], denim: ['jeans'], bottoms: ['trousers', 'jeans', 'skirt', 'leggings-tights'],
  leggings: ['leggings-tights'], legging: ['leggings-tights'], tights: ['leggings-tights'],
  gown: ['dress'], frock: ['dress'], shoe: ['shoes'], sneaker: ['shoes'], sneakers: ['shoes'], loafer: ['shoes'], loafers: ['shoes'], footwear: ['shoes'],
  handbag: ['bag'], tote: ['bag'], purse: ['bag'], bags: ['bag'], accessories: ['bag', 'shoes'], accessory: ['bag', 'shoes'],
};

/** Occasions → categories that suit them (a preference, like a category). */
const OCCASIONS: Record<string, string[]> = {
  office: ['blazer', 'jacket', 'shirt', 'top', 'trousers', 'dress'], work: ['blazer', 'jacket', 'shirt', 'top', 'trousers', 'dress'], meeting: ['blazer', 'jacket', 'shirt', 'trousers'],
  interview: ['blazer', 'jacket', 'shirt', 'trousers'], formal: ['blazer', 'jacket', 'dress', 'trousers'], business: ['blazer', 'jacket', 'shirt', 'trousers'],
  party: ['dress', 'skirt'], date: ['dress', 'skirt'], evening: ['dress'], wedding: ['dress'], dinner: ['dress', 'shirt'],
  casual: ['t-shirt', 'top', 'jeans', 'shoes', 'sweater'], weekend: ['t-shirt', 'top', 'jeans', 'shoes', 'sweater'], everyday: ['t-shirt', 'top', 'jeans', 'sweater'],
  summer: ['t-shirt', 'top', 'dress', 'skirt'], beach: ['dress', 't-shirt'], holiday: ['dress', 't-shirt', 'bag'], travel: ['t-shirt', 'jeans', 'bag', 'shoes'],
  winter: ['coat', 'jacket', 'outerwear', 'sweater'], cold: ['coat', 'jacket', 'outerwear', 'sweater'], warm: ['coat', 'jacket', 'outerwear', 'sweater'],
  autumn: ['coat', 'jacket', 'outerwear', 'sweater', 'blazer'], fall: ['coat', 'jacket', 'outerwear', 'sweater', 'blazer'], rain: ['coat', 'jacket', 'outerwear'],
  gift: ['bag', 'sweater', 'shirt'],
};

const MENS = new Set(['men', 'man', 'mens', 'male', 'guy', 'guys', 'him', 'his', 'husband', 'boyfriend']);
const WOMENS = new Set(['women', 'woman', 'womens', 'female', 'ladies', 'lady', 'her', 'wife', 'girlfriend']);
/** Colour words a shopper may ask for even when nothing in stock has them. */
const COLOR_WORDS = new Set('black white cream ivory beige camel brown tan khaki olive green navy blue denim gray grey charcoal red burgundy wine pink blush purple lilac yellow mustard orange gold silver'.split(' '));
const SIZES = new Set(['xs', 's', 'm', 'l', 'xl', 'xxl', '38', '39', '40', '41', '42']);

function detectIntent(text: string): Intent {
  for (const [intent, re] of INTENTS) if (re.test(text)) return intent;
  return 'products';
}

/** "under 800k", "below 1.5m", "< 500,000", "max 600000" → a price ceiling in VND. */
function priceCeiling(text: string): number | null {
  const m = text.match(/(?:under|below|less than|max(?:imum)?|up to|<|budget(?: of| is)?)\s*([\d.,]+)\s*(k|m|million|tr|trieu|vnd|₫|d|dong)?\b/);
  if (!m) return null;
  let n = Number(m[1].replace(/[.,](?=\d{3}\b)/g, '').replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0) return null;
  const unit = m[2] ?? '';
  if (unit === 'k') n *= 1_000;
  else if (['m', 'million', 'tr', 'trieu'].includes(unit)) n *= 1_000_000;
  else if (n < 10_000) n *= 1_000; // "under 800" almost always means 800k
  return n;
}

const isBest = (p: Product) => p.tags.some((t) => t.toLowerCase() === 'best-seller');
const categoriesOf = (p: Product) =>
  new Set([handleize(p.type), ...p.tags.filter((t) => !/^(size|color|colour|brand|mau)-/i.test(t) && !['new', 'best-seller'].includes(t.toLowerCase())).map(handleize)]);
/** Vietnamese colour values in the catalogue ("Đen", "Xanh navy") → the English words the rules and viQuery use. */
const COLOUR_EN: Record<string, string> = {
  den: 'black', trang: 'white', kem: 'cream', be: 'beige', vang: 'yellow', 'xanh-navy': 'navy', 'xanh-than': 'navy', xam: 'gray', 'xanh-denim': 'denim',
  nau: 'brown', 'nau-camel': 'camel', 'xam-than': 'charcoal', 'xam-dam': 'charcoal', do: 'red', hong: 'pink', xanh: 'blue', 'xanh-duong': 'blue',
  'xanh-la': 'green', 'xanh-reu': 'olive', tim: 'purple', cam: 'orange', bac: 'silver', 'trang-nga': 'ivory',
};
const colorsOf = (p: Product) => new Set(p.variants.flatMap((v) => v.options.map(handleize)).flatMap((c) => (COLOUR_EN[c] ? [c, COLOUR_EN[c]] : [c])));
const wordsOf = (p: Product) => new Set(handleize(`${p.title} ${p.vendor} ${p.summary}`).split('-'));
const isMens = (p: Product) => p.collection_handles.includes('mens') || /\bmen'?s\b/i.test(p.title);

interface Request {
  categories: string[];
  occasion: string[];
  colors: string[];
  sizes: string[];
  gender: 'mens' | 'womens' | null;
  attributes: string[];
  ceiling: number | null;
  words: string[];
  season: Season | null;
}

function parse(text: string, products: Product[]): Request {
  const allCategories = new Set(products.flatMap((p) => [...categoriesOf(p)]));
  const allColors = new Set(products.flatMap((p) => [...colorsOf(p)]));
  const singular = (w: string) => (allCategories.has(w) ? w : allCategories.has(w.replace(/(es|s)$/, '')) ? w.replace(/(es|s)$/, '') : w.replace(/s$/, ''));

  const ceiling = priceCeiling(text);
  const cleaned = text.replace(/t[- ]?shirts?/g, ' tee ').replace(/(under|below|less than|max(imum)?|up to|<|budget( of| is)?)\s*[\d.,]+\s*(k|m|million|tr|trieu|vnd|₫|d|dong)?\b/g, ' ');
  const words = handleize(cleaned).split('-').filter(Boolean);
  const req: Request = { categories: [], occasion: [], colors: [], sizes: [], gender: null, attributes: [], ceiling, words: [], season: null };
  for (const w of words) {
    if (MENS.has(w)) req.gender = 'mens';
    else if (WOMENS.has(w)) req.gender = 'womens';
    else if (SIZES.has(w) && (w.length > 1 || /\bsize\s+[a-z]\b/.test(text) || /\b[sml]\b/.test(text))) req.sizes.push(w);
    else if (CATEGORY_SYNONYMS[w]) req.categories.push(...CATEGORY_SYNONYMS[w]);
    else if (allCategories.has(singular(w))) req.categories.push(singular(w));
    else if (OCCASIONS[w]) req.occasion.push(...OCCASIONS[w]);
    else if (allColors.has(w) || COLOR_WORDS.has(w)) req.colors.push(w === 'grey' ? 'gray' : w);
    else if (!STOPWORDS.has(w) && w.length > 2) req.attributes.push(w);
    if (!STOPWORDS.has(w)) req.words.push(w);
  }
  req.categories = [...new Set(req.categories)];
  req.occasion = [...new Set(req.occasion)];
  return req;
}

interface Pick {
  products: Product[];
  /** What had to be dropped to find anything, for an honest reply. */
  relaxed: ('color' | 'attributes' | 'size')[];
}

function recommend(products: Product[], req: Request, profile: Profile | null = null): Pick {
  const base = products.filter(
    (p) =>
      p.available &&
      (!req.ceiling || p.price / 100 <= req.ceiling) &&
      (!req.gender || (req.gender === 'mens' ? isMens(p) : !isMens(p))) &&
      (!req.season || productFit(p, req.season))
  );
  // The profile ranks, never filters: the season's colours (when no colour was asked for), then the shopper's size.
  const rankSeason = !req.season && !req.colors.length ? (profile?.season ?? null) : null;
  const profileBonus = (p: Product) => (rankSeason && productFit(p, rankSeason) ? 2 : 0) + (inProfileSize(p, profile) ? 1 : 0);
  const wanted = req.categories.length ? req.categories : req.occasion;
  const run = (useColor: boolean, useAttr: boolean, useSize: boolean) =>
    base
      .filter((p) => !wanted.length || wanted.some((c) => categoriesOf(p).has(c)))
      .filter((p) => !useColor || !req.colors.length || req.colors.some((c) => colorsOf(p).has(c)))
      .filter((p) => !useSize || !req.sizes.length || p.variants.some((v) => v.available && v.options.some((o) => req.sizes.includes(o.toLowerCase()))))
      .map((p) => {
        const words = wordsOf(p);
        const attr = req.attributes.filter((a) => words.has(a) || [...words].some((w) => w.length > 3 && w.startsWith(a))).length;
        // An exact category beats an occasion-level match; the first category asked for leads.
        const catRank = req.categories.length ? Math.max(0, ...req.categories.map((c, i) => (categoriesOf(p).has(c) ? req.categories.length - i : 0))) : 0;
        return { p, s: attr * 10 + catRank * 2 + (isBest(p) ? 1 : 0) + profileBonus(p), attr };
      })
      .filter((x) => !useAttr || !req.attributes.length || x.attr > 0 || wanted.length > 0)
      .sort((a, b) => b.s - a.s)
      .map((x) => x.p);

  const nothingAsked = !wanted.length && !req.colors.length && !req.attributes.length && !req.sizes.length;
  if (nothingAsked && !req.ceiling && !req.gender && !req.season) return { products: [], relaxed: [] };

  let found = run(true, true, true);
  if (found.length) return { products: found, relaxed: [] };
  if (req.sizes.length && (found = run(true, true, false)).length) return { products: found, relaxed: ['size'] };
  if (req.colors.length && (found = run(false, true, true)).length) return { products: found, relaxed: ['color'] };
  return { products: [], relaxed: [] };
}

// ---------------------------------------------------------------------------
// Follow-ups: turning "cheaper", "in black", "show more", "the second one"
// into a complete request, from the previous reply's turn.
// ---------------------------------------------------------------------------

type Kind = 'new' | 'refine' | 'more' | 'cheaper' | 'colours' | 'similar';

interface Resolved {
  kind: Kind;
  req: Request;
  /** Products not to show again. */
  exclude: number[];
  /** Carried into the next turn's `shown`. */
  shownBefore: number[];
  /** "cheaper": the looser ceiling to fall back to when 80 % finds nothing. */
  fallbackCeiling?: number | null;
  /** "other colours": prefer products without these. */
  avoidColors?: string[];
  anchor?: Product;
}

const FOLLOW_MORE = /^(?:(?:can you |could you )?(?:show|give|find)(?: me)? )?(?:some |any )?(?:more|others|other ones|next)\b|\bshow (?:me )?more\b|\bmore (?:options|like (?:these|this|that))\b/;
const FOLLOW_CHEAPER = /\b(cheaper|less expensive|lower price|more affordable|too expensive|too pricey)\b/;
const FOLLOW_COLOURS = /\b(other|different|another|more) colou?rs?\b/;
const FOLLOW_ORDINAL = /\b(first|1st|second|2nd|third|3rd|fourth|4th|last)\b/;
const ORDINALS: Record<string, number> = { first: 0, '1st': 0, second: 1, '2nd': 1, third: 2, '3rd': 2, fourth: 3, '4th': 3, last: -1 };

function resolve(text: string, prev: Turn | null, products: Product[]): Resolved {
  const req = parse(text, products);
  const fresh: Resolved = { kind: 'new', req, exclude: [], shownBefore: [] };
  // A message that names what to look for ("show me more dresses") is a new request.
  if (!prev || req.categories.length || req.occasion.length) return fresh;
  const same = slotsOf(prev);
  const short = text.split(/\s+/).length <= 8;

  if (short && FOLLOW_ORDINAL.test(text) && prev.cards.length) {
    const word = text.match(FOLLOW_ORDINAL)![1];
    const index = ORDINALS[word] < 0 ? prev.cards.length - 1 : ORDINALS[word];
    const anchor = products.find((p) => p.id === prev.cards[index]);
    if (anchor) return similarTo(anchor, prev);
  }
  if (FOLLOW_CHEAPER.test(text)) {
    const base = prev.cheapest ?? prev.ceiling;
    return {
      kind: 'cheaper',
      req: { ...same, ceiling: base ? Math.floor(base * 0.8) : same.ceiling },
      exclude: prev.shown,
      shownBefore: prev.shown,
      fallbackCeiling: base ? base - 1 : null,
    };
  }
  if (FOLLOW_COLOURS.test(text)) {
    return { kind: 'colours', req: { ...same, colors: [] }, exclude: prev.shown, shownBefore: prev.shown, avoidColors: prev.colors };
  }
  if (short && FOLLOW_MORE.test(text)) {
    return { kind: 'more', req: same, exclude: prev.shown, shownBefore: prev.shown };
  }
  // Only modifiers ("in black", "size M", "under 500k", "for men"): keep what was asked, change those.
  const modifiers = req.colors.length || req.sizes.length || req.ceiling || req.gender;
  if (modifiers && !req.attributes.length) {
    return {
      kind: 'refine',
      req: {
        ...same,
        colors: req.colors.length ? req.colors : same.colors,
        sizes: req.sizes.length ? req.sizes : same.sizes,
        ceiling: req.ceiling ?? same.ceiling,
        gender: req.gender ?? same.gender,
        words: [...new Set([...same.words.filter((w) => !COLOR_WORDS.has(w) || !req.colors.length), ...req.words])],
      },
      exclude: [],
      shownBefore: [],
    };
  }
  return fresh;
}

function slotsOf(t: Turn): Request {
  return {
    categories: t.categories,
    occasion: t.occasion,
    colors: t.colors,
    sizes: t.sizes,
    gender: t.gender,
    attributes: t.attributes,
    ceiling: t.ceiling,
    words: t.words,
    season: t.season,
  };
}

/** A product's colour option values ("off-white", "black" …), without its sizes. */
const colourValuesOf = (p: Product) => [...colorsOf(p)].filter((c) => !SIZES.has(c) && !/^\d+$/.test(c));

function similarTo(anchor: Product, prev: Turn | null): Resolved {
  const colors = colourValuesOf(anchor);
  return {
    kind: 'similar',
    req: {
      categories: [handleize(anchor.type)].filter(Boolean),
      occasion: [],
      colors,
      sizes: [],
      gender: isMens(anchor) ? 'mens' : 'womens',
      attributes: [],
      ceiling: prev?.ceiling ?? null,
      words: handleize(anchor.title).split('-').filter((w) => w.length > 2 && !STOPWORDS.has(w)),
      season: null,
    },
    exclude: [anchor.id],
    shownBefore: [anchor.id],
    anchor,
  };
}

// ---------------------------------------------------------------------------
// Product replies
// ---------------------------------------------------------------------------

async function productAnswer(
  r: Resolved,
  message: string,
  ctx: Ctx,
  lang: 'vi' | 'en' = 'en'
): Promise<AssistantReply> {
  const { products, fmt } = ctx;
  const vi = lang === 'vi';
  const notShown = (p: Product) => !r.exclude.includes(p.id);

  let pick = recommend(products, r.req, ctx.profile);
  let list = pick.products.filter(notShown);
  if (r.kind === 'cheaper' && !list.length && r.fallbackCeiling) {
    r.req = { ...r.req, ceiling: r.fallbackCeiling };
    pick = recommend(products, r.req, ctx.profile);
    list = pick.products.filter(notShown);
  }
  if (r.avoidColors?.length) {
    const avoid = r.avoidColors;
    const fresh = (p: Product) => ![...colorsOf(p)].some((c) => avoid.includes(c));
    list = [...list.filter(fresh), ...list.filter((p) => !fresh(p))];
  }

  const shown = list.slice(0, MAX_CARDS);
  const count = shown.length;
  const budget = r.req.ceiling ? (vi ? ` dưới ${money(r.req.ceiling * 100, fmt)}` : ` under ${money(r.req.ceiling * 100, fmt)}`) : '';
  const cheapest = count ? Math.min(...shown.map((p) => p.price / 100)) : null;
  const ids = shown.map((p) => p.id);
  const noteSeason = r.req.season ?? (!r.req.colors.length ? (ctx.profile?.season ?? null) : null);

  const followups: string[] = [];
  if (count) {
    if (cheapest && pick.products.some((p) => p.price / 100 < cheapest)) followups.push(vi ? 'Mẫu nào rẻ hơn?' : 'Cheaper');
    if (r.req.colors.length || r.kind === 'similar') followups.push(vi ? 'Có màu khác không?' : 'Other colours');
    if (list.length > count) followups.push(vi ? 'Xem thêm mẫu' : 'Show more');
  }

  const links: AssistantLink[] = [];
  if (!count) {
    links.push(
      vi ? CHAT_LINKS.new : { label: 'New arrivals', url: '/collections/new-arrivals' },
      vi ? CHAT_LINKS.all : { label: 'All products', url: '/collections/all' }
    );
  } else if ((r.kind === 'new' || r.kind === 'refine') && list.length > MAX_CARDS && !r.req.season) {
    const q = r.req.words.join(' ') || message;
    links.push({ label: vi ? `Xem cả ${list.length} mẫu` : `See all ${list.length}`, url: `/search?type=product&q=${encodeURIComponent(q)}` });
  }

  return {
    reply: vi ? builtInTextVi(r, pick.relaxed, count, list.length, budget) : builtInText(r, pick.relaxed, count, list.length, budget),
    products: shown.map((p) => toCard(p, fmt, seasonNote(p, noteSeason))),
    links,
    followups,
    source: 'store',
    turn: count ? { ...r.req, shown: [...r.shownBefore, ...ids], cards: ids, cheapest } : null,
    notice: r.req.season && count ? (vi ? `Theo tông màu của bạn · ${PALETTES[r.req.season].name}` : `In your colours · ${PALETTES[r.req.season].name}`) : null,
    tools: [],
  };
}

/** "In Navy": the colour of this product that suits the season. */
function seasonNote(p: Product, season: Season | null): string | null {
  if (!season) return null;
  const fit = productFit(p, season);
  return fit ? `Màu ${fit.colour} hợp với bạn` : null;
}

/** The product comes in the shopper's saved size for its kind (tops, bottoms, shoes) and it is in stock. */
function inProfileSize(p: Product, profile: Profile | null): boolean {
  if (!profile || !Object.keys(profile.sizes).length) return false;
  const size = profile.sizes[sizeGuideKind(p)];
  const index = sizeOptionIndex(p);
  if (!size || index < 0) return false;
  return p.variants.some((v) => v.available && v.options[index]?.toUpperCase() === size);
}

function builtInText(r: Resolved, relaxed: Pick['relaxed'], count: number, total: number, budget: string): string {
  const req = r.req;
  const pieces = (n: number) => (n === 1 ? '1 piece' : `${n} pieces`);
  if (!count) {
    switch (r.kind) {
      case 'more':
        return 'That’s everything I have for that request. Try another colour or category, or browse the full collection.';
      case 'cheaper':
        return 'Those are already the most affordable matches I have.';
      case 'colours':
        return 'I don’t have that in other colours right now.';
      case 'similar':
        return `I couldn’t find anything else like ${r.anchor?.title ?? 'that'} right now.`;
    }
    if (req.season) return `I couldn’t find that in ${PALETTES[req.season].name} colours${budget} right now. Try another category, or ask without “my colours” to see everything.`;
    const nothingAsked =
      !req.categories.length && !req.occasion.length && !req.colors.length && !req.attributes.length && !req.sizes.length && !req.ceiling && !req.gender;
    return nothingAsked
      ? 'Tell me what you’re looking for — for example “a black dress for a party”, “shirts for work under 600k” or “white sneakers in size 40” — and I’ll find it.'
      : `I couldn’t find a match for that${budget} in our current collection. Try something like “black dress”, “shirt for work” or “sneakers under 1.5m” — or browse our newest arrivals.`;
  }
  switch (r.kind) {
    case 'more':
      return `Here ${count === 1 ? 'is 1 more' : `are ${count} more`}${budget}:`;
    case 'cheaper':
      return `Here ${count === 1 ? 'is a cheaper option' : `are ${count} cheaper options`}${budget}:`;
    case 'colours':
      return `Here ${count === 1 ? 'is another colour option' : 'are other colour options'}${budget}:`;
    case 'similar':
      return `Here ${count === 1 ? 'is a piece' : `are ${count} pieces`} similar to ${r.anchor?.title ?? 'that one'}${budget}:`;
  }
  if (relaxed.includes('color')) {
    return `I don’t have that in ${req.colors.join(' or ')} right now, but here ${count === 1 ? 'is a close match' : 'are close matches'}${budget}:`;
  }
  if (relaxed.includes('size')) return `That size is sold out in these, but here is what I found${budget}:`;
  if (req.season) return `Here ${count === 1 ? 'is a piece' : `are ${count} pieces`} in your ${PALETTES[req.season].name} colours${budget}:`;
  if (count === 1) return `I found one piece that fits${budget}:`;
  if (total > MAX_CARDS) return `Here are my top ${MAX_CARDS} of ${pieces(total)}${budget}:`;
  return `Here are ${count} pieces${budget} I think you’ll like:`;
}

/** builtInText in Vietnamese, for a Vietnamese message when the LLM is unavailable. */
function builtInTextVi(r: Resolved, relaxed: Pick['relaxed'], count: number, total: number, budget: string): string {
  const req = r.req;
  if (!count) {
    switch (r.kind) {
      case 'more':
        return 'Mẫu hợp ý bạn mình đưa hết rồi nè. Bạn thử màu hay kiểu khác, hoặc xem cả bộ sưu tập nha.';
      case 'cheaper':
        return 'Mấy mẫu này đã là giá mềm nhất trong số hợp ý bạn rồi á.';
      case 'colours':
        return 'Kiểu này hiện chưa có màu khác bạn ơi.';
      case 'similar':
        return `Hiện mình chưa thấy mẫu nào giống ${r.anchor?.title ?? 'mẫu đó'} nữa.`;
    }
    if (req.season) return `Mình chưa thấy món nào${budget} theo tông màu ${PALETTES[req.season].name} của bạn. Bạn thử loại đồ khác, hoặc hỏi lại mà không cần "hợp màu" để xem hết nha.`;
    const nothingAsked =
      !req.categories.length && !req.occasion.length && !req.colors.length && !req.attributes.length && !req.sizes.length && !req.ceiling && !req.gender;
    return nothingAsked
      ? 'Bạn đang tìm món gì nè? Ví dụ "đầm đen đi tiệc", "sơ mi đi làm dưới 600k" hay "giày trắng size 40", mình lọc liền cho.'
      : `Mình chưa tìm được mẫu nào${budget} đúng ý bạn. Bạn thử tả khác chút, như "đầm đen", "sơ mi đi làm" hay "giày dưới 1,5 triệu", hoặc xem hàng mới về nha.`;
  }
  switch (r.kind) {
    case 'more':
      return `Thêm ${count} mẫu nữa${budget} cho bạn nè:`;
    case 'cheaper':
      return count === 1 ? `Có một mẫu rẻ hơn${budget} nè:` : `Mấy mẫu rẻ hơn${budget} nè:`;
    case 'colours':
      return `Bạn xem thử màu khác${budget} nha:`;
    case 'similar':
      return `Mấy mẫu na ná ${r.anchor?.title ?? 'mẫu đó'}${budget} nè:`;
  }
  if (relaxed.includes('color')) return `Màu ${req.colors.map(colourVi).join(' hay ')} hiện chưa có, mình gửi bạn mấy mẫu gần giống${budget} nha:`;
  if (relaxed.includes('size')) return `Size đó của mấy mẫu này hết rồi, bạn xem tạm mấy mẫu mình tìm được${budget} nha:`;
  if (req.season) return `Mấy món${budget} hợp tông màu ${PALETTES[req.season].name} của bạn nè:`;
  if (count === 1) return `Mình tìm được một mẫu hợp${budget} nè:`;
  if (total > MAX_CARDS) return `Có ${total} mẫu hợp ý${budget}, mình chọn ra ${MAX_CARDS} mẫu đẹp nhất nè:`;
  return `Mình chọn được ${count} mẫu${budget} chắc bạn sẽ thích nè:`;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export function toCard(p: Product, moneyFormat: string, note: string | null = null): AssistantCard {
  const onSale = p.compare_at_price > p.price;
  return {
    product_id: p.id,
    title: p.title,
    url: p.url,
    image: p.featured_image ? imgUrl(p.featured_image, 'medium') : null,
    vendor: p.vendor,
    price: money(p.price, moneyFormat),
    compare_at_price: onSale ? money(p.compare_at_price, moneyFormat) : null,
    available: p.available,
    variant_id: p.variants.length === 1 && p.variants[0].available ? p.variants[0].id : null,
    note,
  };
}

/** The most recent bot turn in the history the client sent, checked field by field (it is client input). */
function lastTurn(history: HistoryItem[] | undefined): Turn | null {
  for (let i = (history?.length ?? 0) - 1; i >= 0; i--) {
    const t = history![i].turn as unknown as Record<string, unknown> | null | undefined;
    if (history![i].role !== 'bot' || !t || typeof t !== 'object') continue;
    const strs = (v: unknown) =>
      Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length <= 40).slice(0, 20).map((s) => s.toLowerCase()) : [];
    const ids = (v: unknown) => (Array.isArray(v) ? v.map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 80) : []);
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
    return {
      categories: strs(t.categories),
      occasion: strs(t.occasion),
      colors: strs(t.colors),
      sizes: strs(t.sizes),
      gender: t.gender === 'mens' || t.gender === 'womens' ? t.gender : null,
      attributes: strs(t.attributes),
      ceiling: num(t.ceiling),
      words: strs(t.words),
      shown: ids(t.shown),
      cards: ids(t.cards),
      cheapest: num(t.cheapest),
      season: isSeason(t.season) ? t.season : null,
    };
  }
  return null;
}

function lines(text: unknown): string {
  return String(text ?? '').replace(/\s*\n\s*/g, ' ').trim();
}

/** Store questions (shipping, returns …) have exact answers; null means it is product talk. */
function storeAnswer(text: string, settings: Settings, moneyFormat: string, phone: string, email: string): AssistantReply | null {
  const intent = detectIntent(text);
  const threshold = Number(settings.free_shipping_threshold) || 0;
  const freeShipping = threshold ? money(threshold * 100, moneyFormat) : null;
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

  switch (intent) {
    case 'greeting':
      return reply({
        reply: 'Hi! I’m the MODA assistant. Tell me what you’re shopping for — an occasion, a colour, a budget — and I’ll pull a few pieces for you.',
      });
    case 'thanks':
      return reply({ reply: 'You’re welcome! Anything else I can help you find?' });
    case 'shipping':
      return reply({
        reply:
          (lines(settings.pdp_shipping_text) || 'We deliver nationwide in 2–4 business days.') +
          (freeShipping ? ` Orders from ${freeShipping} ship free; below that, standard shipping is 30,000₫.` : ''),
        links: [{ label: 'Shipping & returns policy', url: '/pages/returns-policy' }],
      });
    case 'returns':
      return reply({
        reply: 'You can return or exchange unworn items with their tags within 7 days of delivery; refunds are sent within 5 business days of receiving the item. I can start the request for you — I’ll just need your order number and email.',
        links: [{ label: 'Returns & exchanges policy', url: '/pages/returns-policy' }],
        tools: ['request'],
      });
    case 'size':
      return reply({
        reply: 'Our fits are true to size — if you’re between sizes, size up for a relaxed fit or down for a closer one. Tell me your height and weight (chest and waist if you know them) and I’ll work out your size from our size chart.',
        tools: ['size'],
      });
    case 'order':
      return reply({
        reply: 'I can look your order up right now — with your order number and the email you used at checkout, or straight away if you’re signed in.',
        links: [{ label: 'My account', url: '/account' }],
        tools: ['order'],
      });
    case 'discount':
      return reply({
        reply: `Use code SALE10 for 10% off your first order${freeShipping ? `, and orders from ${freeShipping} ship free` : ''}. Everything currently on sale is in our Sale collection.`,
        links: [{ label: 'Shop the sale', url: '/collections/sale' }],
      });
    case 'payment':
      return reply({
        reply: 'At checkout you can pay cash on delivery (COD) or by bank transfer. Transfer details are shown on your order confirmation.',
        links: [{ label: 'Go to cart', url: '/cart' }],
      });
    case 'contact':
      return reply({
        reply: `Our team is happy to help${phone ? ` — call ${phone}` : ''}${email ? `${phone ? ' or' : ' —'} email ${email}` : ''}. Or send them a message from here, with this conversation attached so you don’t have to repeat yourself; they reply within one business day.`,
        links: [{ label: 'Contact page', url: '/pages/contact' }],
        tools: ['contact'],
      });
    default:
      return null;
  }
}
