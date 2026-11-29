import 'server-only';
import type { Product, Settings } from './types';
import { getCatalog } from './data/catalog';
import { handleize, imgUrl, money } from './liquid';
import { isSeason, PALETTES, productFit, type Season } from './colour-season';
import { sizeGuideKind, sizeOptionIndex, type SizeKind } from './size-guide';
import { kioskAnswer, kioskRewrite, type KioskChat } from './kiosk';

/**
 * The shopping assistant behind the chat (public/assistant.js, POST /api/assistant).
 * The UX it serves is specified in docs/ASSISTANT-UX.md.
 *
 *   AI_BACKEND_URL set → the team's FastAPI assistant writes product replies
 *                        (POST /api/v1/chat: retrieval + Qwen answer) and runs
 *                        photo search (POST /api/v1/search/image).
 *   otherwise, or when that call fails → a built-in assistant answers store
 *                        questions (shipping, returns, sizing, orders, codes),
 *                        recommends products from this store's catalogue, and
 *                        matches a photo by its main colour.
 *
 * Product cards always come from this store's catalogue, so every card links
 * to a real product page and can be added to the cart. When the AI backend
 * names products this store sells (its product_id is the catalogue SKU, e.g.
 * SP00140, and the store's variant SKUs are SP00140-S, SP00140-M …), those
 * become the cards; otherwise the built-in recommendation's cards stay.
 *
 * Multi-turn: /api/v1/chat is single-turn, so every product reply carries a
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

export interface AssistantSource {
  chunk_id: string;
  section_id: string;
  breadcrumb: string;
  content: string;
  score?: number | null;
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
  /** The request started from a photo. */
  image: boolean;
  /** "In my colours": products are filtered by this season's palette. */
  season: Season | null;
}

export interface AssistantReply {
  reply: string;
  products: AssistantCard[];
  links: AssistantLink[];
  sources?: AssistantSource[];
  /** Short follow-up prompts shown as chips under the reply. */
  followups: string[];
  source: 'ai' | 'store' | 'image';
  turn: Turn | null;
  session_id?: string | null;
  /** A one-line system note shown above the reply, e.g. "Photo search is unavailable right now". */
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
  session_id?: string | null;
  image?: Blob | null;
  imageName?: string;
  /** The photo's main colour, named on the client: the fallback when photo search is unavailable. */
  imageColor?: string | null;
  /** URL of a card the shopper asked for "similar to". */
  similar?: string | null;
  profile?: Profile | null;
  /** Sent by the in-store kiosk: the products on its tray and the screen's language. */
  kiosk?: KioskChat | null;
}

/** A request the shopper can fix (bad photo …); the route turns it into a 4xx. */
export class AssistantInputError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 400
  ) {
    super(message);
  }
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

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
/** The backend's limit; the client downscales well below it. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_CARDS = 4;
const BACKEND_TOP_K = 12;

function backendUrl(): string | null {
  return process.env.AI_BACKEND_URL?.trim().replace(/\/$/, '') || null;
}

function backendSignal() {
  return AbortSignal.timeout(Number(process.env.AI_BACKEND_TIMEOUT_MS) || 25000);
}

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

  if (input.image) return imageAnswer(input.image, input.imageName || 'photo.jpg', input.imageColor ?? null, message, text, ctx, input.session_id ?? null);

  if (input.similar) {
    const anchor = ctx.products.find((p) => p.url === input.similar);
    if (anchor) return productAnswer(similarTo(anchor, prev), message, input.history, ctx, true, input.session_id ?? null);
  }

  if (MY_COLOURS.test(text)) {
    const season = ctx.profile?.season;
    if (!season) return noSeasonAnswer();
    const r = resolve(text.replace(MY_COLOURS, ' '), null, ctx.products);
    r.req.season = season;
    r.req.colors = [];
    return productAnswer(r, message, input.history, ctx, true, input.session_id ?? null);
  }

  const backend = backendUrl();
  if (backend) {
    const aiReply = await tryBackendChatAnswer(backend, message, text, prev, catalog, ctx, input.session_id ?? null);
    if (aiReply) return aiReply;
  }

  const store = storeAnswer(text, catalog.settings, ctx.fmt, catalog.shop.phone, catalog.shop.email);
  if (store) return store;
  return productAnswer(resolve(text, prev, ctx.products), message, input.history, ctx, false, input.session_id ?? null);
}

/**
 * Products in a season's colours, for the colour match result. Built-in only:
 * the AI backend knows nothing about colour seasons, so its text would not
 * match the cards.
 */
export async function seasonPicks(season: Season, gender: 'mens' | 'womens' | null, profile: Profile | null): Promise<AssistantReply> {
  const catalog = await getCatalog();
  const ctx: Ctx = { products: catalog.products, fmt: catalog.shop.money_format, profile };
  const r = resolve('', null, ctx.products);
  r.req.season = season;
  r.req.gender = gender;
  const reply = await productAnswer(r, '', [], ctx, false);
  if (reply.products.length) reply.followups = ['Dresses in my colours', 'Tops in my colours', ...reply.followups].slice(0, 4);
  return reply;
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
    reply: 'I don’t know your colours yet. Colour match takes a minute: use your camera or a selfie (it stays on your device), or answer four quick questions — then I’ll pick pieces in the colours that flatter your skin tone.',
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
const colorsOf = (p: Product) => new Set(p.variants.flatMap((v) => v.options.map(handleize)));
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
  image: boolean;
}

const FOLLOW_MORE = /^(?:(?:can you |could you )?(?:show|give|find)(?: me)? )?(?:some |any )?(?:more|others|other ones|next)\b|\bshow (?:me )?more\b|\bmore (?:options|like (?:these|this|that))\b/;
const FOLLOW_CHEAPER = /\b(cheaper|less expensive|lower price|more affordable|too expensive|too pricey)\b/;
const FOLLOW_COLOURS = /\b(other|different|another|more) colou?rs?\b/;
const FOLLOW_ORDINAL = /\b(first|1st|second|2nd|third|3rd|fourth|4th|last)\b/;
const ORDINALS: Record<string, number> = { first: 0, '1st': 0, second: 1, '2nd': 1, third: 2, '3rd': 2, fourth: 3, '4th': 3, last: -1 };

function resolve(text: string, prev: Turn | null, products: Product[]): Resolved {
  const req = parse(text, products);
  const fresh: Resolved = { kind: 'new', req, exclude: [], shownBefore: [], image: false };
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
      image: prev.image,
    };
  }
  if (FOLLOW_COLOURS.test(text)) {
    return { kind: 'colours', req: { ...same, colors: [] }, exclude: prev.shown, shownBefore: prev.shown, avoidColors: prev.colors, image: prev.image };
  }
  if (short && FOLLOW_MORE.test(text)) {
    return { kind: 'more', req: same, exclude: prev.shown, shownBefore: prev.shown, image: prev.image };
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
      image: prev.image,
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
    image: false,
  };
}

// ---------------------------------------------------------------------------
// Product replies
// ---------------------------------------------------------------------------

async function productAnswer(
  r: Resolved,
  message: string,
  _history: HistoryItem[] | undefined,
  ctx: Ctx,
  useBackend = true,
  sessionId: string | null = null
): Promise<AssistantReply> {
  const { products, fmt } = ctx;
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

  let source: AssistantReply['source'] = 'store';
  let aiText: string | null = null;
  let nextSessionId: string | null = sessionId;
  const backend = useBackend ? backendUrl() : null;
  if (backend) {
    try {
      const data = await backendChat(backend, backendQuery(r, message, fmt), sessionId);
      nextSessionId = data.session_id ?? nextSessionId;
      if (data.clarification) {
        return {
          reply: data.clarification.question?.trim() || data.answer,
          products: [],
          links: [],
          followups: [],
          source: 'ai',
          turn: null,
          session_id: nextSessionId,
          notice: 'Clarification needed',
          tools: [],
        };
      }
      const season = r.req.season;
      const matched = storeProductsFor(data.products ?? [], products).filter(
        (p) => notShown(p) && (!r.req.ceiling || p.price / 100 <= r.req.ceiling) && (!season || productFit(p, season))
      );
      if (matched.length) list = matched;
      aiText = data.answer;
      source = 'ai';
    } catch (err) {
      console.warn('[assistant] AI backend unavailable, using the built-in assistant:', (err as Error).message);
    }
  }

  const shown = list.slice(0, MAX_CARDS);
  const count = shown.length;
  const budget = r.req.ceiling ? ` under ${money(r.req.ceiling * 100, fmt)}` : '';
  const cheapest = count ? Math.min(...shown.map((p) => p.price / 100)) : null;
  const ids = shown.map((p) => p.id);
  const noteSeason = r.req.season ?? (!r.req.colors.length ? (ctx.profile?.season ?? null) : null);

  const followups: string[] = [];
  if (count) {
    if (cheapest && pick.products.some((p) => p.price / 100 < cheapest)) followups.push('Cheaper');
    if (r.req.colors.length || r.kind === 'similar') followups.push('Other colours');
    if (list.length > count) followups.push('Show more');
  }

  const links: AssistantLink[] = [];
  if (!count) {
    links.push({ label: 'New arrivals', url: '/collections/new-arrivals' }, { label: 'All products', url: '/collections/all' });
  } else if ((r.kind === 'new' || r.kind === 'refine') && list.length > MAX_CARDS && !r.image && !r.req.season) {
    const q = r.req.words.join(' ') || message;
    links.push({ label: `See all ${list.length}`, url: `/search?type=product&q=${encodeURIComponent(q)}` });
  }

  return {
    reply: aiText ?? builtInText(r, pick.relaxed, count, list.length, budget),
    products: shown.map((p) => toCard(p, fmt, seasonNote(p, noteSeason))),
    links,
    followups,
    source,
    turn: count ? { ...r.req, shown: [...r.shownBefore, ...ids], cards: ids, cheapest, image: r.image } : null,
    session_id: nextSessionId,
    notice: r.req.season && count ? `In your colours · ${PALETTES[r.req.season].name}` : null,
    tools: [],
  };
}

/** "In Navy": the colour of this product that suits the season. */
function seasonNote(p: Product, season: Season | null): string | null {
  if (!season) return null;
  const fit = productFit(p, season);
  return fit ? `In ${fit.colour}` : null;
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

/** A self-contained query for the single-turn backend. */
function backendQuery(r: Resolved, message: string, fmt: string): string {
  if (r.kind === 'new') return message;
  if (r.kind === 'similar' && r.anchor) return `Something similar to ${r.anchor.title}${r.anchor.type ? ` (${r.anchor.type})` : ''}`;
  const req = r.req;
  const words = req.words.filter((w) => !COLOR_WORDS.has(w) && !SIZES.has(w) && !MENS.has(w) && !WOMENS.has(w));
  const query = [
    req.gender === 'mens' ? 'men’s' : req.gender === 'womens' ? 'women’s' : '',
    req.colors.join(' or '),
    words.join(' '),
    req.sizes.length ? `in size ${req.sizes.join(' or ').toUpperCase()}` : '',
    req.ceiling ? `under ${money(req.ceiling * 100, fmt)}` : '',
  ]
    .filter(Boolean)
    .join(' ');
  return query || message;
}

interface BackendChatResponse {
  session_id?: string | null;
  answer?: string;
  plan?: { route?: string } | null;
  clarification?: {
    reason?: string;
    known_slots?: Record<string, string>;
    missing_constraints?: string[];
    question?: string;
  } | null;
  products?: { product_id?: string }[];
  sources?: AssistantSource[];
}

async function backendChat(backend: string, query: string, sessionId: string | null) {
  const res = await fetch(`${backend}/api/v1/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: query.slice(0, 500),
      top_k: BACKEND_TOP_K,
      ...(sessionId ? { session_id: sessionId } : {}),
    }),
    signal: backendSignal(),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`AI backend responded ${res.status}`);
  const data = (await res.json()) as BackendChatResponse;
  const answerText = data.clarification?.question?.trim() || data.answer?.trim();
  if (!answerText) throw new Error('AI backend returned an empty answer');
  return {
    session_id: data.session_id ?? sessionId,
    answer: answerText,
    route: data.plan?.route ?? null,
    clarification: data.clarification ?? null,
    products: Array.isArray(data.products) ? data.products : [],
    sources: Array.isArray(data.sources) ? data.sources : [],
  };
}

function intentToolsFor(text: string): ToolName[] {
  switch (detectIntent(text)) {
    case 'returns':
      return ['request'];
    case 'size':
      return ['size'];
    case 'order':
      return ['order'];
    case 'contact':
      return ['contact'];
    default:
      return [];
  }
}

function buildBackendChatReply(
  data: {
    session_id?: string | null;
    answer: string;
    route: string | null;
    clarification: BackendChatResponse['clarification'] | null;
    products: { product_id?: string }[];
    sources: AssistantSource[];
  },
  text: string,
  r: Resolved,
  ctx: Ctx
): AssistantReply {
  const tools = intentToolsFor(text);

  if (data.clarification) {
    return {
      reply: data.clarification.question?.trim() || data.answer,
      products: [],
      links: [],
      followups: [],
      source: 'ai',
      turn: null,
      session_id: data.session_id,
      notice: 'Clarification needed',
      tools,
    };
  }

  const matched = storeProductsFor(data.products, ctx.products).filter(
    (p) => !r.req.ceiling || p.price / 100 <= r.req.ceiling
  );
  const ordered = selectMentionedOrAll(matched, data.answer);
  const shown = ordered.slice(0, MAX_CARDS);
  const ids = shown.map((p) => p.id);
  const cheapest = shown.length ? Math.min(...shown.map((p) => p.price / 100)) : null;
  const noteSeason = r.req.season ?? (!r.req.colors.length ? (ctx.profile?.season ?? null) : null);

  const followups: string[] = [];
  if (shown.length) {
    if (cheapest && ordered.some((p) => p.price / 100 < cheapest)) followups.push('Cheaper');
    followups.push('Other colours');
    if (ordered.length > shown.length) followups.push('Show more');
  }

  const links: AssistantLink[] = [];
  if (data.route === 'policy' || data.route === 'mixed') {
    const intent = detectIntent(text);
    if (intent === 'returns' || intent === 'shipping') {
      links.push({ label: 'Shipping & returns policy', url: '/pages/returns-policy' });
    }
    if (intent === 'order') links.push({ label: 'My account', url: '/account' });
    if (intent === 'contact') links.push({ label: 'Contact page', url: '/pages/contact' });
    if (intent === 'discount') links.push({ label: 'Shop the sale', url: '/collections/sale' });
    if (intent === 'payment') links.push({ label: 'Go to cart', url: '/cart' });
    if (!links.length) links.push({ label: 'Customer support & contact', url: '/pages/contact' });
  }

  const cleanReply = data.answer.replace(/\s*\[\d+\]/g, '').trim();

  return {
    reply: cleanReply,
    products: shown.map((p) => toCard(p, ctx.fmt, seasonNote(p, noteSeason) ?? skuNote(p))),
    links,
    followups,
    source: 'ai',
    turn: shown.length ? { ...r.req, shown: [...r.shownBefore, ...ids], cards: ids, cheapest, image: r.image } : null,
    session_id: data.session_id,
    notice: null,
    tools,
  };
}

async function tryBackendChatAnswer(
  backend: string,
  message: string,
  text: string,
  prev: Turn | null,
  _catalog: Awaited<ReturnType<typeof getCatalog>>,
  ctx: Ctx,
  sessionId: string | null
): Promise<AssistantReply | null> {
  const r = resolve(text, prev, ctx.products);
  const queryText = sessionId || r.kind === 'new' ? message : backendQuery(r, message, ctx.fmt);

  try {
    const data = await backendChat(backend, queryText, sessionId);
    return buildBackendChatReply(data, text, r, ctx);
  } catch (err) {
    console.warn('[assistant] AI backend unavailable, using the built-in assistant:', (err as Error).message);
    return null;
  }
}

export async function answerStream(input: AssistantInput): Promise<ReadableStream<Uint8Array> | null> {
  if (input.image || input.similar || input.kiosk) return null;
  const backend = backendUrl();
  if (!backend) return null;

  const message = input.message.trim();
  const text = message.toLowerCase().normalize('NFC');
  if (!message || MY_COLOURS.test(text)) return null;

  const catalog = await getCatalog();
  const ctx: Ctx = { products: catalog.products, fmt: catalog.shop.money_format, profile: input.profile ?? null };
  const prev = lastTurn(input.history);
  const r = resolve(text, prev, ctx.products);
  const sessionId = input.session_id ?? null;
  const queryText = sessionId || r.kind === 'new' ? message : backendQuery(r, message, ctx.fmt);

  let backendRes: Response;
  try {
    backendRes = await fetch(`${backend}/api/v1/chat/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: queryText.slice(0, 500),
        top_k: BACKEND_TOP_K,
        ...(sessionId ? { session_id: sessionId } : {}),
      }),
      signal: backendSignal(),
      cache: 'no-store',
    });
  } catch (err) {
    console.warn('[assistant] AI stream unavailable, falling back:', (err as Error).message);
    return null;
  }

  if (!backendRes.ok || !backendRes.body) return null;

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const reader = backendRes.body.getReader();

  let closed = false;
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: string, payload: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`));
        } catch {
          closed = true;
        }
      };
      let buffer = '';
      let emittedDone = false;

      const handleBlock = (block: string) => {
        let event = 'message';
        const dataLines: string[] = [];
        for (const rawLine of block.split('\n')) {
          const line = rawLine.replace(/\r$/, '');
          if (line.startsWith('event:')) event = line.slice(6).trim();
          else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
        }
        if (!dataLines.length) return;
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;
        } catch {
          return;
        }
        if (event === 'delta' && typeof parsed.text === 'string') {
          emit('delta', { text: parsed.text });
        } else if (event === 'done') {
          const raw = parsed as BackendChatResponse;
          const replyObj = buildBackendChatReply(
            {
              session_id: raw.session_id ?? sessionId,
              answer: raw.clarification?.question?.trim() || raw.answer?.trim() || '',
              route: raw.plan?.route ?? null,
              clarification: raw.clarification ?? null,
              products: Array.isArray(raw.products) ? raw.products : [],
              sources: Array.isArray(raw.sources) ? raw.sources : [],
            },
            text,
            r,
            ctx
          );
          emittedDone = true;
          emit('done', replyObj);
        }
      };

      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split('\n\n');
          buffer = parts.pop() ?? '';
          for (const part of parts) {
            if (part.trim()) handleBlock(part);
          }
        }
        if (buffer.trim()) handleBlock(buffer);
        if (!emittedDone && !closed) {
          const fallback = await answer(input);
          emit('done', fallback);
        }
      } catch (err) {
        if (!closed) {
          console.warn('[assistant] Stream interrupted, sending fallback:', (err as Error).message);
          if (!emittedDone) {
            const fallback = await answer(input);
            emit('done', fallback);
          }
        }
      } finally {
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // Stream already closed by client abort.
          }
        }
      }
    },
    cancel() {
      closed = true;
      reader.cancel().catch(() => {});
    },
  });
}

// ---------------------------------------------------------------------------
// Photo search
// ---------------------------------------------------------------------------

async function imageAnswer(
  image: Blob,
  name: string,
  colorHint: string | null,
  message: string,
  text: string,
  ctx: Ctx,
  sessionId: string | null = null
): Promise<AssistantReply> {
  if (!IMAGE_TYPES.includes(image.type)) throw new AssistantInputError('invalid_image', 'Only JPEG, PNG or WebP photos.');
  if (image.size > MAX_IMAGE_BYTES) throw new AssistantInputError('invalid_image', 'That photo is too large (max 5 MB).');
  const { products, fmt } = ctx;
  const asked = parse(text, products);
  const rawMessage = message.trim();

  const backend = backendUrl();
  if (backend) {
    try {
      const form = new FormData();
      form.append('file', image, name);
      form.append('top_k', String(BACKEND_TOP_K));
      form.append('use_detection', 'true');

      const isMultimodal = rawMessage.length > 0;
      if (isMultimodal) {
        form.append('query', rawMessage);
        form.append('mode', 'auto');
      }

      const endpoint = isMultimodal ? `${backend}/api/v1/search/multimodal` : `${backend}/api/v1/search/image`;
      const res = await fetch(endpoint, { method: 'POST', body: form, signal: backendSignal(), cache: 'no-store' });
      if (res.status === 400 || res.status === 422) throw new AssistantInputError('invalid_image', 'The photo couldn’t be read. Try another one.');
      if (!res.ok) throw new Error(`AI backend responded ${res.status}`);
      const data = (await res.json()) as { results?: { product_id?: string }[]; mode_used?: string; alpha_used?: number | null };
      const matched = storeProductsFor(data.results ?? [], products);
      // For pure image search, re-rank if asked has constraints; for multimodal, trust the fused backend ranking.
      const list = isMultimodal ? matched.filter((p) => !asked.ceiling || p.price / 100 <= asked.ceiling) : rerank(matched, asked);
      const shown = list.slice(0, MAX_CARDS);
      const genQuery = rawMessage
        ? `Visual search already matched these ${shown.length} products from the shopper's uploaded image. Reply in the same language as the shopper's request and recommend the best matches from these products (do not ask for the image again). Shopper's request: "${rawMessage.slice(0, 240)}"`
        : 'Visual search matched these products from the shopper’s photo. Introduce and compare these visually similar products concisely for the shopper.';
      const aiAnswer = shown.length ? await backendGenerateForProducts(backend, genQuery, shown, fmt) : null;
      const reply = photoReply(list, asked, ctx, list.length ? null : 'none', null, isMultimodal ? data.mode_used ?? 'auto' : null, aiAnswer);
      reply.session_id = sessionId;
      return reply;
    } catch (err) {
      if (err instanceof AssistantInputError) throw err;
      console.warn('[assistant] Photo search unavailable, matching by colour:', (err as Error).message);
    }
  }

  // No photo search: match the photo's main colour, plus anything typed.
  const color = colorHint && COLOR_WORDS.has(colorHint) ? (colorHint === 'grey' ? 'gray' : colorHint) : null;
  const req: Request = { ...asked, colors: asked.colors.length ? asked.colors : color ? [color] : [] };
  const list = recommend(products, req).products;
  const reply = photoReply(list, req, ctx, 'fallback', color);
  reply.session_id = sessionId;
  return reply;
}

async function backendGenerateForProducts(
  backend: string,
  query: string,
  items: Product[],
  fmt: string
): Promise<string | null> {
  try {
    const payloadProducts = items.map((p) => ({
      sku: p.variants[0]?.sku?.split('-')[0] || String(p.id),
      name: p.title,
      product_type: p.type,
      price: money(p.price, fmt),
      color: colourValuesOf(p).join(', '),
      description: p.summary,
    }));
    const res = await fetch(`${backend}/api/v1/chat/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: query.slice(0, 500),
        products: payloadProducts,
      }),
      signal: backendSignal(),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { answer?: string };
    return data.answer?.trim() || null;
  } catch (err) {
    console.warn('[assistant] /chat/generate unavailable for photo reply:', (err as Error).message);
    return null;
  }
}

/** Text-matching results first; the backend's similarity order otherwise. */
function rerank(list: Product[], req: Request): Product[] {
  const fits = list.filter((p) => !req.ceiling || p.price / 100 <= req.ceiling);
  const score = (p: Product) =>
    (req.categories.some((c) => categoriesOf(p).has(c)) ? 2 : 0) + (req.colors.some((c) => colorsOf(p).has(c)) ? 1 : 0);
  return fits.map((p, i) => ({ p, i, s: score(p) })).sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.p);
}

function photoReply(
  list: Product[],
  asked: Request,
  ctx: Ctx,
  mode: 'none' | 'fallback' | null,
  color: string | null,
  multimodalMode: string | null = null,
  aiAnswer: string | null = null
): AssistantReply {
  const shown = list.slice(0, MAX_CARDS);
  const count = shown.length;
  const ids = shown.map((p) => p.id);
  const top = shown[0];
  const cheapest = count ? Math.min(...shown.map((p) => p.price / 100)) : null;
  const budget = asked.ceiling ? ` under ${money(asked.ceiling * 100, ctx.fmt)}` : '';

  let reply: string;
  if (mode === 'fallback') {
    reply = count
      ? `I can’t search by photo right now, so I matched its main colour${color ? ` (${color})` : ''}${budget} instead:`
      : 'I can’t search by photo right now. Tell me what you’re looking for in words — a colour, a category or a budget — and I’ll find it.';
  } else if (mode === 'none') {
    reply = 'I couldn’t find anything in the shop that looks like that photo. Try another photo, or describe what you’re after.';
  } else if (aiAnswer) {
    reply = aiAnswer;
  } else if (multimodalMode) {
    reply = `Here ${count === 1 ? 'is 1 piece' : `are ${count} pieces`} matching your photo and description${budget}:`;
  } else {
    reply = `Here ${count === 1 ? 'is 1 piece' : `are ${count} pieces`} similar to your photo${budget}:`;
  }

  // Follow-ups after a photo continue from the closest match's category and colour.
  const turnReq: Request = top
    ? {
        ...asked,
        categories: asked.categories.length ? asked.categories : [handleize(top.type)].filter(Boolean),
        colors: asked.colors.length ? asked.colors : colourValuesOf(top).slice(0, 1),
      }
    : asked;
  const followups: string[] = [];
  if (count) {
    if (cheapest && list.some((p) => p.price / 100 < cheapest)) followups.push('Cheaper');
    followups.push('Other colours');
    if (list.length > count) followups.push('Show more');
  }

  const noticeLabel =
    mode === 'fallback'
      ? 'Photo search is unavailable right now'
      : multimodalMode
        ? `Multimodal search (${multimodalMode}) · ${count === 1 ? '1 match' : `${count} matches`}`
        : `Photo search · ${count === 1 ? '1 similar piece' : `${count} similar pieces`}`;

  return {
    reply,
    products: shown.map((p) => toCard(p, ctx.fmt)),
    links: count ? [] : [{ label: 'New arrivals', url: '/collections/new-arrivals' }],
    followups,
    source: mode === 'fallback' ? 'store' : 'image',
    turn: count ? { ...turnReq, shown: ids, cards: ids, cheapest, image: true } : null,
    notice: noticeLabel,
    tools: [],
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function skuOf(p: Product): string | null {
  for (const v of p.variants) {
    const code = v.sku?.split('-')[0]?.trim().toUpperCase();
    if (code) return code;
  }
  return null;
}

function skuNote(p: Product): string | null {
  const code = skuOf(p);
  return code ? `SKU: ${code}` : null;
}

/**
 * When Qwen names specific SKUs in its answer, show only those products (in order of
 * mention) so cards never contradict the LLM's own filtering; otherwise keep all matches.
 */
function selectMentionedOrAll(matched: Product[], answerText: string): Product[] {
  if (!matched.length || !answerText) return matched;
  const upper = answerText.toUpperCase();
  const mentioned: { p: Product; pos: number }[] = [];
  for (const p of matched) {
    const code = skuOf(p);
    const pos = code ? upper.indexOf(code) : -1;
    if (pos >= 0) mentioned.push({ p, pos });
  }
  if (!mentioned.length) return matched;
  mentioned.sort((a, b) => a.pos - b.pos);
  return mentioned.map((m) => m.p);
}

/** The backend's products (by SKU, in its ranking order) that this store sells and has in stock. */
function storeProductsFor(found: { product_id?: string }[], products: Product[]): Product[] {
  const bySku = new Map<string, Product>();
  for (const p of products) {
    for (const v of p.variants) {
      const code = v.sku?.split('-')[0]?.toUpperCase();
      if (code && !bySku.has(code)) bySku.set(code, p);
    }
  }
  const picked = found
    .map((f) => bySku.get(String(f.product_id ?? '').trim().toUpperCase()))
    .filter((p): p is Product => !!p && p.available);
  return [...new Set(picked)];
}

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
      image: t.image === true,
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
        reply: 'Hi! I’m the MODA assistant. Tell me what you’re shopping for — an occasion, a colour, a budget — and I’ll pull a few pieces for you. You can also send me a photo of something you like.',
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
