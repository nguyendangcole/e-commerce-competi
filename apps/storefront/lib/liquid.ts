/**
 * Liquid filter equivalents used when porting the Aura Fashion snippets.
 * Each function is named after the filter it replaces, so `{{ x | money }}`
 * becomes `money(x)` and the port can be checked against the original line by line.
 */
import type { Image } from './types';

// Vietnamese separators (199.000₫): what the shop's money_format says, for the many money() calls that don't pass it.
export const DEFAULT_MONEY_FORMAT = '{{amount_no_decimals_with_comma_separator}}₫';

function delimit(n: number, precision: number, thousands: string, decimal: string) {
  const fixed = Math.abs(n).toFixed(precision);
  const [whole, frac] = fixed.split('.');
  return (n < 0 ? '-' : '') + whole.replace(/\B(?=(\d{3})+(?!\d))/g, thousands) + (frac ? decimal + frac : '');
}

/** `| money` — amount is in subunits (×100), same algorithm as theme.formatMoney. */
export function money(amount: number | null | undefined, format: string = DEFAULT_MONEY_FORMAT): string {
  const value = (Number(amount) || 0) / 100;
  return format.replace(/\{\{\s*(\w+)\s*\}\}/, (_, placeholder: string) => {
    switch (placeholder) {
      case 'amount':
        return delimit(value, 0, ',', '.');
      case 'amount_with_comma_separator':
        return delimit(value, 0, '.', ',');
      case 'amount_no_decimals_with_comma_separator':
        return delimit(value, 0, '.', ',');
      default:
        return delimit(value, 0, ',', '.');
    }
  });
}

/** `| handleize` — Vietnamese-aware slug: "Áo thun" → "ao-thun". */
export function handleize(input: string | null | undefined): string {
  return String(input ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export type ImgSize =
  | 'pico' | 'icon' | 'thumb' | 'small' | 'compact' | 'medium' | 'large'
  | 'grande' | '1024x1024' | '2048x2048' | 'master';

/**
 * Product photos uploaded by scripts/upload-yody-images.mjs exist at two
 * widths, …/w1000/<SKU>/… and …/w480/<SKU>/… (WebP); the database stores the
 * w1000 URL.
 */
const W1000 = /\/w1000\/(?=[^?#]+\.webp(?:[?#]|$))/;
const SMALL_SIZES = new Set<ImgSize>(['pico', 'icon', 'thumb', 'small', 'compact', 'medium', 'large']);

/**
 * `| img_url: size`. Haravan's CDN resized by filename suffix; our images can
 * live anywhere (Supabase Storage, the CDN from the import file, Pexels). Photos
 * with a w480 copy (see W1000) return it for sizes up to `large`; every other
 * image returns its original URL whatever the size.
 */
export function imgUrl(image: Image | string | null | undefined, size: ImgSize = 'grande'): string {
  if (!image) return '';
  const src = typeof image === 'string' ? image : image.src;
  return SMALL_SIZES.has(size) && W1000.test(src) ? src.replace(W1000, '/w480/') : src;
}

/**
 * snippets/image-srcset.liquid. Photos with two widths (see W1000) list both;
 * any other image is a single un-resized source, so the ladder collapses to one
 * entry.
 */
export function imageSrcset(image: Image | string | null | undefined, ratioW = 3, ratioH = 4): string {
  if (!image) return '';
  const src = typeof image === 'string' ? image : image.src;
  if (W1000.test(src)) return `${src.replace(W1000, '/w480/')} 480w, ${src} 1000w`;
  let rw = ratioW;
  const rh = ratioH;
  if (rw > rh) rw = rh;
  const ladder: [ImgSize, number][] = [['compact', 160], ['medium', 240], ['large', 480], ['grande', 600], ['1024x1024', 1024]];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const [size, w] of ladder) {
    const url = imgUrl(image, size);
    if (seen.has(url)) continue;
    seen.add(url);
    out.push(`${url} ${Math.round((w * rw) / rh)}w`);
  }
  // A single un-resized source: describe it at its largest slot.
  if (out.length === 1) return `${imgUrl(image)} ${Math.round((1024 * rw) / rh)}w`;
  return out.join(', ');
}

/** `| strip_html` */
export function stripHtml(html: string | null | undefined): string {
  return String(html ?? '')
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

/** `| truncate: n` (Liquid counts the ellipsis inside n). */
export function truncate(input: string | null | undefined, n = 50, ellipsis = '...'): string {
  const s = String(input ?? '');
  if (s.length <= n) return s;
  return s.slice(0, Math.max(0, n - ellipsis.length)) + ellipsis;
}

/** `| truncatewords: n` */
export function truncatewords(input: string | null | undefined, n = 15, ellipsis = '...'): string {
  const words = String(input ?? '').split(/\s+/).filter(Boolean);
  if (words.length <= n) return words.join(' ');
  return words.slice(0, n).join(' ') + ellipsis;
}

/** `| newline_to_br` (output must go through dangerouslySetInnerHTML). */
export function newlineToBr(input: string | null | undefined): string {
  return escapeHtml(String(input ?? '')).replace(/\r?\n/g, '<br />\n');
}

/** `| escape` — only needed for strings injected as HTML; JSX escapes on its own. */
export function escapeHtml(input: string | null | undefined): string {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** `| json` — safe inside an inline <script>. */
export function json(value: unknown): string {
  return JSON.stringify(value ?? null)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(new RegExp(String.fromCharCode(0x2028), 'g'), '\\u2028')
    .replace(new RegExp(String.fromCharCode(0x2029), 'g'), '\\u2029');
}

/** `| date: format` — the strftime subset the theme uses (%d %m %Y %H %M %b %B). */
export function date(input: string | Date | null | undefined, format = '%d/%m/%Y'): string {
  if (!input) return '';
  const d = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return '';
  // Store time is Vietnam (UTC+7) regardless of where the server runs.
  const local = new Date(d.getTime() + 7 * 3600 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  // The storefront is Vietnamese: "%b" is "Th11", "%B" is "tháng 11" ("28 tháng 11, 2026"); the default is 28/11/2026.
  const monthsShort = Array.from({ length: 12 }, (_, i) => `Th${i + 1}`);
  const months = Array.from({ length: 12 }, (_, i) => `tháng ${i + 1}`);
  return format.replace(/%([a-zA-Z%])/g, (_, code: string) => {
    switch (code) {
      case 'd': return pad(local.getUTCDate());
      case 'e': return String(local.getUTCDate());
      case 'm': return pad(local.getUTCMonth() + 1);
      case 'Y': return String(local.getUTCFullYear());
      case 'y': return pad(local.getUTCFullYear() % 100);
      case 'H': return pad(local.getUTCHours());
      case 'M': return pad(local.getUTCMinutes());
      case 'S': return pad(local.getUTCSeconds());
      case 'b': return monthsShort[local.getUTCMonth()];
      case 'B': return months[local.getUTCMonth()];
      case '%': return '%';
      default: return '';
    }
  });
}

/** ISO date for <time datetime> and JSON-LD. */
export function isoDate(input: string | Date | null | undefined): string {
  if (!input) return '';
  const d = typeof input === 'string' ? new Date(input) : input;
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}

/** Liquid `blank`: nil, false, '', whitespace, [] and {}. */
export function isBlank(v: unknown): boolean {
  if (v === null || v === undefined || v === false) return true;
  if (typeof v === 'string') return v.trim() === '';
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === 'object') return Object.keys(v as object).length === 0;
  return false;
}

/** Join class names, dropping falsy entries. */
export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}
