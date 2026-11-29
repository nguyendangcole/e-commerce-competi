import type { NextRequest } from 'next/server';
import { conversations, type Channel } from '@/lib/conversations';
import { ok, requireStaff } from '@/lib/conversations/http';
import { staffConversation } from '@/lib/conversations/views';

export const dynamic = 'force-dynamic';

/**
 * GET /api/staff/conversations?channel=shop|decoy|all → { staff, conversations }
 *
 * For the staff console: shoppers waiting for a person first, then the most
 * recently active, each with its last message (staff-only notes excluded).
 *
 * Errors: 401 unauthorized.
 */
export async function GET(req: NextRequest) {
  const auth = await requireStaff();
  if ('response' in auth) return auth.response;
  const asked = req.nextUrl.searchParams.get('channel');
  const channel: Channel | undefined = asked === 'all' ? undefined : asked === 'decoy' ? 'decoy' : 'shop';
  const list = conversations().list({ channel, limit: 150 }).map(staffConversation);
  return ok({ staff: auth.staff, conversations: list });
}
