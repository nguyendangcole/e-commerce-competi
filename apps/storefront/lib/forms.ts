/**
 * Liquid `{% form %}` equivalents.
 *
 * A form posts to the same path as its page (middleware rewrites POST to
 * app/api/form/…). The handler redirects back (Post/Redirect/Get) with the
 * outcome in the query string, and the page rebuilds Haravan's `form` object
 * from it with readFormState():
 *
 *   ?form_type=contact&posted_successfully=true
 *   ?form_type=customer_login&form_error=invalid_login#customer_login
 */
import type { NextRequest } from 'next/server';
import { siteUrl } from './origin';

export type SearchParams = Record<string, string | string[] | undefined>;

export interface FormState {
  posted_successfully: boolean;
  /** Human-readable messages (Vietnamese), empty when there were none. */
  errors: string[];
  /** Field values echoed back after a failed post (never passwords). */
  values: Record<string, string>;
}

const MESSAGES: Record<string, string> = {
  invalid_login: 'Email hoặc mật khẩu chưa đúng.',
  email_taken: 'Email này đã được đăng ký. Bạn đăng nhập nhé.',
  email_invalid: 'Vui lòng nhập email hợp lệ.',
  email_not_found: 'Không tìm thấy tài khoản với email này.',
  password_short: 'Mật khẩu cần có ít nhất 6 ký tự.',
  password_mismatch: 'Mật khẩu nhập lại không khớp.',
  token_invalid: 'Link này không hợp lệ hoặc đã hết hạn.',
  required: 'Vui lòng điền đầy đủ các thông tin bắt buộc.',
  body_required: 'Vui lòng nhập nội dung tin nhắn.',
  out_of_stock: 'Một số sản phẩm đã hết hàng hoặc không còn đủ số lượng bạn chọn. Bạn kiểm tra lại giỏ hàng nhé.',
  cart_empty: 'Giỏ hàng của bạn đang trống.',
  phone_invalid: 'Vui lòng nhập số điện thoại hợp lệ.',
  missing_payment_method: 'Vui lòng chọn phương thức thanh toán.',
  missing_shipping_method: 'Vui lòng chọn phương thức giao hàng.',
  server: 'Đã có lỗi xảy ra. Bạn thử lại sau ít phút nhé.',
};

export function errorMessage(code: string): string {
  return MESSAGES[code] ?? code;
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

/** The `form` object for `formType` on this request; empty when it was another form. */
export function readFormState(searchParams: SearchParams | undefined, formType: string): FormState {
  const sp = searchParams ?? {};
  if (first(sp.form_type) !== formType) return { posted_successfully: false, errors: [], values: {} };
  const codes = first(sp.form_error).split(',').filter(Boolean);
  const values: Record<string, string> = {};
  for (const [k, v] of Object.entries(sp)) if (k.startsWith('v_')) values[k.slice(2)] = first(v);
  return {
    posted_successfully: first(sp.posted_successfully) === 'true',
    errors: codes.map(errorMessage),
    values,
  };
}

/** Redirect target after a form post. */
export function formRedirectUrl(
  req: NextRequest,
  path: string,
  formType: string,
  outcome: { ok: true } | { error: string; values?: Record<string, string> },
  anchor?: string
): URL {
  const url = siteUrl(req, path);
  url.searchParams.set('form_type', formType);
  if ('ok' in outcome) url.searchParams.set('posted_successfully', 'true');
  else {
    url.searchParams.set('form_error', outcome.error);
    for (const [k, v] of Object.entries(outcome.values ?? {})) if (v) url.searchParams.set(`v_${k}`, v);
  }
  if (anchor) url.hash = anchor;
  return url;
}

/**
 * Reads a form-encoded, multipart or JSON body into one interface, with
 * Haravan's bracket conventions: updates[id]=qty, properties[Name]=v,
 * attributes[k]=v, contact[email], customer[email], address[city] …
 */
export async function readBody(req: Request) {
  const type = req.headers.get('content-type') ?? '';
  const pairs: [string, string][] = [];
  let json: Record<string, any> | null = null;
  if (type.includes('application/json')) {
    json = await req.json().catch(() => ({}));
  } else {
    const fd = await req.formData().catch(() => null);
    fd?.forEach((v, k) => pairs.push([k, typeof v === 'string' ? v : '']));
  }

  const getAll = (key: string) => pairs.filter(([k]) => k === key).map(([, v]) => v);
  const group = (prefix: string): Record<string, string> => {
    if (json && typeof json[prefix] === 'object' && !Array.isArray(json[prefix])) return json[prefix];
    const out: Record<string, string> = {};
    for (const [k, v] of pairs) {
      const m = k.match(new RegExp(`^${prefix}\\[([^\\]]*)\\]$`));
      if (m) out[m[1]] = v;
    }
    return out;
  };

  return {
    has: (key: string) => (json ? key in json : pairs.some(([k]) => k === key)),
    get: (key: string): string | null => {
      if (json) return json[key] == null ? null : String(json[key]);
      return getAll(key)[0] ?? null;
    },
    getAll,
    group,
    properties: () => {
      const p = group('properties');
      return Object.keys(p).length ? p : null;
    },
    attributes: () => {
      const a = group('attributes');
      return Object.keys(a).length ? a : undefined;
    },
    /** updates[<variant id>]=qty or updates[]=qty (by line). */
    updates: (): Record<string, number> | number[] | undefined => {
      if (json?.updates) return json.updates;
      const byLine = getAll('updates[]');
      if (byLine.length) return byLine.map(Number);
      const keyed = group('updates');
      return Object.keys(keyed).length ? Object.fromEntries(Object.entries(keyed).map(([k, v]) => [k, Number(v)])) : undefined;
    },
  };
}

export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
