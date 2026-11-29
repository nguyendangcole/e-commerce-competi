import 'server-only';
import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { sign } from './auth';

/**
 * Staff sign-in for the staff console (/staff) and /api/staff/*.
 *
 * Accounts come from STAFF_USERS: "name:password,name2:password2" (a name is
 * 1–32 letters, digits, dot, dash or underscore; a password may contain ":"
 * but not ","). Outside production, with STAFF_USERS unset, one demo account
 * exists: lan / demo. In production with STAFF_USERS unset, staff sign-in is off.
 *
 * The session is an HMAC-signed cookie (AUTH_SECRET, like the customer session).
 */

const COOKIE = 'moda_staff';
const TTL_SECONDS = 12 * 60 * 60;
const NAME = /^[a-z0-9._-]{1,32}$/i;

function users(): Map<string, string> {
  const raw = process.env.STAFF_USERS?.trim();
  const out = new Map<string, string>();
  if (!raw) {
    if (process.env.NODE_ENV !== 'production') out.set('lan', 'demo');
    return out;
  }
  for (const entry of raw.split(',')) {
    const at = entry.indexOf(':');
    if (at < 1) continue;
    const name = entry.slice(0, at).trim().toLowerCase();
    const password = entry.slice(at + 1);
    if (NAME.test(name) && password) out.set(name, password);
  }
  return out;
}

export function staffEnabled(): boolean {
  return users().size > 0;
}

const digest = (s: string) => crypto.createHash('sha256').update(s).digest();

/** The staff member's name when the password matches, else null. */
export function checkStaffLogin(name: unknown, password: unknown): string | null {
  const n = String(name ?? '').trim().toLowerCase();
  const p = String(password ?? '');
  const known = users().get(n);
  // Compare even for an unknown name, so timing does not reveal which names exist.
  const ok = crypto.timingSafeEqual(digest(known ?? '\u0000'), digest(p));
  return known !== undefined && ok ? n : null;
}

export async function startStaffSession(name: string) {
  const exp = Math.floor(Date.now() / 1000) + TTL_SECONDS;
  const payload = `${Buffer.from(name).toString('base64url')}.${exp}`;
  (await cookies()).set(COOKIE, `${payload}.${sign(`staff:${payload}`)}`, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: TTL_SECONDS,
  });
}

export async function endStaffSession() {
  (await cookies()).delete(COOKIE);
}

/** The signed-in staff member, or null. */
export async function currentStaff(): Promise<string | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const parts = raw.split('.');
  if (parts.length !== 3) return null;
  const [nameB64, expRaw, sig] = parts;
  const expected = sign(`staff:${nameB64}.${expRaw}`);
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  if (!(Number(expRaw) > Date.now() / 1000)) return null;
  const name = Buffer.from(nameB64, 'base64url').toString();
  // An account removed from STAFF_USERS loses access straight away.
  return users().has(name) ? name : null;
}
