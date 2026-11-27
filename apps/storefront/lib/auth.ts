import 'server-only';
import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { store, toCustomer, type CustomerRecord } from './data/store';
import type { Customer } from './types';

/**
 * Customer accounts: scrypt password hashes in customers.password_hash and an
 * HMAC-signed session cookie. Self-contained on purpose so the same code works
 * with the local JSON store and with Supabase.
 */
const COOKIE = 'customer_session';
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

function secret(): string {
  const s = process.env.AUTH_SECRET;
  if (s) return s;
  if (process.env.NODE_ENV === 'production') throw new Error('AUTH_SECRET must be set in production.');
  return 'dev-only-insecure-secret-change-me';
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export function verifyPassword(password: string, stored: string | null): boolean {
  if (!stored) return false;
  const [algo, saltHex, hashHex] = stored.split('$');
  if (algo !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

/** HMAC with AUTH_SECRET — also signs the checkout thank-you cookie. */
export function sign(value: string): string {
  return crypto.createHmac('sha256', secret()).update(value).digest('base64url');
}

export async function startSession(customerId: number) {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE;
  const payload = `${customerId}.${exp}`;
  (await cookies()).set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: MAX_AGE,
  });
}

export async function endSession() {
  (await cookies()).delete(COOKIE);
}

/** The signed-in customer's id, or null. Does not touch the database. */
export async function sessionCustomerId(): Promise<number | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const [id, exp, sig] = raw.split('.');
  if (!id || !exp || !sig) return null;
  const expected = sign(`${id}.${exp}`);
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  if (Number(exp) < Date.now() / 1000) return null;
  return Number(id) || null;
}

export async function currentCustomerRecord(): Promise<CustomerRecord | null> {
  const id = await sessionCustomerId();
  if (!id) return null;
  return (await store()).findCustomerById(id);
}

/** The Liquid `customer` object for the signed-in visitor, or null. */
export async function currentCustomer(): Promise<Customer | null> {
  const rec = await currentCustomerRecord();
  return rec ? toCustomer(rec) : null;
}

export function newResetToken(): string {
  return crypto.randomBytes(24).toString('base64url');
}
