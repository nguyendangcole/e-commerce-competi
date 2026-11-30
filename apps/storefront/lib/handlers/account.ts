import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import type { Address } from '../types';
import { hashPassword, newResetToken, sessionCustomerId, startSession, verifyPassword } from '../auth';
import { store, type CustomerRecord } from '../data/store';
import { errorMessage, formRedirectUrl, isEmail } from '../forms';
import { currentSearch } from '../request';
import { returnTo, type FormBody } from './types';
import { siteUrl } from '../origin';

/**
 * Customer account forms (templates/customers[*].liquid):
 *
 *   POST /account/login              customer_login
 *   POST /account/register           create_customer
 *   POST /account/recover            recover_customer_password
 *   POST /account/reset              reset_customer_password     (token + customer[password…])
 *   POST /account/activate           activate_customer_password  (same, or decline)
 *   POST /account/addresses[/<id>]   customer_address            (_method=delete removes)
 */
const RESET_TTL_MS = 60 * 60 * 1000;
const MIN_PASSWORD = 6;

type Outcome = { ok: true } | { error: string; values?: Record<string, string> };

function back(req: NextRequest, body: FormBody, fallback: string, formType: string, outcome: Outcome, anchor?: string) {
  return NextResponse.redirect(formRedirectUrl(req, returnTo(body, fallback), formType, outcome, anchor), 303);
}

function go(req: NextRequest, path: string) {
  return NextResponse.redirect(siteUrl(req, path), 303);
}

const safePath = (p: string | null) => (p && p.startsWith('/') && !p.startsWith('//') ? p : null);

/** The customer a reset/activation token belongs to, while it is still valid. */
export async function customerForToken(token: string | null | undefined): Promise<CustomerRecord | null> {
  if (!token) return null;
  const rec = await (await store()).findCustomerByResetToken(token);
  if (!rec || !rec.reset_expires_at || new Date(rec.reset_expires_at).getTime() < Date.now()) return null;
  return rec;
}

/** form.errors field names, as Haravan keyed them. */
const ERROR_FIELD: Record<string, string> = { token_invalid: 'token', password_short: 'password', password_mismatch: 'password_confirmation' };

/** `form.errors` of the reset/activate page as [field, message] pairs; a dead token is always one. */
export async function passwordFormErrors(formType: string, tokenValid: boolean): Promise<[string, string][]> {
  const sp = await currentSearch();
  const codes = sp.get('form_type') === formType ? (sp.get('form_error') ?? '').split(',').filter(Boolean) : [];
  if (!tokenValid && !codes.includes('token_invalid')) codes.unshift('token_invalid');
  return codes.map((c) => [ERROR_FIELD[c] ?? c, errorMessage(c)]);
}

export async function handleAccountForm(req: NextRequest, path: string[], body: FormBody): Promise<NextResponse | null> {
  if (path[0] !== 'account') return null;
  switch (path[1]) {
    case 'login':
      return path.length === 2 ? login(req, body) : null;
    case 'register':
      return path.length === 2 ? register(req, body) : null;
    case 'recover':
      return path.length === 2 ? recover(req, body) : null;
    case 'reset':
      return setPassword(req, body, 'reset_customer_password', path[2]);
    case 'activate':
      return setPassword(req, body, 'activate_customer_password', path[2]);
    case 'addresses':
      return path.length <= 3 ? address(req, body, path[2]) : null;
    default:
      return null;
  }
}

async function login(req: NextRequest, body: FormBody) {
  const c = body.group('customer');
  const email = (c.email ?? '').trim();
  const rec = email ? await (await store()).findCustomerByEmail(email) : null;
  if (!rec || !verifyPassword(c.password ?? '', rec.password_hash)) {
    return back(req, body, '/account/login', 'customer_login', { error: 'invalid_login' }, 'customer_login');
  }
  await startSession(rec.id);
  return go(req, safePath(body.get('checkout_url')) ?? '/account');
}

async function register(req: NextRequest, body: FormBody) {
  const c = body.group('customer');
  const email = (c.email ?? '').trim().toLowerCase();
  const password = c.password ?? '';
  const values = { first_name: (c.first_name ?? '').trim(), last_name: (c.last_name ?? '').trim(), email };
  const fail = (error: string) => back(req, body, '/account/register', 'create_customer', { error, values }, 'create_customer');

  if (!isEmail(email)) return fail('email_invalid');
  if (password.length < MIN_PASSWORD) return fail('password_short');
  const s = await store();
  if (await s.findCustomerByEmail(email)) return fail('email_taken');

  const rec = await s.createCustomer({
    email,
    password_hash: hashPassword(password),
    first_name: values.first_name,
    last_name: values.last_name,
    phone: null,
    accepts_marketing: false,
  });
  await startSession(rec.id);
  return go(req, '/account');
}

async function recover(req: NextRequest, body: FormBody) {
  const email = (body.get('email') ?? '').trim();
  if (!isEmail(email)) return back(req, body, '/account/login', 'recover_customer_password', { error: 'email_invalid' }, 'recover');
  const s = await store();
  const rec = await s.findCustomerByEmail(email);
  if (rec) {
    const token = newResetToken();
    await s.updateCustomer(rec.id, { reset_token: token, reset_expires_at: new Date(Date.now() + RESET_TTL_MS).toISOString() });
    // No email service yet: the link goes to the server log.
    const kind = rec.password_hash ? 'reset' : 'activate';
    console.log(`[account] Password ${kind} link for ${rec.email}: ${siteUrl(req, `/account/${kind}/${token}`)}`);
  }
  // Same answer whether or not the email exists.
  return back(req, body, '/account/login', 'recover_customer_password', { ok: true }, 'recover');
}

/** Reset and activation: both set a password from a token, then sign in. */
async function setPassword(req: NextRequest, body: FormBody, formType: string, pathToken?: string) {
  const token = body.get('token') || pathToken || '';
  const kind = formType === 'reset_customer_password' ? 'reset' : 'activate';
  const fallback = token ? `/account/${kind}/${encodeURIComponent(token)}` : '/account/login';
  const s = await store();
  const rec = await customerForToken(token);

  if (kind === 'activate' && body.has('decline')) {
    if (rec) await s.updateCustomer(rec.id, { reset_token: null, reset_expires_at: null });
    return go(req, '/');
  }

  const c = body.group('customer');
  const password = c.password ?? '';
  const errors: string[] = [];
  if (!rec) errors.push('token_invalid');
  if (password.length < MIN_PASSWORD) errors.push('password_short');
  else if (password !== (c.password_confirmation ?? '')) errors.push('password_mismatch');
  if (errors.length || !rec) return back(req, body, fallback, formType, { error: errors.join(',') });

  await s.updateCustomer(rec.id, { password_hash: hashPassword(password), reset_token: null, reset_expires_at: null });
  await startSession(rec.id);
  return go(req, '/account');
}

const ADDRESS_FIELDS = ['first_name', 'last_name', 'company', 'address1', 'address2', 'city', 'province', 'zip', 'phone', 'country'] as const;

async function address(req: NextRequest, body: FormBody, idParam?: string) {
  const customerId = await sessionCustomerId();
  if (!customerId) return go(req, '/account/login');
  const s = await store();
  const fallback = '/account/addresses';

  const id = idParam ? Number(idParam) : null;
  if (idParam && !(id! > 0)) return go(req, fallback);
  const existing = id ? (await s.listAddresses(customerId)).find((a) => a.id === id) : undefined;
  if (id && !existing) return go(req, fallback);

  const method = (body.get('_method') ?? req.nextUrl.searchParams.get('_method') ?? '').toLowerCase();
  if (id && method === 'delete') {
    await s.deleteAddress(customerId, id);
    return back(req, body, fallback, 'customer_address', { ok: true });
  }

  const a = body.group('address');
  const v = Object.fromEntries(ADDRESS_FIELDS.map((k) => [k, (a[k] ?? '').trim()])) as Record<(typeof ADDRESS_FIELDS)[number], string>;
  if (ADDRESS_FIELDS.every((k) => k === 'country' || !v[k])) {
    return back(req, body, fallback, 'customer_address', { error: 'required', values: v });
  }
  const record: Address = {
    ...(id ? { id } : {}),
    name: '',
    first_name: v.first_name,
    last_name: v.last_name,
    company: v.company || null,
    address1: v.address1,
    address2: v.address2 || null,
    city: v.city,
    province: v.province,
    zip: v.zip || null,
    phone: v.phone,
    country: v.country || 'Vietnam',
    // Keep the default flag on an edit (the form has no default checkbox).
    default: a.default === '1' || a.default === 'true' || !!existing?.default,
  };
  await s.saveAddress(customerId, record);
  return back(req, body, fallback, 'customer_address', { ok: true });
}
