import { after, type NextRequest } from 'next/server';
import { briefInBackground } from '@/lib/brief';
import { conversations } from '@/lib/conversations';
import { fail, ok, ownershipFailure } from '@/lib/conversations/http';
import { publicConversation } from '@/lib/conversations/views';
import { clientIp, rateLimited } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

/**
 * POST /api/conversations/<id>/human  { reason? } → { conversation }
 *
 * The shopper pressed "Talk to a person": the conversation is flagged for the
 * staff console ("Khách cần người"). The assistant keeps answering until a
 * staff member takes over. Asking again changes nothing. The briefing card for
 * staff (lib/brief) is written in the background after the answer.
 *
 * Errors: 404 not_found, 429 rate_limited.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const wait = rateLimited('conversations-human', clientIp(req), 10, 60_000);
  if (wait) return fail(429, 'rate_limited', 'Too many requests — try again in a moment.', { 'Retry-After': String(wait) });

  const store = conversations();
  const conversation = store.get(id.slice(0, 64));
  if (!conversation || conversation.channel !== 'shop') return fail(404, 'not_found', 'No such conversation.');
  const body = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const reason = typeof body.reason === 'string' ? body.reason.slice(0, 100) : 'button';
  try {
    const wasWaiting = conversation.waitingHuman || conversation.owner === 'staff';
    const now = store.requestHuman(conversation.id, reason);
    if (!wasWaiting) after(() => briefInBackground(now.id));
    return ok({ conversation: publicConversation(now) });
  } catch (err) {
    return ownershipFailure(err);
  }
}
