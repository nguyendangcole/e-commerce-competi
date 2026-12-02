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
  /** Companies the shop works with (its carriers, the wallets it takes): their own sites and hotlines are not strangers. */
  partners: PartnerChannel[];
  /** Vietnamese banks and their real domains (data/verify/channels.json `banks`). */
  banks: BankChannel[];
  /** Public services scams pose as, and their real domains (data/verify/channels.json `services`). */
  services: ServiceChannel[];
}

export interface PartnerChannel {
  /** "GHN (Giao Hàng Nhanh)". */
  name: string;
  /** What it is to the shop: "đơn vị giao hàng của MODA". */
  role: string;
  /** Their hosts, e.g. "ghn.vn" (subdomains count too). */
  domains: string[];
  /** Digits only. */
  phones: string[];
  /** Words that, as a whole part of a host ("ghtk-giaolai.com"), make it a look-alike of theirs. */
  brands: string[];
}

/** A bank, for spotting look-alikes of it ("techcombank.huy-the-visa-vn.com"). Not a partner of the shop. */
export interface BankChannel {
  /** "Techcombank (Ngân hàng TMCP Kỹ Thương Việt Nam)". */
  name: string;
  /** Its real domains (subdomains count too). */
  domains: string[];
  /** Words that make a host a look-alike of it unless the host is a real bank domain. */
  brands: string[];
}

/**
 * A public service scams pose as ("evn-cskh.top", "dichvucong-vn.com", "vneid.gov-xacthuc.cc"): EVN, the
 * public-service portal, VNeID, VssID. Like a bank, not a partner of the shop.
 */
export interface ServiceChannel extends BankChannel {
  /** A state agency: any .gov.vn host is a real site of the state, never a copy of this one. */
  gov: boolean;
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
    partners: (extra.partners ?? [])
      .map((p) => ({
        name: String(p?.name ?? '').trim(),
        role: String(p?.role ?? '').trim(),
        domains: [...new Set((p?.domains ?? []).map(hostOf).filter((d): d is string => !!d && d.includes('.')))],
        phones: [...new Set((p?.phones ?? []).map(digits).filter((x) => x.length >= 8))],
        brands: [...new Set((p?.brands ?? []).map((b) => String(b).trim().toLowerCase()).filter((b) => b.length >= 3))],
      }))
      .filter((p) => p.name && (p.domains.length || p.phones.length)),
    banks: (extra.banks ?? [])
      .map((b) => ({
        name: String(b?.name ?? '').trim(),
        domains: [...new Set((b?.domains ?? []).map(hostOf).filter((d): d is string => !!d && d.includes('.')))],
        brands: [...new Set((b?.brands ?? []).map((w) => String(w).trim().toLowerCase()).filter((w) => w.length >= 3))],
      }))
      .filter((b) => b.name && b.domains.length),
    services: (extra.services ?? [])
      .map((s) => ({
        name: String(s?.name ?? '').trim(),
        domains: [...new Set((s?.domains ?? []).map(hostOf).filter((d): d is string => !!d && d.includes('.')))],
        brands: [...new Set((s?.brands ?? []).map((w) => String(w).trim().toLowerCase()).filter((w) => w.length >= 3))],
        gov: s?.gov === true,
      }))
      .filter((s) => s.name && (s.domains.length || s.gov) && s.brands.length),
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
  | 'partner_link'
  | 'certified_link'
  | 'bank_link'
  | 'private_chat'
  | 'spoofed_sender'
  | 'paid_sms'
  | 'unofficial_phone'
  | 'official_phone'
  | 'partner_phone'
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
  partners: 'Đối tác chính thức của shop (đơn vị giao hàng, ví điện tử)',
  bankLinks: 'Thông tư 50/2024/TT-NHNN (khoản 3 Điều 17): từ 01/01/2025 ngân hàng không gửi tin nhắn, email có đường link, trừ khi khách yêu cầu',
  shippers: 'Shipper thường gọi từ số di động riêng: dấu hiệu lừa đảo là đòi chuyển khoản, không phải số lạ',
  tinNhiemMang: 'Danh bạ website và tổ chức được Tín Nhiệm Mạng (NCSC) chứng nhận, bản chụp 07/2026 (bộ dữ liệu PhishVN, CC BY 4.0)',
  banks: 'Tên miền chính thức của các ngân hàng: danh bạ Tín Nhiệm Mạng (NCSC) và website hợp lệ trong bộ dữ liệu PhishVN (CC BY 4.0)',
  services: 'Tên miền thật của EVN và các dịch vụ công hay bị giả (Cổng Dịch vụ công, VNeID, VssID): danh bạ Tín Nhiệm Mạng (NCSC), website hợp lệ trong bộ dữ liệu PhishVN (CC BY 4.0) và tên miền .gov.vn chỉ cấp cho cơ quan nhà nước',
  paidSms: 'Cách nhà mạng bán dịch vụ tính phí: dạng "soạn … gửi đầu số" có trong 653 tin hợp lệ và 1 tin rác của bộ dữ liệu SMS (docs/contest/DANH-GIA-DU-LIEU-THAT.md)',
  spoofedSender: 'Tên thương hiệu viết bằng ký tự giả: gặp ở tin lừa đảo thật trong bộ dữ liệu SMS, chưa gặp ở tin hợp lệ nào',
  privateChat: 'Chiêu kéo người nhận sang Zalo hay Telegram riêng, theo cảnh báo của công an và báo chí (docs/contest/KICH-BAN-DEMO.md §6.1) và tin lừa đảo thật trong bộ dữ liệu SMS',
} as const;

/** A site in the Tín Nhiệm Mạng registry (data/verify/tin-nhiem-mang.json). */
export interface CertifiedSite {
  /** The registered domain the host belongs to. */
  domain: string;
  /** The certified organisation, when the directory names it. */
  org: string | null;
}

export interface TrustRegistry {
  /** The certified site this host is, or is a subdomain of; null when it is not certified. */
  find(host: string): CertifiedSite | null;
}

/** The registry from its file: { domains: { "viettel.vn": "Viettel", "mst.gov.vn": null, … } }. */
export function trustRegistry(file: { domains?: Record<string, string | null> } | null | undefined): TrustRegistry {
  const domains = new Map(Object.entries(file?.domains ?? {}));
  return {
    find(host) {
      const labels = host.toLowerCase().replace(/^www\./, '').replace(/\.$/, '').split('.');
      // "my.viettel.vn" → "my.viettel.vn", "viettel.vn"; never a bare TLD.
      for (let i = 0; i < labels.length - 1; i++) {
        const domain = labels.slice(i).join('.');
        if (domains.has(domain)) return { domain, org: domains.get(domain) ?? null };
      }
      return null;
    },
  };
}

// A message signed by a bank (banks may no longer send links: BASIS.bankLinks). Wallets are not banks.
const BANK_SENDER =
  /(?<![\p{L}\d])(?:ngân\s*hàng|vietcombank|vcb|techcombank|tcb|mb\s*bank|mbbank|bidv|agribank|vietinbank|acb|tpbank|vpbank|sacombank|vib|shb|hdbank|ocb|msb|seabank|eximbank|lpbank|scb|nam\s*a\s*bank|bac\s*a\s*bank|pvcombank|abbank|kienlongbank|baovietbank|saigonbank|ncb|pgbank|gpbank|oceanbank|cake|timo)(?![\p{L}\d])/iu;

// Moving the talk to a private Zalo or Telegram chat, read from the message's own words (so it works the
// same whether the LLM or the regex rules read the rest). A verb towards a personal account or a group
// ("nhắn Zalo 09…", "kết bạn Zalo", "vào nhóm Telegram", "liên hệ … (Zalo)"), a number labelled Zalo, or a
// zalo.me / t.me link. Not ZaloPay or a Zalo OA, and not Zalo named as an app ("xem Facebook, Zalo…").
const CHAT_APP = String.raw`(?:zalo(?!\s*(?:pay|oa|official))|za\s*lo|zl|telegram|tele(?!\p{L})|tlg)`;
const PRIVATE_CHAT = new RegExp(
  String.raw`(?:(?:liên\s*hệ|lien\s*he|nhắn(?:\s*tin)?|nhan(?:\s*tin)?|inbox|ib|lbox|kết\s*bạn|ket\s*ban|kb|add|thêm|them|chat|gọi|goi|vào\s*nhóm|vao\s*nhom|tham\s*gia\s*nhóm|tham\s*gia\s*nhom|nhóm|nhom)\s*(?:qua\s*|với\s*|voi\s*|ngay\s*)?\(?\s*${CHAT_APP})|${CHAT_APP}\s*[:(]?\s*(?:\[number\]|\+?\d[\d\s.]{7,})|(?:\[number\]|\+?\d[\d\s.]{7,}\d)\s*\(\s*${CHAT_APP}\s*\)|zalo\.me\/|t\.me\/`,
  'iu',
);
/** What the private chat is for. A strong lure makes it a scam; a loan or an order matter, a warning. */
type ChatLure = 'account_rental' | 'wrong_transfer' | 'investment' | 'job' | 'prize' | 'loan';
const CHAT_LURES: [ChatLure, RegExp, FindingLevel, string][] = [
  ['account_rental', /(?:cho\s*)?thuê\s*(?:lại\s*)?(?:tài\s*khoản|tk|stk)|(?:mua|bán|mượn)\s*(?:lại\s*)?tài\s*khoản\s*ngân\s*hàng|mở\s*hộ\s*tài\s*khoản/iu, 'danger',
    'Thuê, mượn hay mua bán tài khoản ngân hàng bị pháp luật cấm: tài khoản đó sẽ được dùng để nhận tiền lừa đảo, và người cho thuê có thể bị xử lý.'],
  ['wrong_transfer', /(?:nhận|chuyển)\s*nhầm/iu, 'danger',
    'Báo "chuyển nhầm tiền" rồi kéo sang Zalo hay Telegram để "hướng dẫn hoàn trả" là chiêu lừa. Nếu thật sự nhận nhầm, chỉ làm việc với ngân hàng của bạn.'],
  ['investment', /chứng\s*khoán|đầu\s*tư|lợi\s*nhuận|sinh\s*lời|khuyến\s*nghị|tiền\s*(?:ảo|số)|crypto|forex|usdt|(?<!\p{L})coin(?!\p{L})|cam\s*kết\s*(?:lãi|lời)/iu, 'danger',
    'Hứa lợi nhuận cao hay "khuyến nghị thắng" rồi mời vào nhóm Zalo hay Telegram riêng là dấu hiệu lừa đảo đầu tư.'],
  ['job', /tuyển|cộng\s*tác\s*viên|(?<!\p{L})ctv(?!\p{L})|việc\s*(?:làm|nhẹ)|làm\s*(?:thêm|việc\s*tại\s*nhà|tại\s*nhà|nhiệm\s*vụ)|bán\s*thời\s*gian|thu\s*nhập|tiền\s*lương|lương\s*(?:cao|\[money\]|\d)|hoa\s*hồng|nhiệm\s*vụ|thù\s*lao|chốt\s*đơn|nhận\s*việc/iu, 'danger',
    'Việc làm online trả công cao rồi kéo sang Zalo hay Telegram để "giao nhiệm vụ" là chiêu lừa nạp tiền làm nhiệm vụ mà công an đã nhiều lần cảnh báo.'],
  ['prize', /tri\s*ân|trúng\s*thưởng|được\s*tặng|nhận\s*quà|phần\s*quà|giải\s*thưởng|quà\s*tặng/iu, 'danger',
    'Quà hay giải thưởng mà phải liên hệ Zalo hay Telegram cá nhân để "xác nhận" là chiêu lừa thu phí nhận quà.'],
  ['loan', /(?<!\p{L})vay(?!\p{L})|giải\s*ngân|khoản\s*vay|hạn\s*mức/iu, 'warning',
    'Cho vay qua Zalo hay Telegram, không qua ngân hàng hay công ty tài chính có giấy phép, thường là tín dụng đen.'],
];

// Signing up to a carrier's paid service by SMS: "soạn VIP1 gửi 9029 (5.000đ)". In the SMS dataset 653
// legitimate carrier messages and 1 spam did this (docs/contest/DANH-GIA-DU-LIEU-THAT.md): it is how carriers
// sell add-on services, not a scam, though it does cost money and can renew itself.
const PAID_SMS = /(?:soạn|soan)\s+(?:tin\s+)?[^\s,.]{1,15}\s+(?:gửi|gui)\s+(?:\[number\]|\d{3,5})(?!\d)/iu;
// The price as the message writes it: "(5.000đ)", "([MONEY])", "5.000đ/ngày", "Cước [MONEY]/7 ngày".
const SMS_PRICE = /\(\s*(?:\[money\]|\d[\d.,]*\s*(?:đ|d|vnđ|vnd|đồng))[^)]{0,20}\)|(?:\[money\]|\d[\d.,]*\s*(?:đ|vnđ|đồng))\s*\/\s*(?:\d+\s*)?(?:ngày|ngay|tuần|tuan|tháng|thang|tin|lần|lan|\[time\])/iu;
// Money beyond that SMS fee: a bank transfer, an account, a QR code, scratch-card codes.
const REAL_PAYMENT = /chuyển\s*(?:khoản|tiền)|chuyen\s*(?:khoan|tien)|(?<!\p{L})(?:ck|stk)(?!\p{L})|số\s*tài\s*khoản|tài\s*khoản\s*ngân\s*hàng|quét|thẻ\s*cào|mã\s*thẻ|the\s*cao|ma\s*the/iu;

/** The "soạn … gửi <short code>" words of a paid-SMS offer and the price it gives; null when there are none. */
export function paidSmsOf(text: string): { quote: string; price: string | null } | null {
  const t = text.normalize('NFC');
  const hit = PAID_SMS.exec(t);
  return hit ? { quote: hit[0], price: SMS_PRICE.exec(t)?.[0] ?? null } : null;
}

/** The words that move the talk to Zalo or Telegram, and what the message offers there; null when it does not. */
export function privateChatOf(text: string): { quote: string; lure: ChatLure | null } | null {
  const t = text.normalize('NFC').toLowerCase();
  const hit = PRIVATE_CHAT.exec(t);
  if (!hit) return null;
  return { quote: text.normalize('NFC').slice(hit.index, hit.index + hit[0].length), lure: CHAT_LURES.find(([, re]) => re.test(t))?.[0] ?? null };
}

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

/** At most one edit apart: a letter changed, added, dropped, or two neighbours swapped ("vletcombank"). */
function oneEditApart(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length] <= 1;
}

/**
 * A name misspelt by one letter at the start or end of a part of the host: "vletcombank.com",
 * "techconbank.vn-nt.xyz", "vietconbank1", "giaohangtletkiem.com". Only names of 8 letters or more: a
 * shorter one is one letter away from ordinary words. On PhishVN it caught 30 phishing hosts and none of
 * 16,280 legitimate ones (docs/contest/DANH-GIA-DU-LIEU-THAT.md). Returns the misspelt piece.
 */
function misspelt(labels: string[], word: string): string | null {
  if (word.length < 8) return null;
  for (const l of labels) {
    if (l.includes(word)) continue;
    for (const n of [word.length - 1, word.length, word.length + 1]) {
      if (n > l.length) continue;
      for (const piece of new Set([l.slice(0, n), l.slice(l.length - n)])) if (oneEditApart(piece, word)) return piece;
    }
  }
  return null;
}

// Characters that pass for letters: digits and symbols ("v1etc0mbank", "Zal0Pay", "Fa¢eb00k") and
// Cyrillic or Greek look-alikes (a Cyrillic "і" in "vіetcombank"). "1" reads as "i" or "l", tried both.
const STAND_INS: Record<string, string> = {
  '0': 'o', '3': 'e', '4': 'a', '5': 's', '7': 't', $: 's', '@': 'a', '¢': 'c', '€': 'e', '|': 'l',
  а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', х: 'x', у: 'y', і: 'i', ј: 'j', ѕ: 's', ԁ: 'd', һ: 'h', ӏ: 'l', ο: 'o', ν: 'v', α: 'a', ı: 'i',
};
/** How a word reads with its stand-in characters taken as letters, and "rn", "vv", "cl" as "m", "w", "d"; never the word itself. */
function readings(word: string): string[] {
  const lower = word.toLowerCase();
  const base = [...lower].map((c) => STAND_INS[c] ?? c).join('');
  const out = new Set<string>();
  for (const v of [base, base.replace(/rn/g, 'm').replace(/vv/g, 'w').replace(/cl/g, 'd')]) for (const one of ['i', 'l']) out.add(v.replace(/1/g, one));
  out.delete(lower);
  return [...out];
}

// Brands people expect a message to be signed by, besides the shop, its partners and the banks.
const SENDER_BRANDS = [
  'zalopay', 'zalo', 'momo', 'viettel', 'viettelpay', 'viettelmoney', 'vnpay', 'shopeepay', 'shopee', 'lazada', 'tiki', 'tiktok', 'facebook',
  'telegram', 'google', 'apple', 'icloud', 'netflix', 'grab', 'evn', 'vneid', 'bhxh', 'fpt', 'vnpt', 'mobifone', 'vinaphone', 'garena', 'paypal',
];

/**
 * A bracketed sender tag that spells a brand with stand-in characters: "[M0M0]", "[Zal0Pay_Care]",
 * "[VlETCOMBANK]" (an l for an I), "[Fa¢eb00k-Care]". 16 scams of the SMS train split and no legitimate
 * message did this (docs/contest/DANH-GIA-DU-LIEU-THAT.md). A brand spelt right ("[MoMo]", "[VCB]") or one
 * that really has digits ("[F88]", "[9Pay]") is not.
 */
export function spoofedSender(text: string, ch: OfficialChannels): { tag: string; piece: string; brand: string } | null {
  const tag = /^\s*\[([^\]\n]{2,40})\]/.exec(text)?.[1];
  if (!tag) return null;
  const known = new Set([...brandWords(ch), ...ch.partners.flatMap((p) => p.brands), ...ch.banks.flatMap((b) => b.brands), ...SENDER_BRANDS]);
  for (const piece of tag.split(/[\s_\-.:/]+/)) {
    if (piece.length < 3 || known.has(piece.toLowerCase())) continue;
    const lForI = piece.replace(/l(?=[A-Z])|(?<=[A-Z])l/g, 'I').toLowerCase();
    const brand = [...readings(piece), lForI].find((r) => r !== piece.toLowerCase() && known.has(r));
    if (brand) return { tag, piece, brand };
  }
  return null;
}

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

/**
 * The message presents itself as the shop: names it, or one of the shopper's orders, or "customer care"
 * about an order, a refund, a delivery, a payment, a prize or the account. Plain "CSKH" about nothing in
 * particular is not enough: every telco signs its offers that way (real SMS,
 * docs/contest/DANH-GIA-DU-LIEU-THAT.md). A payment stays in: "CSKH điện lực" asking to pay a bill is a scam.
 */
function claimsToBeShop(claims: Claims, ch: OfficialChannels, carrierOffer = false): boolean {
  const sender = (claims.claimedSender ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
  const generic = /cskh|cham soc khach hang|cua hang|\bshop\b/.test(sender);
  // A carrier's paid-SMS offer signs "CSKH" too ("Triệu quà tri ân" from VinaPhone): only the shop's name or an order counts there.
  return claims.orderNumbers.length > 0 || brandWords(ch).some((w) => sender.includes(w)) || (generic && claims.topic !== 'other' && !carrierOffer);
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
  /** Sites certified by Tín Nhiệm Mạng (trustRegistry). Without it every unknown link is a stranger's. */
  certified?: TrustRegistry;
  /** The message as pasted, for the rules that read its wording (privateChatOf). */
  text?: string;
}

export function checkClaims(claims: Claims, ctx: CheckContext): Verdict {
  const ch = ctx.channels;
  const shop = ch.shopName;
  const findings: Finding[] = [];
  const add = (rule: RuleId, level: FindingLevel, text: string, quote: string | null = null, basis: string | null = null) =>
    findings.push({ rule, level, text, quote, basis });
  const hotlines = ch.phones.map(phoneText).join(', ');
  const sites = ch.domains.filter((d) => d !== 'localhost').join(', ');
  const paidSms = ctx.text ? paidSmsOf(ctx.text) : null;
  const asShop = claimsToBeShop(claims, ch, !!paidSms);
  const r = claims.requests;
  // The SMS fee of a paid-SMS offer is not a transfer, whoever read the message (the LLM tends to call it
  // one): only a real payment (a bank transfer, an account, a QR, card codes) keeps the money rules.
  const smsFeeOnly = !!paidSms && !!r.transfer && !REAL_PAYMENT.test(r.transfer) && !claims.bankAccounts.length;
  const transfer = smsFeeOnly ? undefined : r.transfer;

  // Requests the shop never makes.
  if (r.otp) add('asks_otp', 'danger', `${shop} không bao giờ hỏi mã OTP hay mã xác nhận, kể cả khi hoàn tiền. Ai có mã này có thể lấy tiền trong tài khoản của bạn.`, r.otp, BASIS.safety);
  if (r.credentials) add('asks_credentials', 'danger', `${shop} không bao giờ hỏi mật khẩu, mã PIN hay thông tin thẻ, và không bảo bạn đăng nhập ở trang hay ứng dụng lạ.`, r.credentials, BASIS.safety);
  // A telco or wallet inviting you to its own app is ordinary (real SMS): only an APK, a remote-control
  // app, or the shop asking is a scam on its own; any other install request is a warning.
  if (r.install_app && (asShop || /\bapk\b|teamviewer|ultraviewer|anydesk|điều\s*khiển/iu.test(r.install_app))) {
    add('asks_install_app', 'danger', `${shop} không yêu cầu cài ứng dụng, file APK hay phần mềm điều khiển máy qua tin nhắn. Ứng dụng lạ có thể đọc mã OTP và chiếm quyền điện thoại.`, r.install_app, BASIS.safety);
  } else if (r.install_app) {
    add('asks_install_app', 'warning', 'Chỉ cài ứng dụng từ App Store hoặc Google Play, đừng cài theo đường link hay file gửi qua tin nhắn. Ứng dụng lạ có thể đọc mã OTP và chiếm quyền điện thoại.', r.install_app, BASIS.safety);
  }

  // A sender tag that spells a brand with stand-in characters ("[Zal0Pay_Care]", "[M0M0]").
  const spoof = ctx.text ? spoofedSender(ctx.text, ch) : null;
  if (spoof) {
    add('spoofed_sender', 'danger', `Tên người gửi "${spoof.piece}" viết bằng ký tự giả (như số 0 thay chữ o, chữ l thay chữ I) để trông như "${spoof.brand}". Doanh nghiệp thật không viết sai tên mình trong tin nhắn.`, `[${spoof.tag}]`, BASIS.spoofedSender);
  }

  // A private Zalo or Telegram chat, with what it is for. On its own it says nothing (Vietnamese shops and
  // clinics give their Zalo every day); with a lure it is the scam's next step.
  const chat = ctx.text ? privateChatOf(ctx.text) : null;
  if (chat) {
    const lure = chat.lure ? CHAT_LURES.find(([id]) => id === chat.lure) : null;
    if (lure) add('private_chat', lure[2], lure[3], chat.quote, BASIS.privateChat);
    else if (asShop) {
      add('private_chat', 'warning', `Tin mời nhắn Zalo hay Telegram riêng để xử lý đơn hay hoàn tiền. Đừng trao đổi với người lạ ở đó: hãy liên hệ ${shop} qua kênh chính thức${hotlines ? ` (hotline ${hotlines})` : ''}.`, chat.quote, BASIS.privateChat);
    }
  }

  // Money.
  const official = (a: ClaimAccount) => ch.bankAccounts.some((o) => o.number === a.number);
  const strangers = claims.bankAccounts.filter((a) => !official(a));
  if (transfer) {
    if (claims.topic === 'refund') {
      add('fee_first', 'danger', `Nhận hoàn tiền từ ${shop} không bao giờ cần bạn chuyển tiền trước (phí xác minh, phí mở khóa…). Tiền hoàn được trả về đúng phương thức bạn đã thanh toán.`, transfer, BASIS.refund);
    } else if (claims.topic === 'prize') {
      add('fee_first', 'danger', `Nhận quà từ ${shop} không bao giờ cần bạn chuyển tiền trước (phí vận chuyển, phí bảo hiểm, phí nhận thưởng…).`, transfer, BASIS.safety);
    } else if (claims.topic === 'account') {
      add('fee_first', 'danger', `Mở khóa hay xác minh tài khoản ${shop} không bao giờ cần bạn chuyển tiền.`, transfer, BASIS.safety);
    } else if (!claims.bankAccounts.length) {
      add('transfer_request', 'warning', `${shop} không đòi thêm tiền qua tin nhắn: phí giao hàng đã tính trong đơn, và bạn chỉ thanh toán khi đặt hàng trên website hoặc khi nhận hàng.`, transfer, BASIS.payment);
    }
  }
  // A paid-SMS offer: a note on what it costs and how to stop it, or a warning when it claims to be the shop.
  // Not when the message also asks for a real payment: the money rules above already speak, and a note
  // saying "not a transfer" would read as reassurance next to them.
  if (paidSms && (smsFeeOnly || !r.transfer) && !claims.bankAccounts.length) {
    const price = paidSms.price ? ` Cước ghi trong tin: ${paidSms.price}.` : '';
    if (asShop) {
      add('paid_sms', 'warning', `Tin tự nhận là ${shop} nhưng mời "${paidSms.quote}", một đầu số tính phí. Đừng soạn khi chưa hỏi ${shop}${hotlines ? ` qua hotline ${hotlines}` : ''}.${price}`, paidSms.quote, BASIS.paidSms);
    } else {
      add(
        'paid_sms',
        'info',
        `Tin mời "${paidSms.quote}": đây là cách đăng ký một dịch vụ tính phí qua tin nhắn, thường của nhà mạng. Không phải chuyển khoản, nhưng tiền sẽ bị trừ vào tài khoản điện thoại, theo từng tin hoặc từng ngày, và gói có thể tự gia hạn.${price} Chỉ soạn khi đã hiểu cước; nếu lỡ đăng ký, gọi tổng đài chăm sóc khách hàng của nhà mạng để kiểm tra và hủy các dịch vụ đang bị trừ tiền.`,
        paidSms.quote,
        BASIS.paidSms,
      );
    }
  }
  const whereShopPays = ch.bankAccounts.length
    ? `${shop} chỉ nhận tiền vào ${ch.bankAccounts.map((a) => `${a.number} · ${a.bank} · ${a.holder}`).join('; ')}.`
    : `${shop} không nhận tiền vào tài khoản cá nhân.`;
  for (const a of strangers) {
    const rep = ctx.reported?.get(a.number);
    // Seen before: a person confirmed it received scam money. Stronger than "not the shop's".
    if (rep) add('reported_account', 'danger', `Tài khoản ${accountText(a)} đã bị nhân viên ${shop} xác nhận là tài khoản nhận tiền lừa đảo (${rep.reports} lần báo cáo, từ ${dateText(rep.since)}).`, a.number, BASIS.watchlist);
    else add('unofficial_account', transfer ? 'danger' : 'warning', `Tài khoản ${accountText(a)} không phải tài khoản của ${shop}. ${whereShopPays}`, a.number, BASIS.channels);
  }
  for (const a of claims.bankAccounts.filter(official)) add('official_account', 'ok', `Tài khoản ${accountText(a)} đúng là tài khoản của ${shop}.`, a.number, BASIS.channels);

  // Links.
  const brands = brandWords(ch);
  const partnerOf = (host: string) => ch.partners.find((p) => p.domains.some((d) => host === d || host.endsWith(`.${d}`)));
  const fromBank = BANK_SENDER.test(claims.claimedSender ?? '');
  // The banks and the public services scams pose as: whose real domain a host is, whose name a copy carries.
  const orgs = [
    ...ch.banks.map((b) => ({ ...b, gov: false, basis: BASIS.banks as string })),
    ...(ch.services ?? []).map((s) => ({ ...s, basis: BASIS.services as string })),
  ];
  type Org = (typeof orgs)[number];
  const orgOf = (host: string) => orgs.find((o) => o.domains.some((d) => host === d || host.endsWith(`.${d}`)));
  // "(evn.com.vn, evnhanoi.vn)", "(vneid.gov.vn, dancuquocgia.gov.vn hay một website .gov.vn khác)".
  const realSites = (o: Org) => {
    const known = o.domains.slice(0, 2).join(', ');
    const state = o.gov ? (known ? ' hay một website .gov.vn khác' : 'các website .gov.vn') : '';
    return known || state ? ` (${known}${state})` : '';
  };
  // Longest word first: "acbbank.xyz" copies ACB, not CBBank; "baovietbank-vay.com" BAOVIET Bank, not Vietbank.
  const orgWords = orgs.flatMap((org) => org.brands.map((word) => ({ word, org }))).sort((a, b) => b.word.length - a.word.length);
  // Every long name a host could misspell, with whose it is: the shop's, its partners', the banks', the services'.
  const named = [
    ...brands.map((word) => ({ word, name: shop, domains: ch.domains.filter((d) => d !== 'localhost'), basis: BASIS.channels as string, gov: false })),
    ...ch.partners.flatMap((p) => p.brands.map((word) => ({ word, name: p.name, domains: p.domains, basis: BASIS.partners as string, gov: false }))),
    ...orgWords.map(({ word, org }) => ({ word, name: org.name, domains: org.domains, basis: org.basis, gov: org.gov })),
  ];
  const spellable = named.filter((x) => x.word.length >= 8);
  // Names faked with stand-in characters: from 4 letters ("m0m0"), since a stand-in is itself the oddity.
  const readable = named.filter((x) => x.word.length >= 4).sort((a, b) => b.word.length - a.word.length);
  for (const link of claims.links) {
    const host = link.host;
    if (!host) continue;
    if (officialHost(ch, host) || officialPage(ch, link)) {
      add('official_link', 'ok', `${host} là kênh chính thức của ${shop}.`, link.text, BASIS.channels);
      continue;
    }
    const partner = partnerOf(host);
    if (partner) {
      add('partner_link', 'ok', `${host} là website chính thức của ${partner.name}${partner.role ? `, ${partner.role}` : ''}.`, link.text, BASIS.partners);
      continue;
    }
    // A site Tín Nhiệm Mạng certifies, in a message that does not pretend to be the shop or a bank, is a
    // note, not a warning: on real SMS a third of the genuine messages with a link point to one
    // (docs/contest/DANH-GIA-DU-LIEU-THAT.md). The shop links only to its own sites and banks send no
    // links at all (BASIS.bankLinks), so those two keep their rules. It comes before the look-alike
    // check: a certified "momo…" site is a real organisation, not a copy. A bank's real domain that the
    // registry lacks (bidv.vn, techcombank.com) is the same kind of note.
    const realOrg = orgOf(host);
    const site = asShop || fromBank ? null : (ctx.certified?.find(host) ?? null);
    if (site || (realOrg && !asShop && !fromBank)) {
      const mayBeFake = 'Mình chỉ kiểm tra được tên miền, không biết tin nhắn có đúng do họ gửi hay không: nếu cần, hãy tự mở ứng dụng hoặc gõ địa chỉ thay vì bấm link.';
      add(
        'certified_link',
        'info',
        site
          ? `${host} là website ${site.org ? `của ${site.org}, ` : ''}đã được Tín Nhiệm Mạng (NCSC) chứng nhận. ${mayBeFake}`
          : `${host} là website chính thức của ${realOrg?.name}. ${mayBeFake}`,
        link.text,
        site ? BASIS.tinNhiemMang : (realOrg?.basis ?? BASIS.banks),
      );
      continue;
    }
    // "moda-tri-an.top", "modacare-app.com", "shopmoda.vn" — not "accommodation.com".
    const labels = host.split(/[.-]/);
    const brand = brands.find((w) => labels.some((l) => l.startsWith(w) || l.endsWith(w)));
    // "ghtk-giaolai.com", "momo-hoantien.top", and run together: "ghtk247.com", "momoshopvip.com",
    // "hoantienmomo247.weebly.com". On PhishVN (docs/contest/DANH-GIA-DU-LIEU-THAT.md) a whole part alone
    // missed 30 of 35 verified phishing hosts with a partner's name; run together, 4 of 16,410 legitimate
    // hosts are flagged (momondo.nl, momoniji.com…). A 3-letter name ("ghn") counts only whole or with
    // digits ("ghn888.com"), so "ghnews.com" and "vienthonghn.vn" stay someone else.
    const usesBrand = (b: string) =>
      labels.some((l) => l === b || (b.length >= 4 ? l.includes(b) : l.startsWith(b) && /^\d+$/.test(l.slice(b.length))));
    const copied = brand ? null : ch.partners.find((p) => p.brands.some(usesBrand));
    // A bank's name on a host that is not a real bank domain: "techcombank.huy-the-visa-vn.com",
    // "acb-vip.com", "vcb-baomat.top", "vietcombank247.com.vn" (PhishVN, docs/contest/DANH-GIA-DU-LIEU-THAT.md).
    // A state agency's own site is not a copy of another ("dichvucong.bocongan.gov.vn", "dichvucong.cantho.gov.vn").
    const stateSite = /(?:^|\.)gov\.vn$/.test(host);
    const mayCopy = (o: { gov: boolean }) => !(stateSite && o.gov);
    // Also a public service's name: "evn-cskh.top", "dichvucong-vn.com", "vneid.gov-xacthuc.cc" (SMS train split, PhishVN).
    const fakeOrg = brand || copied || realOrg ? null : orgWords.find(({ word, org }) => mayCopy(org) && usesBrand(word));
    // Misspelt by one letter ("vletcombank", "giaohangtletkiem"), when no name is there exactly. A host
    // written with non-Latin letters is read for stand-ins first, below, and shown as written, not as xn--.
    const written = link.text.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').split(/[/?#:@]/)[0].toLowerCase();
    const foreign = /[^\x00-\x7f]/.test(written);
    let typo: { piece: string; word: string; name: string; domains: string[]; basis: string; glyph?: boolean } | null = null;
    if (!brand && !copied && !realOrg && !fakeOrg && !foreign) {
      for (const s of spellable) {
        if (!mayCopy(s)) continue;
        const piece = misspelt(labels, s.word);
        if (piece) {
          typo = { piece, ...s };
          break;
        }
      }
    }
    // Then letters faked by other characters: "vietcornbank" (rn for m), "v1etc0mbank", a Cyrillic "і" (read
    // from the host as written, before the URL parser turns it into xn--). Only as a last check: it found no
    // extra case in PhishVN, so it is a guard for what the data does not show yet.
    if (!brand && !copied && !realOrg && !fakeOrg && !typo) {
      outer: for (const piece of written.split(/[.-]/)) {
        for (const read of readings(piece)) {
          const s = readable.find((x) => mayCopy(x) && (read.includes(x.word) || (x.word.length >= 8 && misspelt([read], x.word))));
          if (s) {
            typo = { piece, ...s, glyph: true };
            break outer;
          }
        }
      }
    }
    const typoText = typo
      ? `có "${typo.piece}" ${typo.glyph ? `giả chữ "${typo.word}" bằng ký tự trông giống chữ thật` : `gần giống "${typo.word}" (khác một chữ)`} nhưng không phải website của ${typo.name}${typo.domains.length ? ` (${typo.domains.slice(0, 2).join(', ')})` : ''}.`
      : '';
    const onlyOn = sites ? ` ${shop} chỉ gửi link trên ${sites}.` : '';
    if (brand) add('lookalike_link', 'danger', `Tên miền giả mạo: ${host} có chữ "${brand}" nhưng không phải website của ${shop}.${onlyOn}`, link.text, BASIS.channels);
    else if (copied) {
      const word = copied.brands.find(usesBrand);
      add('lookalike_link', 'danger', `Tên miền giả mạo: ${host} có chữ "${word}" nhưng không phải website của ${copied.name}${copied.domains.length ? ` (${copied.domains.join(', ')})` : ''}.`, link.text, BASIS.partners);
    } else if (fromBank) {
      // Signed by a bank: the banks' rule stays the finding (any link is already enough), and says so
      // when the host is also a look-alike of a bank.
      const copy = fakeOrg
        ? ` Tên miền này có chữ "${fakeOrg.word}" nhưng không phải website của ${fakeOrg.org.name}${realSites(fakeOrg.org)}.`
        : typo
          ? ` Tên miền này ${typoText}`
          : '';
      add('bank_link', 'danger', `Tin tự nhận là ${claims.claimedSender} nhưng có đường link ${host}. Từ 01/01/2025 ngân hàng không gửi tin nhắn hay email có link, trừ khi bạn tự yêu cầu.${copy}`, link.text, BASIS.bankLinks);
    } else if (fakeOrg) {
      add('lookalike_link', 'danger', `Tên miền giả mạo: ${host} có chữ "${fakeOrg.word}" nhưng không phải website của ${fakeOrg.org.name}${realSites(fakeOrg.org)}.`, link.text, fakeOrg.org.basis);
    } else if (typo) {
      add('lookalike_link', 'danger', `Tên miền giả mạo: ${foreign ? written : host} ${typoText}`, link.text, typo.basis);
    } else if (SHORTENERS.has(host)) add('short_link', asShop ? 'danger' : 'warning', `Link rút gọn ${host} che giấu địa chỉ thật.${onlyOn}`, link.text, BASIS.channels);
    else add('unofficial_link', asShop ? 'danger' : 'warning', `${host} không phải website của ${shop}.${onlyOn}`, link.text, BASIS.channels);
  }

  // Phone numbers. A shipper calling about a delivery from their own mobile is normal (BASIS.shippers):
  // with nothing asked and no bad link, an unknown mobile there is only worth a note.
  const badLink = findings.some((f) => f.level === 'danger' || f.rule === 'short_link' || f.rule === 'unofficial_link');
  const asksNothing = !r.otp && !transfer && !r.credentials && !r.install_app && !claims.bankAccounts.length;
  const shipperCall = claims.topic === 'delivery' && asksNothing && !badLink;
  for (const p of claims.phones) {
    const partner = ch.partners.find((x) => x.phones.includes(p));
    if (ch.phones.includes(p)) add('official_phone', 'ok', `${phoneText(p)} là hotline của ${shop}.`, phoneText(p), BASIS.channels);
    else if (partner) add('partner_phone', 'ok', `${phoneText(p)} là tổng đài của ${partner.name}.`, phoneText(p), BASIS.partners);
    else if (shipperCall && /^0\d{9}$/.test(p)) {
      add('unofficial_phone', 'info', `${phoneText(p)} không phải hotline của ${shop}. Shipper thường gọi từ số di động riêng nên số lạ chưa phải dấu hiệu lừa đảo; đừng chuyển khoản trước cho shipper.`, phoneText(p), BASIS.shippers);
    } else add('unofficial_phone', 'warning', `${phoneText(p)} không phải số của ${shop}.${hotlines ? ` Hotline của ${shop}: ${hotlines}.` : ''}`, phoneText(p), BASIS.channels);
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
    } else if ((claims.topic === 'delivery' || claims.topic === 'payment') && transfer) {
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
    danger('short_link', 'unofficial_link', 'lookalike_link', 'bank_link') ? 'không bấm link' : null,
    danger('asks_otp') ? 'không đọc mã OTP' : null,
    danger('asks_credentials') ? 'không nhập mật khẩu hay thông tin thẻ' : null,
    danger('asks_install_app') ? 'không cài ứng dụng' : null,
    danger('fee_first', 'unofficial_account', 'reported_account') ? 'không chuyển tiền' : null,
    danger('private_chat') ? 'không kết bạn hay nhắn tin với họ qua Zalo, Telegram' : null,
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
