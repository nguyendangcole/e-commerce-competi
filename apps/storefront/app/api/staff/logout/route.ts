import type { NextRequest } from 'next/server';
import { fail, ok, sameOrigin } from '@/lib/conversations/http';
import { endStaffSession } from '@/lib/staff-auth';

export const dynamic = 'force-dynamic';

/** POST /api/staff/logout → { ok: true } */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return fail(403, 'forbidden', 'Cross-site request refused.');
  await endStaffSession();
  return ok({ ok: true });
}
