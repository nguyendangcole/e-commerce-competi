import { NextResponse, type NextRequest } from 'next/server';
import { conversations } from '@/lib/conversations';
import { publicConversation, publicMessage } from '@/lib/conversations/views';
import { clientIp, rateLimited } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

/**
 * GET /api/conversations/<id>?after=<message id> → { conversation, messages }
 *
 * What the shopper's browser polls: who owns the conversation now (assistant
 * or a named staff member) and the messages after the last one it has.
 * Staff-only notes are never included. Only shop conversations are served
 * here; decoy conversations have their own endpoints.
 *
 * Errors: { error: { code, message } } with 404 not_found, 429 rate_limited.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const wait = rateLimited('conversations-poll', clientIp(req), 120, 60_000);
  if (wait) {
    return NextResponse.json(
      { error: { code: 'rate_limited', message: 'Too many requests — try again in a moment.' } },
      { status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': String(wait) } }
    );
  }

  const store = conversations();
  const conversation = store.get(id.slice(0, 64));
  if (!conversation || conversation.channel !== 'shop') {
    return NextResponse.json({ error: { code: 'not_found', message: 'No such conversation.' } }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  const after = Number(req.nextUrl.searchParams.get('after')) || 0;
  const messages = store.messages(conversation.id, { after, audience: 'customer' }).map(publicMessage);
  return NextResponse.json({ conversation: publicConversation(conversation), messages }, { headers: { 'Cache-Control': 'no-store' } });
}
