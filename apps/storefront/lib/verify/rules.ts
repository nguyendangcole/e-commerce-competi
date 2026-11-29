/**
 * "Xác minh với chính chủ", step 2: fixed rules that check what a message
 * claims (lib/verify/claims.ts) against the shop's own records: its official
 * channels, the shopper's real orders and the shop's policy.
 *
 * No LLM here. The same claims always give the same verdict, and every
 * finding names the fact it rests on, so a shopper (or a judge) can see why.
 *
 *   danger   something the shop never does: asks for an OTP, a password or an
 *            app install, takes a fee before a refund or a prize, uses a
 *            look-alike domain, sends money to a personal account
 *   warning  something that does not match the shop's records: an unknown
 *            phone number, an order that is not the shopper's, a refund the
 *            order history does not show
 *   ok       something that matches: an official link or hotline, a real order
 *   info     context: the order needs a sign-in to check, the message presses for haste
 *
 * Verdict: any danger → scam; else any warning → suspicious; else any ok →
 * consistent; else unknown.
 *
 * No runtime imports, so `node --test` can load this file (tests/verify-rules.test.mjs).
 */
import type { ClaimAccount, ClaimLink, Claims } from './claims';

export interface OfficialAccount {
  number: string;
  bank: string;
  holder: string;
}

export interface OfficialChannels {
  shopName: string;
  /** Hosts of the shop's websites and email, e.g. "moda.store". Their subdomains count too. */
  domains: string[];
  /** Digits only, e.g. "19001234". */
  phones: string[];
  emails: string[];
  /** Official pages on other platforms, as "host/path" prefixes, e.g. "zalo.me/modastore". */
  pages: string[];
  /** Accounts the shop takes payment into. Empty: the shop publishes none. */
  bankAccounts: OfficialAccount[];
}

export interface ChannelSources {
  shop: { name?: string | null; phone?: string | null; email?: string | null; domain?: string | null; url?: string | null };
  /** The deployed site's URL (NEXT_PUBLIC_SITE_URL). */
  siteUrl?: string | null;
  /** More channels the shop publishes elsewhere (data/verify/channels.json). */
  extra?: Partial<Omit<OfficialChannels, 'shopName'>>;
}

const hostOf = (value: string | null | undefined): string | null => {
  if (!value?.trim()) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `http://${value}`);
    return url.hostname.toLowerCase().replace(/^www\./, '') || null;
  } catch {
    return null;
  }
};
const digits = (s: string) => s.replace(/\D/g, '');
const emailDomain = (e: string) => hostOf(e.split('@')[1] ?? null);

/** Every channel the shop publishes: its settings, the deployed site, and the extra list. */
export function officialChannels(src: ChannelSources): OfficialChannels {
  const extra = src.extra ?? {};
  const emails = [src.shop.email ?? '', ...(extra.emails ?? [])].map((e) => e.trim().toLowerCase()).filter((e) => e.includes('@'));
  const domains = [hostOf(src.siteUrl), hostOf(src.shop.domain), hostOf(src.shop.url), ...emails.map(emailDomain), ...(extra.domains ?? []).map(hostOf)];
  return {
    shopName: src.shop.name?.trim() || 'cửa hàng',
    domains: [...new Set(domains.filter((d): d is string => !!d && d.includes('.')))],
    phones: [...new Set([src.shop.phone ?? '', ...(extra.phones ?? [])].map(digits).filter((p) => p.length >= 8))],
    emails: [...new Set(emails)],
    pages: [...new Set((extra.pages ?? []).map((p) => p.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '')).filter(Boolean))],
    bankAccounts: (extra.bankAccounts ?? []).map((a) => ({ ...a, number: digits(a.number) })).filter((a) => a.number.length >= 6),
  };
}

/** One of the shopper's orders, in plain VND (the store keeps subunits ×100). */
export interface OrderFacts {
  number: number;
  placedAt: string;
  cancelled: boolean;
  /** As stored: "paid", "pending", "refunded", "partially_refunded" … */
  financialStatus: string;
  fulfillment: 'unfulfilled' | 'partial' | 'fulfilled';
  /** "cod", "bank_transfer" … */
  paymentMethod: string;
  totalVnd: number;
  shippingVnd: number;
}

export type OrderCheck =
  /** The order is the signed-in shopper's (or matches the email they gave). */
  | { status: 'verified'; facts: OrderFacts }
  /** Someone is signed in (or gave an email) and has no such order. Same answer when it is someone else's. */
  | { status: 'not_found' }
  /** Nobody is signed in and no email was given: the order was not looked up. */
  | { status: 'unverified' };

export type FindingLevel = 'danger' | 'warning' | 'ok' | 'info';

export type RuleId =
  | 'asks_otp'
  | 'asks_credentials'
  | 'asks_install_app'
  | 'fee_first'
  | 'transfer_request'
  | 'unofficial_account'
  | 'reported_account'
  | 'official_account'
  | 'lookalike_link'
  | 'short_link'
  | 'unofficial_link'
  | 'official_link'
  | 'unofficial_phone'
  | 'official_phone'
  | 'order_unverified'
  | 'order_not_found'
  | 'order_contradiction'
  | 'amount_exceeds_order'
  | 'order_matches'
  | 'urgency';

export interface Finding {
  rule: RuleId;
  level: FindingLevel;
  /** One sentence for the shopper, in Vietnamese. */
  text: string;
  /** The words or value from the message this is about. */
  quote: string | null;
  /** What the rule rests on. */
  basis: string | null;
}

export type VerdictCode = 'scam' | 'suspicious' | 'consistent' | 'unknown';

export interface Verdict {
  verdict: VerdictCode;
  headline: string;
  /** Danger first, then warning, ok, info. */
  findings: Finding[];
  advice: string[];
}

/** Where each kind of rule comes from (sections of data/knowledge/so_tay_chinh_sach_moda_store.md). */
export const BASIS = {
  safety: 'Cam kết an toàn của shop',
  refund: 'Sổ tay §2.4: hoàn tiền về đúng phương thức thanh toán ban đầu',
  payment: 'Sổ tay §8: phí giao hàng và thanh toán',
  channels: 'Kênh liên hệ chính thức (Sổ tay §11)',
  orders: 'Hồ sơ đơn hàng',
  watchlist: 'Danh sách cảnh báo của shop (tài khoản do mồi nhử thu được, đã có nhân viên duyệt)',
} as const;

const SHORTENERS = new Set([
  'bit.ly', 'tinyurl.com', 'goo.gl', 't.co', 'cutt.ly', 'rb.gy', 'shorturl.at', 'is.gd', 's.id', 'tiny.cc', 'ow.ly',
  'bom.so', 'bom.to', 'rebrand.ly', 't.ly', 'v.gd', 'buff.ly', 'shorten.asia', 'urlz.vn', 'link1s.com', 'tinyurl.vn',
]);

const moneyText = (vnd: number) => `${new Intl.NumberFormat('vi-VN').format(vnd)}đ`;
const dateText = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' });
};

/** "19001234" → "1900 1234", "0912345678" → "0912 345 678". */
export function phoneText(p: string): string {
  if (/^1[89]00\d{4}$/.test(p)) return `${p.slice(0, 4)} ${p.slice(4)}`;
  if (/^1[89]00\d{6}$/.test(p)) return `${p.slice(0, 4)} ${p.slice(4, 7)} ${p.slice(7)}`;
  if (/^0\d{9}$/.test(p)) return `${p.slice(0, 4)} ${p.slice(4, 7)} ${p.slice(7)}`;
  return p;
}

const accountText = (a: ClaimAccount) => [a.number, a.bank, a.holder].filter(Boolean).join(' · ');

/** Words that name the shop: its name and the first label of each domain ("moda", "modastore"). */
function brandWords(ch: OfficialChannels): string[] {
  const fromName = ch.shopName.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').split(/[^a-z0-9]+/);
  const fromDomains = ch.domains.map((d) => d.split('.')[0]);
  return [...new Set([...fromName, ...fromDomains])].filter((w) => w.length >= 4 && !['www', 'store', 'shop', 'localhost'].includes(w));
}

function officialHost(ch: OfficialChannels, host: string): boolean {
  return ch.domains.some((d) => host === d || host.endsWith(`.${d}`));
}

function officialPage(ch: OfficialChannels, link: ClaimLink): boolean {
  const bare = link.text.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '');
  return ch.pages.some((p) => bare === p || bare.startsWith(`${p}/`) || bare.startsWith(`${p}?`));
}

/** The message presents itself as the shop: names it, its customer care, or one of the shopper's orders. */
function claimsToBeShop(claims: Claims, ch: OfficialChannels): boolean {
  const sender = (claims.claimedSender ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
  return claims.orderNumbers.length > 0 || /cskh|cham soc khach hang|cua hang|\bshop\b/.test(sender) || brandWords(ch).some((w) => sender.includes(w));
}

const isPaid = (s: string) => s === 'paid' || s === 'partially_refunded' || s === 'refunded';
const isRefunded = (s: string) => s === 'refunded' || s === 'partially_refunded';

function orderState(o: OrderFacts): string {
  const parts = [
    o.cancelled ? 'đã hủy' : o.fulfillment === 'fulfilled' ? 'đã giao' : o.fulfillment === 'partial' ? 'đã giao một phần' : 'đang chuẩn bị',
    isRefunded(o.financialStatus)
      ? o.financialStatus === 'refunded'
        ? 'đã hoàn tiền'
        : 'đã hoàn một phần'
      : o.paymentMethod === 'cod' && !isPaid(o.financialStatus)
        ? 'thanh toán khi nhận hàng'
        : isPaid(o.financialStatus)
          ? 'đã thanh toán'
          : 'chưa thanh toán',
  ];
  return `Đơn #${o.number} (đặt ngày ${dateText(o.placedAt)}, ${moneyText(o.totalVnd)}): ${parts.join(', ')}`;
}

export interface CheckContext {
  channels: OfficialChannels;
  /** The shopper's orders named in the message, by number (missing → unverified). */
  orders?: Map<number, OrderCheck>;
  /** Accounts on the shop's warning list (approved decoy evidence), by number. */
  reported?: Map<string, { reports: number; since: string }>;
}

export function checkClaims(claims: Claims, ctx: CheckContext): Verdict {
  const ch = ctx.channels;
  const shop = ch.shopName;
  const findings: Finding[] = [];
  const add = (rule: RuleId, level: FindingLevel, text: string, quote: string | null = null, basis: string | null = null) =>
    findings.push({ rule, level, text, quote, basis });
  const hotlines = ch.phones.map(phoneText).join(', ');
  const sites = ch.domains.filter((d) => d !== 'localhost').join(', ');
  const asShop = claimsToBeShop(claims, ch);
  const r = claims.requests;

  // Requests the shop never makes.
  if (r.otp) add('asks_otp', 'danger', `${shop} không bao giờ hỏi mã OTP hay mã xác nhận, kể cả khi hoàn tiền. Ai có mã này có thể lấy tiền trong tài khoản của bạn.`, r.otp, BASIS.safety);
  if (r.credentials) add('asks_credentials', 'danger', `${shop} không bao giờ hỏi mật khẩu, mã PIN hay thông tin thẻ, và không bảo bạn đăng nhập ở trang hay ứng dụng lạ.`, r.credentials, BASIS.safety);
  if (r.install_app) add('asks_install_app', 'danger', `${shop} không yêu cầu cài ứng dụng, file APK hay phần mềm điều khiển máy qua tin nhắn. Ứng dụng lạ có thể đọc mã OTP và chiếm quyền điện thoại.`, r.install_app, BASIS.safety);

  // Money.
  const official = (a: ClaimAccount) => ch.bankAccounts.some((o) => o.number === a.number);
  const strangers = claims.bankAccounts.filter((a) => !official(a));
  if (r.transfer) {
    if (claims.topic === 'refund') {
      add('fee_first', 'danger', `Nhận hoàn tiền từ ${shop} không bao giờ cần bạn chuyển tiền trước (phí xác minh, phí mở khóa…). Tiền hoàn được trả về đúng phương thức bạn đã thanh toán.`, r.transfer, BASIS.refund);
    } else if (claims.topic === 'prize') {
      add('fee_first', 'danger', `Nhận quà từ ${shop} không bao giờ cần bạn chuyển tiền trước (phí vận chuyển, phí bảo hiểm, phí nhận thưởng…).`, r.transfer, BASIS.safety);
    } else if (claims.topic === 'account') {
      add('fee_first', 'danger', `Mở khóa hay xác minh tài khoản ${shop} không bao giờ cần bạn chuyển tiền.`, r.transfer, BASIS.safety);
    } else if (!claims.bankAccounts.length) {
      add('transfer_request', 'warning', `${shop} không đòi thêm tiền qua tin nhắn: phí giao hàng đã tính trong đơn, và bạn chỉ thanh toán khi đặt hàng trên website hoặc khi nhận hàng.`, r.transfer, BASIS.payment);
    }
  }
  const whereShopPays = ch.bankAccounts.length
    ? `${shop} chỉ nhận tiền vào ${ch.bankAccounts.map((a) => `${a.number} · ${a.bank} · ${a.holder}`).join('; ')}.`
    : `${shop} không nhận tiền vào tài khoản cá nhân.`;
  for (const a of strangers) {
    const rep = ctx.reported?.get(a.number);
    // Seen before: a person confirmed it received scam money. Stronger than "not the shop's".
    if (rep) add('reported_account', 'danger', `Tài khoản ${accountText(a)} đã bị nhân viên ${shop} xác nhận là tài khoản nhận tiền lừa đảo (${rep.reports} lần báo cáo, từ ${dateText(rep.since)}).`, a.number, BASIS.watchlist);
    else add('unofficial_account', r.transfer ? 'danger' : 'warning', `Tài khoản ${accountText(a)} không phải tài khoản của ${shop}. ${whereShopPays}`, a.number, BASIS.channels);
  }
  for (const a of claims.bankAccounts.filter(official)) add('official_account', 'ok', `Tài khoản ${accountText(a)} đúng là tài khoản của ${shop}.`, a.number, BASIS.channels);

  // Links.
  const brands = brandWords(ch);
  for (const link of claims.links) {
    const host = link.host;
    if (!host) continue;
    if (officialHost(ch, host) || officialPage(ch, link)) {
      add('official_link', 'ok', `${host} là kênh chính thức của ${shop}.`, link.text, BASIS.channels);
      continue;
    }
    // "moda-tri-an.top", "modacare-app.com", "shopmoda.vn" — not "accommodation.com".
    const labels = host.split(/[.-]/);
    const brand = brands.find((w) => labels.some((l) => l.startsWith(w) || l.endsWith(w)));
    const onlyOn = sites ? ` ${shop} chỉ gửi link trên ${sites}.` : '';
    if (brand) add('lookalike_link', 'danger', `Tên miền giả mạo: ${host} có chữ "${brand}" nhưng không phải website của ${shop}.${onlyOn}`, link.text, BASIS.channels);
    else if (SHORTENERS.has(host)) add('short_link', asShop ? 'danger' : 'warning', `Link rút gọn ${host} che giấu địa chỉ thật.${onlyOn}`, link.text, BASIS.channels);
    else add('unofficial_link', asShop ? 'danger' : 'warning', `${host} không phải website của ${shop}.${onlyOn}`, link.text, BASIS.channels);
  }

  // Phone numbers.
  for (const p of claims.phones) {
    if (ch.phones.includes(p)) add('official_phone', 'ok', `${phoneText(p)} là hotline của ${shop}.`, phoneText(p), BASIS.channels);
    else add('unofficial_phone', 'warning', `${phoneText(p)} không phải số của ${shop}.${hotlines ? ` Hotline của ${shop}: ${hotlines}.` : ''}`, phoneText(p), BASIS.channels);
  }

  // The shopper's orders.
  for (const n of claims.orderNumbers.slice(0, 3)) {
    const check = ctx.orders?.get(n) ?? { status: 'unverified' as const };
    if (check.status === 'unverified') {
      add('order_unverified', 'info', `Đăng nhập hoặc nhập email đặt hàng để mình đối chiếu với hồ sơ đơn #${n}.`, `#${n}`, null);
      continue;
    }
    if (check.status === 'not_found') {
      add('order_not_found', 'warning', `Không có đơn #${n} trong tài khoản của bạn.`, `#${n}`, BASIS.orders);
      continue;
    }
    const o = check.facts;
    const state = orderState(o);
    const before = findings.length;
    if (claims.topic === 'refund') {
      const refundDue = isRefunded(o.financialStatus) || (o.cancelled && isPaid(o.financialStatus));
      if (!refundDue) add('order_contradiction', 'warning', `${state}. Hồ sơ không có khoản hoàn tiền nào.`, `#${n}`, BASIS.orders);
      const bigger = claims.amounts.find((a) => a.vnd > o.totalVnd);
      if (bigger) add('amount_exceeds_order', 'warning', `Số tiền ${moneyText(bigger.vnd)} lớn hơn giá trị đơn #${n} (${moneyText(o.totalVnd)}).`, bigger.text, BASIS.orders);
    } else if (claims.topic === 'order_problem' && !o.cancelled && o.fulfillment === 'fulfilled') {
      add('order_contradiction', 'warning', `${state}. Hồ sơ không ghi nhận sự cố nào.`, `#${n}`, BASIS.orders);
    } else if ((claims.topic === 'delivery' || claims.topic === 'payment') && r.transfer) {
      if (isPaid(o.financialStatus)) add('order_contradiction', 'warning', `${state}. Đơn đã thanh toán đủ, gồm cả phí giao hàng ${moneyText(o.shippingVnd)}.`, `#${n}`, BASIS.orders);
      else if (o.paymentMethod === 'cod') add('order_contradiction', 'warning', `${state}. Bạn trả ${moneyText(o.totalVnd)} cho người giao khi nhận hàng, không cần chuyển trước.`, `#${n}`, BASIS.orders);
    }
    if (findings.length === before) add('order_matches', 'ok', `${state}.`, `#${n}`, BASIS.orders);
  }

  const alarming = findings.some((f) => f.level === 'danger' || f.level === 'warning');
  if (claims.urgency && alarming) add('urgency', 'info', `Tin nhắn hối thúc ("${claims.urgency}"): kẻ gian thường làm vậy để bạn không kịp kiểm tra.`, claims.urgency, null);

  const rank: Record<FindingLevel, number> = { danger: 0, warning: 1, ok: 2, info: 3 };
  findings.sort((a, b) => rank[a.level] - rank[b.level]);

  const verdict: VerdictCode = findings.some((f) => f.level === 'danger')
    ? 'scam'
    : findings.some((f) => f.level === 'warning')
      ? 'suspicious'
      : findings.some((f) => f.level === 'ok')
        ? 'consistent'
        : 'unknown';

  const call = hotlines ? `gọi hotline ${hotlines} hoặc ` : '';
  // "Don't" only for what this message asks: no "don't click the link" when there is none.
  const danger = (...ids: RuleId[]) => findings.some((f) => f.level === 'danger' && ids.includes(f.rule));
  const donts = [
    danger('short_link', 'unofficial_link', 'lookalike_link') ? 'không bấm link' : null,
    danger('asks_otp') ? 'không đọc mã OTP' : null,
    danger('asks_credentials') ? 'không nhập mật khẩu hay thông tin thẻ' : null,
    danger('asks_install_app') ? 'không cài ứng dụng' : null,
    danger('fee_first', 'unofficial_account', 'reported_account') ? 'không chuyển tiền' : null,
  ].filter((d): d is string => !!d);
  const dontLine = donts.length ? `${donts.join(', ').replace(/^k/, 'K')}.` : 'Không bấm link, không đọc mã OTP, không chuyển tiền.';
  const headline = {
    scam: `Đây là tin nhắn lừa đảo${asShop ? ` mạo danh ${shop}` : ''}.`,
    suspicious: `Tin nhắn có điểm không khớp với thông tin của ${shop}. Đừng làm theo khi chưa kiểm tra.`,
    consistent: `Thông tin trong tin nhắn khớp với kênh chính thức của ${shop}.`,
    unknown: `Mình chưa thấy căn cứ nào để kết luận về tin nhắn này.`,
  }[verdict];
  const advice = {
    scam: [
      dontLine,
      'Nếu lỡ làm theo, gọi ngay ngân hàng hoặc ví điện tử để khóa tài khoản.',
      `Cần hỏi về đơn hàng, ${call}nhắn nhân viên ngay tại đây.`,
    ],
    suspicious: ['Đừng bấm link hay chuyển tiền khi chưa kiểm tra.', `Để chắc chắn, ${call}nhắn nhân viên ngay tại đây.`],
    consistent: ['Dù vậy, đừng bao giờ đưa mã OTP, mật khẩu hay mã PIN cho bất kỳ ai.'],
    unknown: [`Nếu tin nhắn đòi tiền, mã OTP hay mật khẩu, đừng làm theo. ${call ? `Hãy ${call}` : 'Hãy '}nhắn nhân viên ngay tại đây.`],
  }[verdict];

  return { verdict, headline, findings, advice };
}
