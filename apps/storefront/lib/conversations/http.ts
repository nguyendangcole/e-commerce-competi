import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { currentStaff } from '@/lib/staff-auth';
import { isOwnershipError, type OwnershipError } from './store';

const NO_STORE = { 'Cache-Control': 'no-store' };

export function fail(status: number, code: string, message: string, headers?: Record<string, string>) {
  return NextResponse.json({ error: { code, message } }, { status, headers: { ...NO_STORE, ...headers } });
}

export function ok(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

const STATUS: Record<OwnershipError['code'], number> = { not_found: 404, conflict: 409, forbidden: 403, invalid: 400 };

/** An OwnershipError as its HTTP answer; anything else is rethrown. */
export function ownershipFailure(err: unknown) {
  if (isOwnershipError(err)) return fail(STATUS[err.code], err.code, err.message);
  throw err;
}

/**
 * Cookie-authenticated writes must come from this site. SameSite=Lax already
 * keeps the cookie off cross-site POSTs; this also rejects a foreign Origin.
 */
export function sameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  try {
    const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** The signed-in staff member, or the 401 to return. */
export async function requireStaff(): Promise<{ staff: string } | { response: NextResponse }> {
  const staff = await currentStaff();
  if (!staff) return { response: fail(401, 'unauthorized', 'Sign in to the staff console first.') };
  return { staff };
}
