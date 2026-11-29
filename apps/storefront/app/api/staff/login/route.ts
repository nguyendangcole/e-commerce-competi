import type { NextRequest } from 'next/server';
import { fail, ok, sameOrigin } from '@/lib/conversations/http';
import { clientIp, rateLimited } from '@/lib/rate-limit';
import { checkStaffLogin, staffEnabled, startStaffSession } from '@/lib/staff-auth';

export const dynamic = 'force-dynamic';

/**
 * POST /api/staff/login  { name, password } → { staff }
 * Accounts: STAFF_USERS (lib/staff-auth.ts).
 *
 * Errors: 401 invalid_login, 403 forbidden (foreign origin), 429 rate_limited, 503 disabled.
 */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return fail(403, 'forbidden', 'Cross-site request refused.');
  if (!staffEnabled()) return fail(503, 'disabled', 'Staff sign-in is not set up (STAFF_USERS).');
  const wait = rateLimited('staff-login', clientIp(req), 10, 15 * 60_000);
  if (wait) return fail(429, 'rate_limited', 'Too many attempts — try again later.', { 'Retry-After': String(wait) });

  const body = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const staff = checkStaffLogin(body.name, body.password);
  if (!staff) return fail(401, 'invalid_login', 'Sai tên đăng nhập hoặc mật khẩu.');
  await startStaffSession(staff);
  return ok({ staff });
}
